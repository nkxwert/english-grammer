"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { LaserPointer } from "@/lib/laserPointer";
import { loadBoard, saveBoard, loadPrefs, savePrefs } from "@/lib/whiteboardStorage";
import WhiteboardColorPicker from "@/components/WhiteboardColorPicker";
import {
  BackIcon,
  BoardIcon,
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
  SelectIcon,
  StrokeWidthIcon,
  StylusIcon,
  TrashIcon,
  ResetIcon,
  UndoIcon,
} from "@/components/whiteboardIcons";

// 화면 전체를 쓰는 Excalidraw 같은 지문 화이트보드.
//
// - 보드는 두 가지: 한정된 큰 종이 한 장(기본) 또는 무한 화이트보드(메뉴에서 바꿈, 기기에 기억).
//   지문(제목+본문)은 HTML 글자로 종이 위에
//   놓이고, 그 위에 화면 크기의 투명 캔버스를 겹쳐 필기를 그립니다. 지문은 캔버스에 그린 게
//   아니라서 지우개나 "필기 전체 지우기"로 절대 지워지지 않습니다.
// - 지문 상태: 위치(x, y), 배율(s), 줄 간격(lh), 줄바꿈 폭(w). 크기를 바꾸면 지문 위 필기도 같은 비율로
//   확대/축소하고, 줄 간격·폭을 바꿔 글자가 다시 배치되면 필기는 자기가 있던 글자를 따라 옮깁니다.
// - 필기 좌표는 종이 기준(world) 좌표로 저장합니다. 화면 좌표 = world * z + (x, y)
const TEXT_W = 720;
const MARGIN_X = 900; // 지문 양옆 여백 (필기할 수 있는 가로 공간)
const PASSAGE_TOP = 80;
const BOTTOM_SPACE = 900; // 지문 아래 여백
const PAPER_W = TEXT_W + MARGIN_X * 2; // 한정된 종이의 기본 폭 (지문이 넓어지면 따라 넓어짐)
const DEFAULT_LH = 2.3; // 기본 줄 간격 (글자 크기의 2.3배)
const DEFAULT_PASSAGE = { x: MARGIN_X, y: PASSAGE_TOP, s: 1, lh: DEFAULT_LH, w: TEXT_W };
const W_MIN = 280; // 지문 줄바꿈 폭 범위
const W_MAX = 2000;
const SIZE_MIN = 0.4;
const SIZE_MAX = 4;
const LH_MIN = 1.2;
const LH_MAX = 4;
const MAX_Z = 10; // 최대 1000%
const MAX_HISTORY = 100;
const ERASER_RADIUS = 10; // 화면 기준 px
const HANDLE_PX = 10; // 지문 손잡이 크기 (화면 기준 px)
const CANCEL_STROKE_MS = 400; // 두 번째 손가락이 이 시간 안에 닿으면 첫 손가락 선은 취소
const PALM_AFTER_PEN_MS = 300; // 펜을 뗀 직후 이 시간 동안 닿은 손은 손바닥으로 보고 무시

const PEN_QUICK = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00"];
const HL_QUICK = ["#ffd43b", "#69db7c", "#f783ac", "#4dabf7", "#ffa94d"];
const WIDTHS = { pen: [2, 4, 7], hl: [14, 22, 32] }; // 빠른 선택 버튼 3개
const WIDTH_RANGE = { pen: [1, 30], hl: [6, 60] }; // 슬라이더로 고를 수 있는 굵기 범위
const WIDTH_LABELS = ["가늘게", "굵게", "아주 굵게"];
const WIDTH_ICON = [1.5, 3, 5];

const TOOLS = [
  { key: "move", label: "이동", shortcut: "H", Icon: HandIcon },
  { key: "select", label: "지문 옮기기·크기", shortcut: "V", Icon: SelectIcon },
  { key: "pen", label: "펜", shortcut: "P", Icon: PenIcon },
  { key: "hl", label: "형광펜", shortcut: "M", Icon: HighlighterIcon },
  { key: "eraser", label: "지우개", shortcut: "E", Icon: EraserIcon },
];
const SHORTCUTS = { h: "move", v: "select", p: "pen", m: "hl", e: "eraser" };

// 지문 손잡이: 모서리는 크기(비율 유지), 아래 가운데는 줄 간격, 양옆은 줄바꿈 폭(한 줄에 들어가는 글자 수)
const HANDLES = [
  { key: "w", fx: 0, fy: 0.5, cursor: "ew-resize" },
  { key: "e", fx: 1, fy: 0.5, cursor: "ew-resize" },
  { key: "nw", fx: 0, fy: 0, cursor: "nwse-resize" },
  { key: "ne", fx: 1, fy: 0, cursor: "nesw-resize" },
  { key: "sw", fx: 0, fy: 1, cursor: "nesw-resize" },
  { key: "se", fx: 1, fy: 1, cursor: "nwse-resize" },
  { key: "s", fx: 0.5, fy: 1, cursor: "ns-resize" },
];

const ERASER_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='22' height='22'%3E%3Ccircle cx='11' cy='11' r='9' fill='white' fill-opacity='0.6' stroke='%231e1e1e' stroke-width='1.5'/%3E%3C/svg%3E\") 11 11, auto";

const EMPTY = { strokes: [], passage: DEFAULT_PASSAGE };

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function isDefaultPassage(p) {
  return p.x === DEFAULT_PASSAGE.x && p.y === DEFAULT_PASSAGE.y && p.s === 1 && p.lh === DEFAULT_LH && p.w === TEXT_W;
}

function validPassage(p) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return DEFAULT_PASSAGE;
  // 예전 버전은 가로·세로 배율(sx, sy)로 저장했으므로 세로 배율을 크기로 씁니다.
  const s = Number.isFinite(p.s) ? p.s : Number.isFinite(p.sy) ? p.sy : 1;
  const lh = Number.isFinite(p.lh) ? p.lh : DEFAULT_LH;
  const w = Number.isFinite(p.w) ? clamp(p.w, W_MIN, W_MAX) : TEXT_W;
  return s > 0 && lh > 0 ? { x: p.x, y: p.y, s, lh, w } : DEFAULT_PASSAGE;
}

// 되돌리기 기록은 "필기 + 지문 위치/크기"를 한 묶음으로 남깁니다.
function boardReducer(state, action) {
  const push = (next) => ({
    past: [...state.past, state.present].slice(-MAX_HISTORY),
    present: next,
    future: [],
  });
  switch (action.type) {
    case "load":
      return { past: [], present: action.present, future: [] };
    case "add":
      return push({ ...state.present, strokes: [...state.present.strokes, action.stroke] });
    // 지우개로 문지르거나 지문을 끄는 동안은 기록 없이 바꾸고, 손을 뗄 때 한 번만 기록을 남깁니다.
    case "set":
      return { ...state, present: action.present };
    case "commit":
      return action.before === state.present
        ? state
        : { past: [...state.past, action.before].slice(-MAX_HISTORY), present: state.present, future: [] };
    case "clear":
      return state.present.strokes.length ? push({ ...state.present, strokes: [] }) : state;
    // 초기화: 필기를 모두 지우고 지문도 처음 위치·크기로 (되돌리기로 되살릴 수 있음)
    case "reset":
      return state.present.strokes.length || !isDefaultPassage(state.present.passage)
        ? push({ strokes: [], passage: DEFAULT_PASSAGE })
        : state;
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

// ---- 펜 선 모양: Excalidraw에서 pressure를 끈 상태(굵기 일정)와 같은 계산(lib/laserPointer.js)으로
// 외곽선을 만들고 채웁니다. 펜을 따라가는 느슨함(streamline)도 Excalidraw와 같게 펜·손가락 0.2, 마우스 0.5.
const STREAMLINE = { pen: 0.2, mouse: 0.5 };

function strokeOutline(s) {
  const lp = new LaserPointer({ size: s.size / 2, streamline: s.sl ?? STREAMLINE.pen });
  for (const p of s.points) lp.addPoint([p[0], p[1], 1]);
  return lp.getStrokeOutline();
}

// Excalidraw의 getSvgPathFromStroke와 같은 방식: 외곽선 점들 사이를 중간점 기준 곡선으로 잇기
function outlineToPath(pts) {
  const path = new Path2D();
  if (!pts.length) return path;
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  const [lx, ly] = pts[pts.length - 1];
  path.quadraticCurveTo(lx, ly, (lx + pts[0][0]) / 2, (ly + pts[0][1]) / 2);
  path.lineTo(pts[0][0], pts[0][1]);
  path.closePath();
  return path;
}

const pathCache = new WeakMap();

function drawStroke(ctx, s, live = false) {
  if (!s.points.length) return;
  let path = live ? null : pathCache.get(s);
  if (!path) {
    path = outlineToPath(strokeOutline(s));
    if (!live) pathCache.set(s, path);
  }
  ctx.save();
  ctx.globalAlpha = s.tool === "hl" ? 0.4 : 1;
  ctx.fillStyle = s.color;
  ctx.fill(path);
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

function strokeCenter(s) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of s.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

// baseH: 지금 줄 간격으로 배치했을 때, 배율 적용 전 지문 높이
function passageBox(p, baseH) {
  return { x: p.x, y: p.y, w: p.w * p.s, h: baseH * p.s };
}

// 점(px, py)과 사각형 사이 거리. 같은 줄을 먼저 고르도록 위아래 거리에 가중치를 둡니다.
function rectDistance(r, px, py) {
  const dx = px < r.left ? r.left - px : px > r.right ? px - r.right : 0;
  const dy = py < r.top ? r.top - py : py > r.bottom ? py - r.bottom : 0;
  return dx + dy * 3;
}

// 메뉴 한 칸: 아이콘 + 이름 한 줄, 오른쪽 (?)를 누르면 아래에 설명이 펼쳐짐
function MenuRow({ icon, label, onClick, help, helpOpen, onHelp }) {
  return (
    <>
      <div className="wbx-menu-row">
        <button type="button" className="wbx-menu-item" onClick={onClick}>
          {icon} <span className="wbx-menu-label">{label}</span>
        </button>
        <button
          type="button"
          className={`wbx-help-btn${helpOpen ? " active" : ""}`}
          aria-label="설명 보기"
          aria-expanded={helpOpen}
          onClick={onHelp}
        >
          ?
        </button>
      </div>
      {helpOpen && <div className="wbx-menu-help">{help}</div>}
    </>
  );
}

export default function PassageWhiteboard({ storageKey, title, text, backHref }) {
  const [board, dispatch] = useReducer(boardReducer, { past: [], present: EMPTY, future: [] });
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);

  const [tool, setTool] = useState("pen");
  const [penColor, setPenColor] = useState(PEN_QUICK[1]);
  const [hlColor, setHlColor] = useState(HL_QUICK[0]);
  const [widths, setWidths] = useState({ pen: WIDTHS.pen[1], hl: WIDTHS.hl[1] });
  const [panelHidden, setPanelHidden] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(null); // 메뉴에서 (?) 설명을 펼친 항목
  const [penMode, setPenMode] = useState(false);
  const [moveNotes, setMoveNotes] = useState(true);
  const [boardMode, setBoardMode] = useState("paper"); // "paper" 한정된 종이 | "infinite" 무한 화이트보드
  const [spaceDown, setSpaceDown] = useState(false);
  const [hoverCursor, setHoverCursor] = useState(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [baseH, setBaseH] = useState(600); // 배율 적용 전 지문 높이
  const textTopRef = useRef(80); // 지문 안에서 본문이 시작하는 위치 (제목 아래, 배율 적용 전)

  const { strokes, passage } = board.present;
  const box = passageBox(passage, baseH);

  // 종이 높이: 지문 아래 여백과 필기가 모두 들어가게
  const maxStroke = useMemo(() => {
    let mx = 0, my = 0;
    for (const s of strokes)
      for (const p of s.points) {
        if (p[0] > mx) mx = p[0];
        if (p[1] > my) my = p[1];
      }
    return { x: mx, y: my };
  }, [strokes]);
  const paperH = Math.ceil(
    Math.max(PASSAGE_TOP + baseH + BOTTOM_SPACE, box.y + box.h + 600, maxStroke.y + 300)
  );
  const paperW = Math.ceil(Math.max(PAPER_W, box.x + box.w + MARGIN_X / 2, maxStroke.x + 300));
  const infinite = boardMode === "infinite";

  const rootRef = useRef(null);
  const surfaceRef = useRef(null);
  const paperRef = useRef(null);
  const passageRef = useRef(null);
  const textRef = useRef(null);
  const mainCanvasRef = useRef(null);
  const liveCanvasRef = useRef(null);

  const viewRef = useRef({ x: 0, y: 0, z: 1 });
  const sizeRef = useRef({ w: 1, h: 1, dpr: 1 });
  const paperHRef = useRef(paperH);
  paperHRef.current = paperH;
  const paperWRef = useRef(paperW);
  paperWRef.current = paperW;
  const infiniteRef = useRef(infinite);
  infiniteRef.current = infinite;
  const baseHRef = useRef(baseH);
  baseHRef.current = baseH;
  const presentRef = useRef(board.present);
  presentRef.current = board.present;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const penModeRef = useRef(penMode);
  penModeRef.current = penMode;
  const moveNotesRef = useRef(moveNotes);
  moveNotesRef.current = moveNotes;
  const spaceRef = useRef(false);
  const pointersRef = useRef(new Map()); // 화면에 닿아 있는 손가락/펜/마우스
  const gestureRef = useRef(null); // 지금 하고 있는 동작 (그리기/지우기/이동/두 손가락/지문 옮기기)
  const sliderSnapRef = useRef(null); // 지문 크기·줄 간격 슬라이더를 움직이기 시작한 순간의 상태
  const penDownRef = useRef(false); // 펜이 화면에 닿아 있는지
  const penUpAtRef = useRef(0); // 펜을 마지막으로 뗀 시각
  const ignoredTouchesRef = useRef(new Set()); // 손바닥으로 보고 무시하는 터치
  const fittedRef = useRef(false);
  const rafRef = useRef(0);
  const dirtyRef = useRef({ main: false, live: false });

  // ---- 설정/저장된 필기 불러오기 ----
  useEffect(() => {
    const prefs = loadPrefs();
    setPenMode(!!prefs.penMode);
    setPanelHidden(!!prefs.panelHidden);
    if (prefs.moveNotes === false) setMoveNotes(false);
    if (prefs.boardMode === "infinite") setBoardMode("infinite");
    if (prefs.widths) {
      const ok = (t) => Number.isFinite(prefs.widths[t]) && prefs.widths[t] >= WIDTH_RANGE[t][0] && prefs.widths[t] <= WIDTH_RANGE[t][1];
      setWidths((prev) => ({ pen: ok("pen") ? prefs.widths.pen : prev.pen, hl: ok("hl") ? prefs.widths.hl : prev.hl }));
    }
  }, []);

  useEffect(() => {
    const saved = loadBoard(storageKey);
    dispatch({
      type: "load",
      present: { strokes: saved?.strokes || [], passage: validPassage(saved?.passage) },
    });
    if (saved && saved.strokes.length && saved.text !== text) {
      setNotice("선생님이 지문을 수정해서 예전 필기 위치가 조금 어긋날 수 있어요.");
    }
    setLoaded(true);
  }, [storageKey, text]);

  // ---- 필기가 바뀔 때마다 기기에 저장 (잠깐 모았다가 한 번에) ----
  const pendingSaveRef = useRef(undefined);
  useEffect(() => {
    if (!loaded) return;
    const { strokes: st, passage: ps } = board.present;
    const data = !st.length && isDefaultPassage(ps) ? null : { text, strokes: st, passage: ps, updatedAt: Date.now() };
    pendingSaveRef.current = data;
    const t = setTimeout(() => {
      pendingSaveRef.current = undefined;
      setSaveFailed(!saveBoard(storageKey, data));
    }, 400);
    return () => clearTimeout(t);
  }, [board.present, loaded, storageKey, text]);

  useEffect(() => {
    const flush = () => {
      if (pendingSaveRef.current !== undefined) {
        saveBoard(storageKey, pendingSaveRef.current);
        pendingSaveRef.current = undefined;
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
      if (!infiniteRef.current) {
        ctx.beginPath();
        ctx.rect(0, 0, paperWRef.current, ph);
        ctx.clip();
      }
      return ctx;
    };
    if (dirtyRef.current.main && mainCanvasRef.current) {
      const ctx = prep(mainCanvasRef.current);
      for (const s of presentRef.current.strokes) drawStroke(ctx, s);
      ctx.restore();
    }
    if (dirtyRef.current.live && liveCanvasRef.current) {
      const ctx = prep(liveCanvasRef.current);
      const g = gestureRef.current;
      if (g && g.kind === "draw") drawStroke(ctx, g.stroke, true);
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
  // 지금 보드에서 가능한 가장 작은 배율 (한정된 종이는 종이 전체가 화면에 들어오는 정도까지)
  const minZoom = useCallback(() => {
    if (infiniteRef.current) return 0.1;
    const { w, h } = sizeRef.current;
    return Math.min(1, Math.min(w / paperWRef.current, h / paperHRef.current) * 0.9);
  }, []);

  const clampView = useCallback((v) => {
    const { w, h } = sizeRef.current;
    const z = clamp(v.z, minZoom(), MAX_Z);
    if (infiniteRef.current) return { x: v.x, y: v.y, z };
    const ph = paperHRef.current;
    const pw = paperWRef.current;
    // 종이가 화면 가운데를 벗어나지 않게 해서 지문을 잃어버리지 않도록 합니다.
    const x = clamp(v.x, w / 2 - pw * z, w / 2);
    const y = clamp(v.y, h / 2 - ph * z, h / 2);
    return { x, y, z };
  }, [minZoom]);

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
      // 배율을 먼저 한계 안으로 맞춘 뒤 위치를 계산합니다. (한계에서 더 누르면 위치만 밀려 엉뚱한 곳으로 가던 문제)
      const nz = clamp(z2, minZoom(), MAX_Z);
      if (nz === v.z) return;
      const wx = (sx - v.x) / v.z;
      const wy = (sy - v.y) / v.z;
      setView({ x: sx - wx * nz, y: sy - wy * nz, z: nz });
    },
    [setView, minZoom]
  );

  const zoomCenter = (factor) => {
    const { w, h } = sizeRef.current;
    zoomAt(viewRef.current.z * factor, w / 2, h / 2);
  };

  // 지문이 화면 폭에 맞게 보이도록
  const fitToPassage = useCallback(() => {
    const { w } = sizeRef.current;
    const b = passageBox(presentRef.current.passage, baseHRef.current);
    // 넓은 화면에서는 왼쪽 패널에 지문이 가리지 않도록 양옆을 비워 둡니다.
    const room = w >= 900 ? w - 480 : w - 48;
    const z = clamp(room / b.w, 0.2, 1.2);
    setView({ x: w / 2 - (b.x + b.w / 2) * z, y: 72 - (b.y - 24) * z, z });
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
      baseHRef.current = ps.offsetHeight;
      setBaseH(ps.offsetHeight);
      if (textRef.current) textTopRef.current = textRef.current.offsetTop;
      setView(viewRef.current);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    ro.observe(ps);
    return () => ro.disconnect();
  }, [setView]);

  // 저장된 지문 위치를 불러온 뒤 처음 한 번 지문에 맞추기
  useEffect(() => {
    if (!loaded || fittedRef.current) return;
    fittedRef.current = true;
    fitToPassage();
  }, [loaded, fitToPassage]);

  // 종이 높이가 바뀌면 이동 범위 다시 맞추기, 필기가 바뀌면 다시 그리기
  useEffect(() => {
    setView(viewRef.current);
  }, [paperH, paperW, infinite, setView]);

  useEffect(() => {
    requestPaint(true, false);
  }, [strokes, requestPaint]);

  // ---- 지문 옮기기/크기/줄 간격/폭 ----
  // 본문 글자 하나하나의 위치 (지문 안 좌표, 배율 적용 전). 줄바꿈 문자는 건너뜁니다.
  function measureChars() {
    const textEl = textRef.current;
    const psEl = passageRef.current;
    const node = textEl?.firstChild;
    if (!node || node.nodeType !== 3) return [];
    const base = psEl.getBoundingClientRect();
    const k = viewRef.current.z * presentRef.current.passage.s;
    const range = document.createRange();
    const out = [];
    const str = node.textContent;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "\n") continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      out.push({
        i,
        left: (r.left - base.left) / k,
        top: (r.top - base.top) / k,
        right: (r.right - base.left) / k,
        bottom: (r.bottom - base.top) / k,
      });
    }
    return out;
  }

  // 글자 i의 지문 안 좌표 (지금 배치 기준)
  function charPos(i) {
    const node = textRef.current?.firstChild;
    if (!node || node.nodeType !== 3 || i >= node.textContent.length) return null;
    const base = passageRef.current.getBoundingClientRect();
    const k = viewRef.current.z * presentRef.current.passage.s;
    const range = document.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const r = range.getBoundingClientRect();
    return [(r.left - base.left) / k, (r.top - base.top) / k];
  }

  function passageSnapshot() {
    const cur = presentRef.current;
    const p = cur.passage;
    const b = passageBox(p, baseHRef.current);
    const pad = 16;
    const attached = new Map(); // 지문 위 필기 번호 → { 가운데 좌표, 붙어 있는 글자 }
    if (moveNotesRef.current) {
      let chars = null;
      cur.strokes.forEach((s, i) => {
        const [cx, cy] = strokeCenter(s);
        if (cx < b.x - pad || cx > b.x + b.w + pad || cy < b.y - pad || cy > b.y + b.h + pad) return;
        // 필기 가운데에서 가장 가까운 본문 글자를 찾아 둡니다. (줄 간격·폭이 바뀌면 이 글자를 따라감)
        chars ??= measureChars();
        const lx = (cx - p.x) / p.s;
        const ly = (cy - p.y) / p.s;
        let best = null;
        let bestD = Infinity;
        if (ly >= textTopRef.current - 8) {
          for (const c of chars) {
            const d = rectDistance(c, lx, ly);
            if (d < bestD) {
              bestD = d;
              best = c;
            }
          }
        }
        attached.set(i, { cx, cy, char: best ? { i: best.i, left: best.left, top: best.top } : null });
      });
    }
    return { before: cur, passage: p, attached, baseH: baseHRef.current };
  }

  // 지문을 next로 바꾸고, 지문 위에 있던 필기도 따라 옮깁니다.
  // - 크기·위치: 지문과 같은 비율로 확대/축소, 이동
  // - 줄 간격·폭(글자가 다시 배치됨): 필기 모양은 그대로 두고, 붙어 있던 글자가 움직인 만큼 옮김
  function applyPassage(snap, nextRaw) {
    const r4 = (v) => Math.round(v * 10000) / 10000;
    const next = {
      x: r4(nextRaw.x),
      y: r4(nextRaw.y),
      s: r4(nextRaw.s),
      lh: Math.round(nextRaw.lh * 100) / 100,
      w: Math.round(nextRaw.w),
    };
    const p0 = snap.passage;
    const r1 = (v) => Math.round(v * 10) / 10;
    let strokesNext = snap.before.strokes;

    if (snap.attached.size) {
      const reflow = next.lh !== p0.lh || next.w !== p0.w;
      let newCharPos = null;
      if (reflow) {
        // 새 줄 간격·폭으로 글자를 바로 배치해 보고 위치를 잽니다. (React도 곧 같은 값으로 그림)
        passageRef.current.style.width = `${next.w}px`;
        textRef.current.style.lineHeight = String(next.lh);
        newCharPos = new Map();
        for (const a of snap.attached.values()) {
          if (a.char && !newCharPos.has(a.char.i)) newCharPos.set(a.char.i, charPos(a.char.i));
        }
      }
      const f = next.s / p0.s;
      strokesNext = snap.before.strokes.map((s, i) => {
        const a = snap.attached.get(i);
        if (!a) return s;
        const np = reflow && a.char ? newCharPos.get(a.char.i) : null;
        // 기준점: 글자가 다시 배치되면 붙어 있던 글자, 아니면 지문 왼쪽 위. 기준점을 따라 옮기고 배율만큼 키움
        const [ox, oy, nx, ny] = np
          ? [p0.x + a.char.left * p0.s, p0.y + a.char.top * p0.s, next.x + np[0] * next.s, next.y + np[1] * next.s]
          : [p0.x, p0.y, next.x, next.y];
        if (ox === nx && oy === ny && f === 1) return s;
        return {
          ...s,
          points: s.points.map(([x, y, ...rest]) => [r1(nx + (x - ox) * f), r1(ny + (y - oy) * f), ...rest]),
          size: s.size * f,
        };
      });
    }
    const present = { strokes: strokesNext, passage: next };
    presentRef.current = present;
    snap.lastPresent = present;
    dispatch({ type: "set", present });
  }

  function passageFromDrag(g, [px, py]) {
    const p0 = g.snap.passage;
    const bh = g.snap.baseH;
    const w0 = p0.w * p0.s;
    const h0 = bh * p0.s;
    if (g.mode === "move") {
      return { ...p0, x: p0.x + px - g.start[0], y: p0.y + py - g.start[1] };
    }
    if (g.mode === "e" || g.mode === "w") {
      // 양옆 손잡이: 글자 크기는 그대로, 줄바꿈 폭을 바꿔 한 줄에 들어가는 글자 수를 바꿉니다.
      const right = p0.x + w0;
      const wNext = clamp((g.mode === "e" ? px - p0.x : right - px) / p0.s, W_MIN, W_MAX);
      return { ...p0, w: wNext, x: g.mode === "e" ? p0.x : right - wNext * p0.s };
    }
    if (g.mode === "s") {
      // 아래 손잡이: 본문 높이가 손잡이를 따라오도록 줄 간격을 바꿉니다. (본문 높이 ∝ 줄 간격)
      const top = textTopRef.current * p0.s;
      const textH0 = Math.max(1, h0 - top);
      const textH1 = py - p0.y - top;
      return { ...p0, lh: clamp((p0.lh * textH1) / textH0, LH_MIN, LH_MAX) };
    }
    // 모서리 손잡이: 반대쪽 모서리를 고정하고 가로세로 같은 비율로 키우기
    const h = HANDLES.find((hd) => hd.key === g.mode);
    const dirx = h.fx ? 1 : -1;
    const diry = h.fy ? 1 : -1;
    const ax = h.fx ? p0.x : p0.x + w0;
    const ay = h.fy ? p0.y : p0.y + h0;
    const vx = (px - ax) * dirx;
    const vy = (py - ay) * diry;
    const f = clamp((vx * w0 + vy * h0) / (w0 * w0 + h0 * h0), SIZE_MIN / p0.s, SIZE_MAX / p0.s);
    const sNext = p0.s * f;
    return { ...p0, x: h.fx ? ax : ax - p0.w * sNext, y: h.fy ? ay : ay - bh * sNext, s: sNext };
  }

  // world 좌표가 지문 손잡이/지문 위인지
  function passageHitAt([wx, wy]) {
    const b = passageBox(presentRef.current.passage, baseHRef.current);
    const r = (HANDLE_PX + 6) / viewRef.current.z;
    for (const h of HANDLES) {
      if (Math.abs(wx - (b.x + h.fx * b.w)) <= r && Math.abs(wy - (b.y + h.fy * b.h)) <= r) return h.key;
    }
    if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) return "move";
    return null;
  }

  // 패널의 크기·줄 간격 슬라이더 (지문 왼쪽 위 기준)
  function handleSlider(kind, value) {
    // 슬라이더에서 손을 뗐다는 신호가 안 왔더라도(아이패드 사파리), 그 뒤에 필기 등이 바뀌었으면
    // 예전 상태로 되돌리지 않도록 지금 상태에서 새로 시작합니다.
    if (sliderSnapRef.current && sliderSnapRef.current.lastPresent !== presentRef.current) commitSlider();
    if (!sliderSnapRef.current) sliderSnapRef.current = passageSnapshot();
    const cur = presentRef.current.passage;
    applyPassage(sliderSnapRef.current, { ...cur, [kind === "size" ? "s" : kind]: value });
  }

  function commitSlider() {
    const snap = sliderSnapRef.current;
    sliderSnapRef.current = null;
    if (snap && snap.lastPresent === presentRef.current) dispatch({ type: "commit", before: snap.before });
  }
  const commitSliderRef = useRef(commitSlider);
  commitSliderRef.current = commitSlider;

  // 화면 어디서든 손가락/펜/마우스를 떼면 슬라이더 조작이 끝난 것으로 기록
  useEffect(() => {
    const end = () => commitSliderRef.current();
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("touchend", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("touchend", end);
    };
  }, []);

  function resetPassage() {
    const snap = passageSnapshot();
    applyPassage(snap, DEFAULT_PASSAGE);
    dispatch({ type: "commit", before: snap.before });
    requestAnimationFrame(fitToPassage);
  }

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
    const next = cur.strokes.filter((s) => !points.some(([x, y]) => strokeHit(s, x, y, r)));
    if (next.length !== cur.strokes.length) {
      const present = { ...cur, strokes: next };
      presentRef.current = present;
      dispatch({ type: "set", present });
    }
  }

  function touchList() {
    return [...pointersRef.current.entries()].filter(([id, p]) => p.type === "touch" && !ignoredTouchesRef.current.has(id));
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
    const t = toolRef.current;
    if (t === "eraser") {
      gestureRef.current = { kind: "erase", id: e.pointerId, pointerType: e.pointerType, before: presentRef.current, start: Date.now() };
      eraseAt([toWorld(e.clientX, e.clientY)]);
    } else {
      gestureRef.current = {
        kind: "draw",
        id: e.pointerId,
        pointerType: e.pointerType,
        start: Date.now(),
        stroke: {
          tool: t,
          color: t === "hl" ? hlColor : penColor,
          size: widths[t],
          sl: e.pointerType === "mouse" ? STREAMLINE.mouse : STREAMLINE.pen,
          points: [toWorld(e.clientX, e.clientY)],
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
    } else if (g.kind === "erase" || g.kind === "passage") {
      if (keep) {
        dispatch({ type: "commit", before: g.kind === "erase" ? g.before : g.snap.before });
      } else {
        const before = g.kind === "erase" ? g.before : g.snap.before;
        presentRef.current = before;
        dispatch({ type: "set", present: before });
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
    commitSlider();
    const [sx, sy] = toScreen(e.clientX, e.clientY);

    // 펜이 닿아 있거나 막 뗀 참이면 손이 닿은 것은 손바닥으로 보고 무시합니다.
    if (e.pointerType === "touch" && (penDownRef.current || Date.now() - penUpAtRef.current < PALM_AFTER_PEN_MS)) {
      ignoredTouchesRef.current.add(e.pointerId);
      pointersRef.current.set(e.pointerId, { x: sx, y: sy, type: e.pointerType });
      return;
    }
    // 앞 동작의 "뗐다" 신호를 놓친 채 남아 있으면(같은 펜/마우스가 다시 닿음, 또는 이미 화면에서 떨어진
    // 포인터의 동작) 그 동작을 지금까지 그린 대로 마무리하고 새로 시작합니다. 그대로 두면 다음 획이 무시됨.
    const stale = gestureRef.current;
    if (stale && e.pointerType !== "touch" && stale.pointerType !== "touch" && stale.kind !== "pinch" && stale.kind !== "wait") {
      finishGesture(stale, true);
    }
    pointersRef.current.set(e.pointerId, { x: sx, y: sy, type: e.pointerType });
    if (e.pointerType === "pen") {
      if (!penModeRef.current) enablePenMode();
      penDownRef.current = true;
      // 펜이 우선: 손으로 하던 화면 이동/그리기는 멈추고, 지금 닿아 있는 손은 뗄 때까지 무시
      const cur = gestureRef.current;
      if (cur && cur.kind !== "draw" && cur.kind !== "erase" && cur.kind !== "passage") gestureRef.current = null;
      else if (cur && cur.pointerType === "touch") finishGesture(cur, cur.kind === "passage");
      for (const [id, p] of pointersRef.current) {
        if (p.type === "touch") ignoredTouchesRef.current.add(id);
        else if (id !== e.pointerId && p.type === "pen") pointersRef.current.delete(id); // 뗀 신호를 놓친 예전 펜
      }
    }
    const g = gestureRef.current;

    // 지문 옮기기 도구: 지문이나 손잡이를 잡으면 지문을 옮기거나 키웁니다.
    if (toolRef.current === "select" && !g && !spaceRef.current && (e.pointerType !== "mouse" || e.button === 0)) {
      const start = toWorld(e.clientX, e.clientY);
      const mode = (e.pointerType !== "touch" || touchList().length === 1) && passageHitAt(start);
      if (mode) {
        gestureRef.current = { kind: "passage", id: e.pointerId, pointerType: e.pointerType, mode, start, snap: passageSnapshot() };
        return;
      }
    }

    if (e.pointerType === "touch") {
      if (g && g.kind === "passage") {
        // 지문을 옮기다가 두 번째 손가락이 닿으면 옮긴 데까지 남기고 확대/이동으로 전환
        finishGesture(g, true);
        startNavigation();
        return;
      }
      const fingerDraws = !penModeRef.current && (toolRef.current === "pen" || toolRef.current === "hl" || toolRef.current === "eraser");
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
    const t = toolRef.current;
    if (t === "move" || t === "select" || spaceRef.current || e.button === 1) {
      gestureRef.current = { kind: "pan", id: e.pointerId, sx, sy, startView: { ...viewRef.current } };
      return;
    }
    startDraw(e);
  }

  function handlePointerMove(e) {
    if (ignoredTouchesRef.current.has(e.pointerId)) return;
    const ptr = pointersRef.current.get(e.pointerId);
    if (!ptr) {
      // 마우스를 지문 위에 올리면 옮기기/크기 조절 커서 표시
      if (e.pointerType === "mouse" && e.target === surfaceRef.current && toolRef.current === "select" && !gestureRef.current) {
        const hit = passageHitAt(toWorld(e.clientX, e.clientY));
        const c = hit === "move" ? "move" : hit ? HANDLES.find((h) => h.key === hit).cursor : null;
        if (c !== hoverCursor) setHoverCursor(c);
      }
      return;
    }
    const [sx, sy] = toScreen(e.clientX, e.clientY);
    ptr.x = sx;
    ptr.y = sy;
    const g = gestureRef.current;
    if (!g) return;

    if ((g.kind === "draw" || g.kind === "erase") && g.id === e.pointerId) {
      if (g.kind === "draw") {
        // Excalidraw처럼 화면이 갱신될 때 한 번씩만 점을 받고(촘촘한 getCoalescedEvents는 쓰지 않음),
        // 바로 앞 점과 똑같은 점만 버립니다.
        const list = g.stroke.points;
        const p = toWorld(e.clientX, e.clientY);
        const last = list[list.length - 1];
        if (p[0] !== last[0] || p[1] !== last[1]) list.push(p);
        requestPaint(false, true);
      } else {
        // 지우개는 빨리 문질러도 빠짐없이 지우도록 촘촘한 점까지 씁니다.
        const events = e.getCoalescedEvents?.() || [];
        const evs = events.length ? events : [e];
        eraseAt(evs.map((ev) => toWorld(ev.clientX, ev.clientY)));
      }
    } else if (g.kind === "passage" && g.id === e.pointerId) {
      applyPassage(g.snap, passageFromDrag(g, toWorld(e.clientX, e.clientY)));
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
      const z = clamp((sv.z * dist) / g.startDist, minZoom(), MAX_Z);
      // 처음 두 손가락 가운데에 있던 종이 위치가 지금 두 손가락 가운데를 따라오게
      const wx = (g.startCenter[0] - sv.x) / sv.z;
      const wy = (g.startCenter[1] - sv.y) / sv.z;
      setView({ x: cx - wx * z, y: cy - wy * z, z });
    }
  }

  function handlePointerUp(e) {
    const ptr = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    if (ignoredTouchesRef.current.delete(e.pointerId)) return;
    if (e.pointerType === "pen") {
      penDownRef.current = false;
      penUpAtRef.current = Date.now();
    }
    const g = gestureRef.current;
    if (!g || !ptr) return;

    if ((g.kind === "draw" || g.kind === "erase" || g.kind === "passage") && g.id === e.pointerId) {
      finishGesture(g, true);
    } else if ((g.kind === "pan" && g.id === e.pointerId) || (g.kind === "pinch" && g.ids.includes(e.pointerId))) {
      if (ptr.type === "touch") {
        const t = toolRef.current;
        const fingerDraws = !penModeRef.current && (t === "pen" || t === "hl" || t === "eraser");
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

  // ---- 입력 이벤트 연결 (Excalidraw처럼) ----
  // - 누를 때는 보드에서, 움직임/뗌은 창 전체에서 받습니다. (보드 밖으로 나가도 끊기지 않고,
  //   포인터 붙잡기(setPointerCapture)를 쓰지 않아 아이패드에서 신호가 끊기는 일을 줄임)
  // - 보드에 닿은 터치·펜은 기본 동작을 막아, 아이패드의 손글씨 입력(Scribble)·탭·글자 선택 같은
  //   시스템 동작이 짧은 획(한글 획 등)을 가로채지 못하게 합니다.
  const handlersRef = useRef({});
  handlersRef.current = { down: handlePointerDown, move: handlePointerMove, up: handlePointerUp };
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onDown = (e) => {
      if (e.pointerType !== "mouse") e.preventDefault();
      handlersRef.current.down(e);
    };
    const onMove = (e) => handlersRef.current.move(e);
    const onUp = (e) => handlersRef.current.up(e);
    const block = (e) => {
      if (e.cancelable) e.preventDefault();
    };
    el.addEventListener("pointerdown", onDown, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    el.addEventListener("touchstart", block, { passive: false });
    el.addEventListener("touchmove", block, { passive: false });
    el.addEventListener("touchend", block, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      el.removeEventListener("touchstart", block);
      el.removeEventListener("touchmove", block);
      el.removeEventListener("touchend", block);
    };
  }, []);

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

  // 단축키: H 이동, V 지문 옮기기, P 펜, M 형광펜, E 지우개, 스페이스+끌기 이동, Ctrl+Z 되돌리기
  useEffect(() => {
    const isTyping = (e) => {
      const t = e.target;
      return t && ((t.tagName === "INPUT" && t.type !== "range" && t.type !== "checkbox") || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const onKeyDown = (e) => {
      if (isTyping(e)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoRedoRef.current(e.shiftKey ? "redo" : "undo");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        undoRedoRef.current("redo");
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

  // 슬라이더를 움직이던 중이면 그 변경을 먼저 기록한 뒤 되돌리기/다시하기
  function undoRedo(type) {
    commitSlider();
    dispatch({ type });
  }
  const undoRedoRef = useRef(undoRedo);
  undoRedoRef.current = undoRedo;

  // 초기화: 필기 전체 지우기 + 지문·도구·보드 설정을 처음 상태로 (펜 모드는 터치펜을 쓰면 자동으로 켜지므로 그대로)
  function handleReset() {
    setMenuOpen(false);
    if (
      !window.confirm(
        "초기화할까요?\n\n필기를 모두 지우고, 지문 위치·크기·줄 간격·한 줄 길이, 펜·형광펜 색과 굵기, 보드 종류를 처음 상태로 되돌려요.\n(필기와 지문은 되돌리기로 되살릴 수 있어요)"
      )
    )
      return;
    commitSlider();
    dispatch({ type: "reset" });
    setTool("pen");
    setPenColor(PEN_QUICK[1]);
    setHlColor(HL_QUICK[0]);
    const defaultWidths = { pen: WIDTHS.pen[1], hl: WIDTHS.hl[1] };
    setWidths(defaultWidths);
    setBoardMode("paper");
    infiniteRef.current = false;
    setPanelHidden(false);
    setMoveNotes(true);
    savePrefs({ widths: defaultWidths, boardMode: "paper", panelHidden: false, moveNotes: true });
    // 지문이 처음 자리로 돌아간 뒤 화면을 지문에 맞춤
    requestAnimationFrame(() => requestAnimationFrame(fitToPassage));
  }

  function handleClear() {
    setMenuOpen(false);
    if (!strokes.length) return;
    if (!window.confirm("필기를 모두 지울까요? (지문은 그대로 남아요)")) return;
    dispatch({ type: "clear" });
  }

  function toggleBoardMode() {
    const next = infinite ? "paper" : "infinite";
    setBoardMode(next);
    infiniteRef.current = next === "infinite";
    savePrefs({ boardMode: next });
  }

  function togglePenMode() {
    const next = !penMode;
    setPenMode(next);
    penModeRef.current = next;
    savePrefs({ penMode: next });
  }

  // 펜·형광펜 굵기 (기기에 기억)
  function setWidth(t, value) {
    setWidths((prev) => {
      const next = { ...prev, [t]: value };
      savePrefs({ widths: next });
      return next;
    });
  }

  function setPanel(hidden) {
    setPanelHidden(hidden);
    setPickerOpen(false);
    savePrefs({ panelHidden: hidden });
  }

  const drawingTool = tool === "pen" || tool === "hl";
  const hasPanel = drawingTool || tool === "select";
  const color = tool === "hl" ? hlColor : penColor;
  const setColor = tool === "hl" ? setHlColor : setPenColor;
  const quick = tool === "hl" ? HL_QUICK : PEN_QUICK;
  const z = zoomPct / 100;
  const handleSize = HANDLE_PX / z;
  const sizePct = Math.round(passage.s * 100);

  const cursor =
    tool === "move" || spaceDown
      ? "grab"
      : tool === "select"
        ? hoverCursor || "default"
        : tool === "eraser"
          ? ERASER_CURSOR
          : "crosshair";

  return (
    <div className={`wbx${infinite ? " wbx-infinite" : ""}`} ref={rootRef}>
      {/* 종이 + 지문 (화면 이동/확대에 맞춰 통째로 움직임) */}
      <div className="wbx-paper" ref={paperRef} style={{ width: paperW, height: paperH }}>
        <div
          ref={passageRef}
          className="wbx-passage"
          style={{
            left: passage.x,
            top: passage.y,
            width: passage.w,
            transform: `scale(${passage.s})`,
          }}
        >
          <h2 className="wbx-title">{title}</h2>
          <div ref={textRef} className="wbx-text" style={{ lineHeight: passage.lh }}>
            {text}
          </div>
        </div>
        {tool === "select" && (
          <div
            className="wbx-sel"
            style={{ left: box.x, top: box.y, width: box.w, height: box.h, borderWidth: 1.5 / z }}
          >
            {HANDLES.map((h) => (
              <span
                key={h.key}
                className="wbx-handle"
                style={{
                  width: handleSize,
                  height: handleSize,
                  borderWidth: 1.5 / z,
                  borderRadius: 3 / z,
                  left: h.fx * box.w - handleSize / 2,
                  top: h.fy * box.h - handleSize / 2,
                }}
              />
            ))}
          </div>
        )}
      </div>

      <canvas ref={mainCanvasRef} className="wbx-canvas" />
      <canvas ref={liveCanvasRef} className="wbx-canvas" />
      <div
        ref={surfaceRef}
        className="wbx-surface"
        style={{ cursor }}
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
            setHelpOpen(null);
            setPickerOpen(false);
          }}
        >
          <MenuIcon />
        </button>
        {menuOpen && (
          <div className="wbx-island wbx-menu">
            <Link href={backHref} className="wbx-menu-item">
              <BackIcon /> <span className="wbx-menu-label">지문 목록으로</span>
            </Link>
            <button
              type="button"
              className="wbx-menu-item"
              onClick={() => {
                setMenuOpen(false);
                fitToPassage();
              }}
            >
              <FitIcon /> <span className="wbx-menu-label">지문에 맞추기</span>
            </button>
            <MenuRow
              icon={<BoardIcon />}
              label={infinite ? "한정된 종이로 바꾸기" : "무한 화이트보드로 바꾸기"}
              onClick={toggleBoardMode}
              helpOpen={helpOpen === "board"}
              onHelp={() => setHelpOpen((h) => (h === "board" ? null : "board"))}
              help={
                <>
                  <b>지금: {infinite ? "무한 화이트보드" : "한정된 종이"}</b>
                  <br />
                  한정된 종이는 지문 둘레에 넓은 여백이 있는 종이 한 장이에요. 무한 화이트보드는 끝없이 어디로든 옮기고
                  쓸 수 있어요.
                </>
              }
            />
            <MenuRow
              icon={<StylusIcon />}
              label={`펜 모드 ${penMode ? "끄기" : "켜기"}`}
              onClick={togglePenMode}
              helpOpen={helpOpen === "pen"}
              onHelp={() => setHelpOpen((h) => (h === "pen" ? null : "pen"))}
              help={
                <>
                  <b>지금: 펜 모드 {penMode ? "켜짐" : "꺼짐"}</b>
                  <br />
                  켜면 펜으로만 그리고 손가락으로는 화면을 움직여요. 끄면 손가락으로도 그릴 수 있어요. 터치펜을 쓰면
                  자동으로 켜져요.
                </>
              }
            />
            <div className="wbx-menu-sep" />
            <button type="button" className="wbx-menu-item danger" disabled={!strokes.length} onClick={handleClear}>
              <TrashIcon /> <span className="wbx-menu-label">필기 전체 지우기</span>
            </button>
            <button type="button" className="wbx-menu-item danger" onClick={handleReset}>
              <ResetIcon /> <span className="wbx-menu-label">초기화</span>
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

      {/* 왼쪽: 색·굵기 패널 (펜, 형광펜) / 지문 크기·줄 간격 패널 (지문 옮기기) */}
      {hasPanel &&
        (panelHidden ? (
          <button
            type="button"
            className="wbx-island wbx-panel-show"
            aria-label="패널 열기"
            onClick={() => setPanel(false)}
          >
            <PaletteIcon />
            {drawingTool && <span className="wbx-panel-show-dot" style={{ background: color }} />}
          </button>
        ) : (
          <div className="wbx-island wbx-panel" onPointerDown={(e) => e.stopPropagation()}>
            <div className="wbx-panel-head">
              <span className="wbx-label" style={{ margin: 0 }}>
                {tool === "select" ? "지문" : tool === "hl" ? "형광펜 색" : "획 색"}
              </span>
              <button type="button" className="wbx-hide-btn" aria-label="패널 숨기기" onClick={() => setPanel(true)}>
                <ChevronLeftIcon /> 숨기기
              </button>
            </div>

            {tool === "select" ? (
              <>
                <p className="wbx-panel-hint">
                  지문을 끌어서 옮기세요. 모서리 손잡이는 크기, 아래 손잡이는 줄 간격, 양옆 손잡이는 한 줄 길이예요.
                </p>
                <div className="wbx-label">
                  크기 <span className="wbx-value">{sizePct}%</span>
                </div>
                <input
                  type="range"
                  className="wbx-range"
                  min={SIZE_MIN * 100}
                  max={SIZE_MAX * 100}
                  step={5}
                  value={sizePct}
                  aria-label="지문 크기"
                  onChange={(e) => handleSlider("size", Number(e.target.value) / 100)}
                  onPointerUp={commitSlider}
                  onKeyUp={commitSlider}
                  onBlur={commitSlider}
                />
                <div className="wbx-label">
                  줄 간격 <span className="wbx-value">{passage.lh.toFixed(1)}배</span>
                </div>
                <input
                  type="range"
                  className="wbx-range"
                  min={LH_MIN}
                  max={LH_MAX}
                  step={0.1}
                  value={passage.lh}
                  aria-label="지문 줄 간격"
                  onChange={(e) => handleSlider("lh", Number(e.target.value))}
                  onPointerUp={commitSlider}
                  onKeyUp={commitSlider}
                  onBlur={commitSlider}
                />
                <div className="wbx-label">
                  한 줄 길이 <span className="wbx-value">{Math.round((passage.w / TEXT_W) * 100)}%</span>
                </div>
                <input
                  type="range"
                  className="wbx-range"
                  min={W_MIN}
                  max={W_MAX}
                  step={10}
                  value={passage.w}
                  aria-label="지문 한 줄 길이"
                  onChange={(e) => handleSlider("w", Number(e.target.value))}
                  onPointerUp={commitSlider}
                  onKeyUp={commitSlider}
                  onBlur={commitSlider}
                />
                <label className="wbx-check">
                  <input
                    type="checkbox"
                    checked={moveNotes}
                    onChange={(e) => {
                      setMoveNotes(e.target.checked);
                      savePrefs({ moveNotes: e.target.checked });
                    }}
                  />
                  지문 위 필기도 함께 움직이기
                </label>
                <button
                  type="button"
                  className="wbx-text-btn"
                  disabled={isDefaultPassage(passage)}
                  onClick={resetPassage}
                >
                  원래 위치·크기로
                </button>
              </>
            ) : (
              <>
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

                <div className="wbx-label">
                  획 굵기 <span className="wbx-value">{widths[tool]}</span>
                </div>
                <div className="wbx-color-row">
                  {WIDTH_LABELS.map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      className={`wbx-option${widths[tool] === WIDTHS[tool][i] ? " active" : ""}`}
                      title={label}
                      aria-label={label}
                      onClick={() => setWidth(tool, WIDTHS[tool][i])}
                    >
                      <StrokeWidthIcon width={WIDTH_ICON[i]} />
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  className="wbx-range"
                  style={{ marginTop: 8 }}
                  min={WIDTH_RANGE[tool][0]}
                  max={WIDTH_RANGE[tool][1]}
                  step={1}
                  value={widths[tool]}
                  aria-label="획 굵기"
                  onChange={(e) => setWidth(tool, Number(e.target.value))}
                />

                {pickerOpen && (
                  <div className="wbx-island wbx-picker-pop">
                    <WhiteboardColorPicker color={color} onChange={setColor} shadeIndex={tool === "hl" ? 2 : 4} />
                  </div>
                )}
              </>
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
            onClick={() => undoRedo("undo")}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="wbx-icon-btn"
            aria-label="다시하기"
            disabled={!board.future.length}
            onClick={() => undoRedo("redo")}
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
