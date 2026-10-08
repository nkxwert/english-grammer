"use client";

import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { loadBoard, saveBoard, loadPrefs, savePrefs } from "@/lib/whiteboardStorage";
import WhiteboardColorPicker from "@/components/WhiteboardColorPicker";
import {
  BackIcon,
  ChevronLeftIcon,
  EraserIcon,
  FitIcon,
  HandIcon,
  HighlighterIcon,
  MenuIcon,
  MinusIcon,
  PaletteIcon,
  PenIcon,
  PlusIcon,
  RedoIcon,
  StrokeWidthIcon,
  StylusIcon,
  TrashIcon,
  UndoIcon,
} from "@/components/whiteboardIcons";

// 화면 전체를 쓰는 Excalidraw 같은 지문 화이트보드.
//
// - 종이(paper)는 무한하지 않은 큰 종이 한 장입니다. 가운데 위쪽에 지문(제목+본문)이 HTML
//   글자로 놓이고, 그 위에 화면 크기의 투명 캔버스를 겹쳐 필기를 그립니다. 지문은 캔버스에
//   그린 게 아니라서 지우개나 "필기 전체 지우기"로 절대 지워지지 않습니다.
// - 지문은 항상 같은 폭(TEXT_W)으로 배치하고 화면 전체를 확대/축소/이동(view)합니다.
//   그래서 화면 크기가 바뀌어도 줄바꿈이 그대로라 필기 위치가 어긋나지 않습니다.
// - 필기 좌표는 종이 기준(world) 좌표로 저장합니다. 화면 좌표 = world * z + (x, y)
const TEXT_W = 720;
const MARGIN_X = 360; // 지문 양옆 여백
const PASSAGE_TOP = 80;
const BOTTOM_SPACE = 900; // 지문 아래 여백
const PAPER_W = TEXT_W + MARGIN_X * 2;
const MAX_Z = 5;
const MAX_HISTORY = 100;
const ERASER_RADIUS = 10; // 화면 기준 px
const CANCEL_STROKE_MS = 400; // 두 번째 손가락이 이 시간 안에 닿으면 첫 손가락 선은 취소

const PEN_QUICK = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00"];
const HL_QUICK = ["#ffd43b", "#69db7c", "#f783ac", "#4dabf7", "#ffa94d"];
const WIDTHS = { pen: [2, 4, 7], hl: [14, 22, 32] };
const WIDTH_LABELS = ["가늘게", "굵게", "아주 굵게"];
const WIDTH_ICON = [1.5, 3, 5];

const TOOLS = [
  { key: "move", label: "이동", shortcut: "H", Icon: HandIcon },
  { key: "pen", label: "펜", shortcut: "P", Icon: PenIcon },
  { key: "hl", label: "형광펜", shortcut: "M", Icon: HighlighterIcon },
  { key: "eraser", label: "지우개", shortcut: "E", Icon: EraserIcon },
];
const SHORTCUTS = { h: "move", p: "pen", m: "hl", e: "eraser" };

const ERASER_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='22' height='22'%3E%3Ccircle cx='11' cy='11' r='9' fill='white' fill-opacity='0.6' stroke='%231e1e1e' stroke-width='1.5'/%3E%3C/svg%3E\") 11 11, auto";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function boardReducer(state, action) {
  const push = (next) => ({
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future: [],
  });
  switch (action.type) {
    case "load":
      return { past: [], present: action.strokes, future: [] };
    case "add":
      return push([...state.present, action.stroke]);
    // 지우개로 문지르는 동안은 기록 없이 바꾸고, 손을 뗄 때 한 번만 되돌리기 기록을 남깁니다.
    case "set":
      return { ...state, present: action.strokes };
    case "commit":
      return action.before === state.present
        ? state
        : { past: [...state.past, action.before].slice(-MAX_HISTORY), present: state.present, future: [] };
    case "clear":
      return state.present.length ? push([]) : state;
    case "undo":
      if (!state.past.length) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future],
      };
    case "redo":
      if (!state.future.length) return state;
      return {
        past: [...state.past, state.present],
        present: state.future[0],
        future: state.future.slice(1),
      };
    default:
      return state;
  }
}

function drawStroke(ctx, s) {
  const pts = s.points;
  if (!pts.length) return;
  ctx.save();
  ctx.globalAlpha = s.tool === "hl" ? 0.4 : 1;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], s.size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 점 사이를 중간점 기준 곡선으로 이어서 선을 부드럽게 만듭니다.
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
  }
  ctx.restore();
}

function distToSegment(px, py, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - a[0]) * dx + (py - a[1]) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

function strokeHit(s, x, y, r) {
  const reach = r + s.size / 2;
  const pts = s.points;
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach;
  for (let i = 0; i < pts.length - 1; i++) {
    if (distToSegment(x, y, pts[i], pts[i + 1]) <= reach) return true;
  }
  return false;
}

export default function PassageWhiteboard({ storageKey, title, text, backHref }) {
  const [board, dispatch] = useReducer(boardReducer, { past: [], present: [], future: [] });
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);

  const [tool, setTool] = useState("pen");
  const [penColor, setPenColor] = useState(PEN_QUICK[1]);
  const [hlColor, setHlColor] = useState(HL_QUICK[0]);
  const [widthIdx, setWidthIdx] = useState({ pen: 1, hl: 1 });
  const [panelHidden, setPanelHidden] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [penMode, setPenMode] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [paperH, setPaperH] = useState(1600);

  const rootRef = useRef(null);
  const surfaceRef = useRef(null);
  const paperRef = useRef(null);
  const passageRef = useRef(null);
  const mainCanvasRef = useRef(null);
  const liveCanvasRef = useRef(null);

  const viewRef = useRef({ x: 0, y: 0, z: 1 });
  const sizeRef = useRef({ w: 1, h: 1, dpr: 1 });
  const paperHRef = useRef(paperH);
  paperHRef.current = paperH;
  const presentRef = useRef(board.present);
  presentRef.current = board.present;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const penModeRef = useRef(penMode);
  penModeRef.current = penMode;
  const spaceRef = useRef(false);
  const pointersRef = useRef(new Map()); // 화면에 닿아 있는 손가락/펜/마우스
  const gestureRef = useRef(null); // 지금 하고 있는 동작 (그리기/지우기/이동/두 손가락)
  const fittedRef = useRef(false);
  const rafRef = useRef(0);
  const dirtyRef = useRef({ main: false, live: false });

  // ---- 설정/저장된 필기 불러오기 ----
  useEffect(() => {
    const prefs = loadPrefs();
    setPenMode(!!prefs.penMode);
    setPanelHidden(!!prefs.panelHidden);
  }, []);

  useEffect(() => {
    const saved = loadBoard(storageKey);
    dispatch({ type: "load", strokes: saved?.strokes || [] });
    if (saved && saved.strokes.length && saved.text !== text) {
      setNotice("선생님이 지문을 수정해서 예전 필기 위치가 조금 어긋날 수 있어요.");
    }
    setLoaded(true);
  }, [storageKey, text]);

  // ---- 필기가 바뀔 때마다 기기에 저장 (잠깐 모았다가 한 번에) ----
  const pendingSaveRef = useRef(null);
  useEffect(() => {
    if (!loaded) return;
    const data = { text, strokes: board.present, updatedAt: Date.now() };
    pendingSaveRef.current = data;
    const t = setTimeout(() => {
      pendingSaveRef.current = null;
      setSaveFailed(!saveBoard(storageKey, data));
    }, 400);
    return () => clearTimeout(t);
  }, [board.present, loaded, storageKey, text]);

  useEffect(() => {
    const flush = () => {
      if (pendingSaveRef.current) {
        saveBoard(storageKey, pendingSaveRef.current);
        pendingSaveRef.current = null;
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [storageKey]);

  // ---- 그리기 ----
  const paint = useCallback(() => {
    rafRef.current = 0;
    const { dpr } = sizeRef.current;
    const { x, y, z } = viewRef.current;
    const ph = paperHRef.current;
    const prep = (canvas) => {
      const ctx = canvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * x, dpr * y);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, PAPER_W, ph);
      ctx.clip();
      return ctx;
    };
    if (dirtyRef.current.main && mainCanvasRef.current) {
      const ctx = prep(mainCanvasRef.current);
      for (const s of presentRef.current) drawStroke(ctx, s);
      ctx.restore();
    }
    if (dirtyRef.current.live && liveCanvasRef.current) {
      const ctx = prep(liveCanvasRef.current);
      const g = gestureRef.current;
      if (g && g.kind === "draw") drawStroke(ctx, g.stroke);
      ctx.restore();
    }
    dirtyRef.current = { main: false, live: false };
  }, []);

  const requestPaint = useCallback(
    (main = true, live = true) => {
      dirtyRef.current.main ||= main;
      dirtyRef.current.live ||= live;
      if (!rafRef.current) rafRef.current = requestAnimationFrame(paint);
    },
    [paint]
  );

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // ---- 화면 이동/확대 (view) ----
  const clampView = useCallback((v) => {
    const { w, h } = sizeRef.current;
    const ph = paperHRef.current;
    const minZ = Math.min(1, Math.min(w / PAPER_W, h / ph) * 0.9);
    const z = clamp(v.z, minZ, MAX_Z);
    // 종이가 화면 가운데를 벗어나지 않게 해서 지문을 잃어버리지 않도록 합니다.
    const x = clamp(v.x, w / 2 - PAPER_W * z, w / 2);
    const y = clamp(v.y, h / 2 - ph * z, h / 2);
    return { x, y, z };
  }, []);

  const setView = useCallback(
    (v) => {
      const next = clampView(v);
      viewRef.current = next;
      if (paperRef.current) {
        paperRef.current.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.z})`;
      }
      setZoomPct(Math.round(next.z * 100));
      requestPaint();
    },
    [clampView, requestPaint]
  );

  const zoomAt = useCallback(
    (z2, sx, sy) => {
      const v = viewRef.current;
      const nz = clamp(z2, 0.05, MAX_Z);
      const wx = (sx - v.x) / v.z;
      const wy = (sy - v.y) / v.z;
      setView({ x: sx - wx * nz, y: sy - wy * nz, z: nz });
    },
    [setView]
  );

  const zoomCenter = (factor) => {
    const { w, h } = sizeRef.current;
    zoomAt(viewRef.current.z * factor, w / 2, h / 2);
  };

  // 지문이 화면 폭에 맞게 보이도록
  const fitToPassage = useCallback(() => {
    const { w } = sizeRef.current;
    // 넓은 화면에서는 왼쪽 색 패널에 지문이 가리지 않도록 양옆을 비워 둡니다.
    const room = w >= 900 ? w - 480 : w - 48;
    const z = clamp(room / TEXT_W, 0.2, 1.2);
    setView({
      x: w / 2 - (MARGIN_X + TEXT_W / 2) * z,
      y: 72 - (PASSAGE_TOP - 24) * z,
      z,
    });
  }, [setView]);

  // ---- 화면 크기 / 지문 높이 ----
  useLayoutEffect(() => {
    const root = rootRef.current;
    const ps = passageRef.current;
    if (!root || !ps) return;
    const measure = () => {
      const w = root.clientWidth;
      const h = root.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      sizeRef.current = { w, h, dpr };
      for (const c of [mainCanvasRef.current, liveCanvasRef.current]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        c.style.width = `${w}px`;
        c.style.height = `${h}px`;
      }
      const ph = Math.ceil(PASSAGE_TOP + ps.offsetHeight + BOTTOM_SPACE);
      paperHRef.current = ph;
      setPaperH(ph);
      if (!fittedRef.current) {
        fittedRef.current = true;
        fitToPassage();
      } else {
        setView(viewRef.current);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    ro.observe(ps);
    return () => ro.disconnect();
  }, [fitToPassage, setView]);

  // 필기가 바뀌면 다시 그리기
  useEffect(() => {
    requestPaint(true, false);
  }, [board.present, requestPaint]);

  // ---- 펜/손가락/마우스 입력 ----
  function toWorld(cx, cy) {
    const rect = surfaceRef.current.getBoundingClientRect();
    const { x, y, z } = viewRef.current;
    const wx = (cx - rect.left - x) / z;
    const wy = (cy - rect.top - y) / z;
    return [Math.round(wx * 10) / 10, Math.round(wy * 10) / 10];
  }

  function toScreen(cx, cy) {
    const rect = surfaceRef.current.getBoundingClientRect();
    return [cx - rect.left, cy - rect.top];
  }

  function eraseAt(points) {
    const r = ERASER_RADIUS / viewRef.current.z;
    const cur = presentRef.current;
    const next = cur.filter((s) => !points.some(([x, y]) => strokeHit(s, x, y, r)));
    if (next.length !== cur.length) {
      presentRef.current = next;
      dispatch({ type: "set", strokes: next });
    }
  }

  function touchList() {
    return [...pointersRef.current.entries()].filter(([, p]) => p.type === "touch");
  }

  // 손가락으로 화면 움직이기: 한 손가락이면 이동, 두 손가락이면 확대/축소+이동
  function startNavigation() {
    const touches = touchList();
    const v = { ...viewRef.current };
    if (touches.length >= 2) {
      const [[ida, a], [idb, b]] = touches;
      gestureRef.current = {
        kind: "pinch",
        ids: [ida, idb],
        startDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        startCenter: [(a.x + b.x) / 2, (a.y + b.y) / 2],
        startView: v,
      };
    } else if (touches.length === 1) {
      const [[id, p]] = touches;
      gestureRef.current = { kind: "pan", id, sx: p.x, sy: p.y, startView: v };
    } else {
      gestureRef.current = null;
    }
  }

  function startDraw(e) {
    const p = toWorld(e.clientX, e.clientY);
    const t = toolRef.current;
    if (t === "eraser") {
      gestureRef.current = { kind: "erase", id: e.pointerId, pointerType: e.pointerType, before: presentRef.current, start: Date.now() };
      eraseAt([p]);
    } else {
      gestureRef.current = {
        kind: "draw",
        id: e.pointerId,
        pointerType: e.pointerType,
        start: Date.now(),
        stroke: {
          tool: t,
          color: t === "hl" ? hlColor : penColor,
          size: WIDTHS[t][widthIdx[t]],
          points: [p],
        },
      };
      requestPaint(false, true);
    }
  }

  function finishGesture(g, keep) {
    gestureRef.current = null;
    if (g.kind === "draw") {
      if (keep) dispatch({ type: "add", stroke: g.stroke });
      requestPaint(false, true);
    } else if (g.kind === "erase") {
      if (keep) {
        dispatch({ type: "commit", before: g.before });
      } else {
        presentRef.current = g.before;
        dispatch({ type: "set", strokes: g.before });
      }
    }
  }

  function enablePenMode() {
    setPenMode(true);
    penModeRef.current = true;
    savePrefs({ penMode: true });
  }

  function handlePointerDown(e) {
    setPickerOpen(false);
    setMenuOpen(false);
    surfaceRef.current.setPointerCapture?.(e.pointerId);
    const [sx, sy] = toScreen(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, { x: sx, y: sy, type: e.pointerType });
    if (e.pointerType === "pen" && !penModeRef.current) enablePenMode();
    const g = gestureRef.current;

    if (e.pointerType === "touch") {
      // 펜으로 쓰는 중에 닿은 손바닥은 무시
      if (g && (g.kind === "draw" || g.kind === "erase") && g.pointerType === "pen") return;
      const fingerDraws = !penModeRef.current && toolRef.current !== "move";
      if (!fingerDraws) {
        startNavigation();
        return;
      }
      if (touchList().length >= 2) {
        // 한 손가락으로 그리다가 두 번째 손가락이 닿으면 확대/이동으로 전환
        if (g && (g.kind === "draw" || g.kind === "erase")) {
          finishGesture(g, Date.now() - g.start > CANCEL_STROKE_MS);
        }
        startNavigation();
        return;
      }
      if (!g) startDraw(e);
      return;
    }

    // 마우스, 펜
    if (g) return;
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
    if (toolRef.current === "move" || spaceRef.current || e.button === 1) {
      gestureRef.current = { kind: "pan", id: e.pointerId, sx, sy, startView: { ...viewRef.current } };
      return;
    }
    startDraw(e);
  }

  function handlePointerMove(e) {
    const ptr = pointersRef.current.get(e.pointerId);
    if (!ptr) return;
    const [sx, sy] = toScreen(e.clientX, e.clientY);
    ptr.x = sx;
    ptr.y = sy;
    const g = gestureRef.current;
    if (!g) return;

    if ((g.kind === "draw" || g.kind === "erase") && g.id === e.pointerId) {
      const events = e.nativeEvent.getCoalescedEvents?.() || [];
      const pts = (events.length ? events : [e.nativeEvent]).map((ev) => toWorld(ev.clientX, ev.clientY));
      if (g.kind === "draw") {
        const list = g.stroke.points;
        const minGap = 0.6 / viewRef.current.z;
        for (const p of pts) {
          const last = list[list.length - 1];
          if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= minGap) list.push(p);
        }
        requestPaint(false, true);
      } else {
        eraseAt(pts);
      }
    } else if (g.kind === "pan" && g.id === e.pointerId) {
      setView({ x: g.startView.x + (sx - g.sx), y: g.startView.y + (sy - g.sy), z: g.startView.z });
    } else if (g.kind === "pinch" && g.ids.includes(e.pointerId)) {
      const a = pointersRef.current.get(g.ids[0]);
      const b = pointersRef.current.get(g.ids[1]);
      if (!a || !b) return;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const sv = g.startView;
      const z = clamp((sv.z * dist) / g.startDist, 0.05, MAX_Z);
      // 처음 두 손가락 가운데에 있던 종이 위치가 지금 두 손가락 가운데를 따라오게
      const wx = (g.startCenter[0] - sv.x) / sv.z;
      const wy = (g.startCenter[1] - sv.y) / sv.z;
      setView({ x: cx - wx * z, y: cy - wy * z, z });
    }
  }

  function handlePointerUp(e) {
    const ptr = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;
    if (!g || !ptr) return;

    if ((g.kind === "draw" || g.kind === "erase") && g.id === e.pointerId) {
      finishGesture(g, true);
    } else if ((g.kind === "pan" && g.id === e.pointerId) || (g.kind === "pinch" && g.ids.includes(e.pointerId))) {
      if (ptr.type === "touch") {
        const fingerDraws = !penModeRef.current && toolRef.current !== "move";
        // 손가락으로 그리는 모드에서는 남은 손가락이 갑자기 그리지 않도록 모두 뗄 때까지 기다립니다.
        if (fingerDraws && g.kind === "pinch") {
          gestureRef.current = touchList().length ? { kind: "wait" } : null;
        } else {
          startNavigation();
        }
      } else {
        gestureRef.current = null;
      }
    } else if (g.kind === "wait" && !touchList().length) {
      gestureRef.current = null;
    }
  }

  // 마우스 휠: 이동, Ctrl+휠(노트북 터치패드 두 손가락 확대 포함): 확대/축소
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? sizeRef.current.h : 1;
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        zoomAt(v.z * Math.exp(-e.deltaY * unit * 0.0025), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        setView({ x: v.x - e.deltaX * unit, y: v.y - e.deltaY * unit, z: v.z });
      }
    };
    // iOS 사파리가 화면 전체를 확대해 버리지 않도록
    const stop = (e) => e.preventDefault();
    el.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("gesturestart", stop);
    return () => {
      el.removeEventListener("wheel", onWheel);
      document.removeEventListener("gesturestart", stop);
    };
  }, [setView, zoomAt]);

  // 단축키: H 이동, P 펜, M 형광펜, E 지우개, 스페이스+끌기 이동, Ctrl+Z 되돌리기
  useEffect(() => {
    const isTyping = (e) => {
      const t = e.target;
      return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const onKeyDown = (e) => {
      if (isTyping(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        e.preventDefault();
        if (!spaceRef.current) {
          spaceRef.current = true;
          setSpaceDown(true);
        }
        return;
      }
      const t = SHORTCUTS[e.key.toLowerCase()];
      if (t) setTool(t);
    };
    const onKeyUp = (e) => {
      if (e.key === " ") {
        spaceRef.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  function handleClear() {
    setMenuOpen(false);
    if (!board.present.length) return;
    if (!window.confirm("필기를 모두 지울까요? (지문은 그대로 남아요)")) return;
    dispatch({ type: "clear" });
  }

  function togglePenMode() {
    const next = !penMode;
    setPenMode(next);
    penModeRef.current = next;
    savePrefs({ penMode: next });
  }

  function setPanel(hidden) {
    setPanelHidden(hidden);
    setPickerOpen(false);
    savePrefs({ panelHidden: hidden });
  }

  const drawingTool = tool === "pen" || tool === "hl";
  const color = tool === "hl" ? hlColor : penColor;
  const setColor = tool === "hl" ? setHlColor : setPenColor;
  const quick = tool === "hl" ? HL_QUICK : PEN_QUICK;

  const cursor =
    tool === "move" || spaceDown ? "grab" : tool === "eraser" ? ERASER_CURSOR : "crosshair";

  return (
    <div className="wbx" ref={rootRef}>
      {/* 종이 + 지문 (화면 이동/확대에 맞춰 통째로 움직임) */}
      <div className="wbx-paper" ref={paperRef} style={{ width: PAPER_W, height: paperH }}>
        <div ref={passageRef} className="wbx-passage" style={{ left: MARGIN_X, top: PASSAGE_TOP, width: TEXT_W }}>
          <h2 className="wbx-title">{title}</h2>
          <div className="wbx-text">{text}</div>
        </div>
      </div>

      <canvas ref={mainCanvasRef} className="wbx-canvas" />
      <canvas ref={liveCanvasRef} className="wbx-canvas" />
      <div
        ref={surfaceRef}
        className="wbx-surface"
        style={{ cursor }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* 왼쪽 위: 메뉴 */}
      <div className="wbx-menu-wrap">
        <button
          type="button"
          className={`wbx-island wbx-icon-btn${menuOpen ? " active" : ""}`}
          aria-label="메뉴"
          onClick={() => {
            setMenuOpen((o) => !o);
            setPickerOpen(false);
          }}
        >
          <MenuIcon />
        </button>
        {menuOpen && (
          <div className="wbx-island wbx-menu">
            <Link href={backHref} className="wbx-menu-item">
              <BackIcon /> 지문 목록으로
            </Link>
            <button
              type="button"
              className="wbx-menu-item"
              onClick={() => {
                setMenuOpen(false);
                fitToPassage();
              }}
            >
              <FitIcon /> 지문에 맞추기
            </button>
            <button type="button" className="wbx-menu-item" onClick={togglePenMode}>
              <StylusIcon /> 펜 모드 {penMode ? "끄기" : "켜기"}
              <span className="wbx-menu-sub">
                {penMode ? "지금: 펜으로만 그리고 손가락으로는 화면 이동" : "지금: 손가락으로도 그리기"}
              </span>
            </button>
            <div className="wbx-menu-sep" />
            <button type="button" className="wbx-menu-item danger" disabled={!board.present.length} onClick={handleClear}>
              <TrashIcon /> 필기 전체 지우기
            </button>
          </div>
        )}
      </div>

      {/* 위 가운데: 도구 막대 */}
      <div className="wbx-island wbx-toolbar">
        {TOOLS.map(({ key, label, shortcut, Icon }) => (
          <button
            key={key}
            type="button"
            className={`wbx-tool${tool === key ? " active" : ""}`}
            title={`${label} — ${shortcut}`}
            aria-label={label}
            onClick={() => setTool(key)}
          >
            <Icon />
            <span className="wbx-shortcut">{shortcut}</span>
          </button>
        ))}
      </div>

      {/* 왼쪽: 색/굵기 패널 (펜, 형광펜일 때) */}
      {drawingTool &&
        (panelHidden ? (
          <button
            type="button"
            className="wbx-island wbx-panel-show"
            aria-label="색·굵기 패널 열기"
            onClick={() => setPanel(false)}
          >
            <PaletteIcon />
            <span className="wbx-panel-show-dot" style={{ background: color }} />
          </button>
        ) : (
          <div className="wbx-island wbx-panel" onPointerDown={(e) => e.stopPropagation()}>
            <div className="wbx-panel-head">
              <span className="wbx-label" style={{ margin: 0 }}>
                {tool === "hl" ? "형광펜 색" : "획 색"}
              </span>
              <button type="button" className="wbx-hide-btn" aria-label="패널 숨기기" onClick={() => setPanel(true)}>
                <ChevronLeftIcon /> 숨기기
              </button>
            </div>
            <div className="wbx-color-row">
              {quick.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`wbx-swatch${color.toLowerCase() === c ? " active" : ""}`}
                  style={{ background: c }}
                  aria-label={c}
                  onClick={() => setColor(c)}
                />
              ))}
              <span className="wbx-divider" />
              <button
                type="button"
                className={`wbx-swatch wbx-swatch-current${pickerOpen ? " active" : ""}`}
                style={{ background: color }}
                aria-label="다른 색 고르기"
                title="다른 색 고르기"
                onClick={() => setPickerOpen((o) => !o)}
              />
            </div>

            <div className="wbx-label">획 굵기</div>
            <div className="wbx-color-row">
              {WIDTH_LABELS.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  className={`wbx-option${widthIdx[tool] === i ? " active" : ""}`}
                  title={label}
                  aria-label={label}
                  onClick={() => setWidthIdx((prev) => ({ ...prev, [tool]: i }))}
                >
                  <StrokeWidthIcon width={WIDTH_ICON[i]} />
                </button>
              ))}
            </div>

            {pickerOpen && (
              <div className="wbx-island wbx-picker-pop">
                <WhiteboardColorPicker color={color} onChange={setColor} shadeIndex={tool === "hl" ? 2 : 4} />
              </div>
            )}
          </div>
        ))}

      {/* 왼쪽 아래: 확대/축소, 되돌리기 */}
      <div className="wbx-footer">
        <div className="wbx-island wbx-group">
          <button type="button" className="wbx-icon-btn" aria-label="축소" onClick={() => zoomCenter(1 / 1.2)}>
            <MinusIcon />
          </button>
          <button
            type="button"
            className="wbx-zoom-label"
            title="100%로"
            onClick={() => {
              const { w, h } = sizeRef.current;
              zoomAt(1, w / 2, h / 2);
            }}
          >
            {zoomPct}%
          </button>
          <button type="button" className="wbx-icon-btn" aria-label="확대" onClick={() => zoomCenter(1.2)}>
            <PlusIcon />
          </button>
        </div>
        <div className="wbx-island wbx-group">
          <button
            type="button"
            className="wbx-icon-btn"
            aria-label="되돌리기"
            disabled={!board.past.length}
            onClick={() => dispatch({ type: "undo" })}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="wbx-icon-btn"
            aria-label="다시하기"
            disabled={!board.future.length}
            onClick={() => dispatch({ type: "redo" })}
          >
            <RedoIcon />
          </button>
        </div>
      </div>

      {(notice || saveFailed) && (
        <div className="wbx-island wbx-toast">
          {saveFailed ? "기기 저장 공간이 부족해 필기를 저장하지 못했어요." : notice}
          {!saveFailed && (
            <button type="button" className="wbx-toast-close" onClick={() => setNotice("")} aria-label="닫기">
              ×
            </button>
          )}
        </div>
      )}
    </div>
  );
}
