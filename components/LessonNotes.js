"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LaserPointer } from "@/lib/laserPointer";
import { loadSitePrefs, saveSitePrefs } from "@/lib/sitePrefs";
import WhiteboardColorPicker from "@/components/WhiteboardColorPicker";
import { PenIcon, UndoIcon, RedoIcon } from "@/components/whiteboardIcons";

// 논술형 수업 풀이 화면 위에 하는 필기.
//
// - 오른쪽 아래 펜 버튼을 누르면 아래 가운데에 필기 막대가 나오고, 그동안 펜(애플펜슬)·마우스로 그립니다.
//   펜 모드를 끄면 한 손가락으로도 그리고, 두 손가락으로 화면을 내립니다.
// - 문제 카드(data-note-anchor)마다, 그리고 페이지(data-note-root)에 투명 캔버스를 하나씩 넣어 그 안에
//   그립니다. 필기가 카드의 일부라서 화면을 내릴 때는 아무것도 다시 그리지 않고(버벅임 없음), 획을 긋거나
//   크기가 바뀐 카드만 다시 그립니다. 채점 해설이 붙어 카드가 길어져도 필기는 제자리에 남습니다.
// - 형광펜은 항상 펜 아래에 그려 글씨를 가리지 않습니다.
// - 필기는 이 기기에만(localStorage) 수업별로 저장됩니다.

const MAX_HISTORY = 100;
const ERASER_RADIUS = 10;
const STREAMLINE = { pen: 0.2, mouse: 0.5 };
const COLORS = ["#1e1e1e", "#1971c2", "#2f9e44", "#fab005", "#e03131"];
const SIZE_RANGE = { pen: [1, 12], hl: [8, 40] };
const DEFAULT_SIZE = { pen: 3, hl: 18 };
const MAX_LAYER_PIXELS = 8_000_000; // 아주 긴 페이지에서도 캔버스가 너무 커지지 않게 (휴대폰 한도 대비)
const LIVE_MARGIN = 240; // 쓰는 중에 캔버스를 키울 때 둘레 여유 (px)
const CANCEL_STROKE_MS = 400; // 손가락으로 그리다 두 번째 손가락이 이 시간 안에 닿으면 그 획은 취소
const CLOSE_MS = 200; // 필기 막대 닫힘 애니메이션 길이

function loadNotes(key) {
  try {
    const data = JSON.parse(window.localStorage.getItem(key));
    return Array.isArray(data?.strokes) ? data.strokes : [];
  } catch {
    return [];
  }
}

function saveNotes(key, strokes) {
  try {
    if (strokes.length) window.localStorage.setItem(key, JSON.stringify({ strokes, updatedAt: Date.now() }));
    else window.localStorage.removeItem(key);
  } catch {}
}

function outlinePath(s) {
  const lp = new LaserPointer({ size: s.size / 2, streamline: s.sl ?? STREAMLINE.pen });
  for (const p of s.points) lp.addPoint([p[0], p[1], 1]);
  const pts = lp.getStrokeOutline();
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
  path.closePath();
  return path;
}

// 획이 차지하는 영역 (카드 기준 px). 끝난 획은 한 번만 계산해 둠
const boxCache = new WeakMap();
function strokeBox(s, isLive) {
  if (!isLive && boxCache.has(s)) return boxCache.get(s);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of s.points) {
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
  }
  const pad = s.size / 2 + 4;
  const box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  if (!isLive) boxCache.set(s, box);
  return box;
}
function unionBox(a, b) {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
function padBox(b, m) {
  return { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 };
}
// 카드 밖으로 나간 부분은 그리지 않음 (옆으로 스크롤이 생기지 않게). 정수 px로 맞춤
function clampBox(b, W, H) {
  const x = Math.max(0, Math.floor(b.x));
  const y = Math.max(0, Math.floor(b.y));
  const w = Math.min(W, Math.ceil(b.x + b.w)) - x;
  const h = Math.min(H, Math.ceil(b.y + b.h)) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
function containsBox(o, i) {
  return i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
}

const pathCache = new WeakMap();
function strokePath(s) {
  let p = pathCache.get(s);
  if (!p) {
    p = outlinePath(s);
    pathCache.set(s, p);
  }
  return p;
}

function distToSegment(px, py, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - a[0]) * dx + (py - a[1]) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

const anchorOf = (el) => el.getAttribute("data-note-anchor") || "page";
// 손가락으로 그리는 모드에서도 답 칸·버튼 등은 손가락으로 누를 수 있게
const isFormControl = (t) => !!t?.closest?.("textarea, input, select, button, a, label, summary");

// 애플 메모처럼 세워진 도구 그림 (아래가 막대 밖으로 잘림)
function ToolArt({ kind, color }) {
  if (kind === "pen") {
    return (
      <svg viewBox="0 0 32 72" width="32" height="72" aria-hidden="true">
        <path d="M6 72V26L16 4l10 22v46z" fill="#fff" stroke="#c9cdd2" strokeWidth="1.2" />
        <path d="M12.5 12L16 4l3.5 8z" fill={color} />
        <rect x="6" y="40" width="20" height="4" fill={color} />
      </svg>
    );
  }
  if (kind === "hl") {
    return (
      <svg viewBox="0 0 32 72" width="32" height="72" aria-hidden="true">
        <path d="M5 72V24h22v48z" fill="#fff" stroke="#c9cdd2" strokeWidth="1.2" />
        <path d="M9 24V12l14-6v18z" fill={color} />
        <rect x="5" y="36" width="22" height="10" fill={color} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 72" width="32" height="72" aria-hidden="true">
      <path d="M5 72V22h22v50z" fill="#fff" stroke="#c9cdd2" strokeWidth="1.2" />
      <path d="M5 22V12a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v10z" fill="#ef9a9a" />
    </svg>
  );
}

const TOOLS = [
  { key: "pen", label: "펜" },
  { key: "hl", label: "형광펜" },
  { key: "eraser", label: "지우개" },
];

export default function LessonNotes({ storageKey }) {
  const [barState, setBarState] = useState("closed"); // "open" | "closing" | "closed"
  const open = barState === "open";
  const [hist, setHist] = useState({ past: [], present: [], future: [] });
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState("pen");
  const [colors, setColors] = useState({ pen: COLORS[0], hl: COLORS[3] });
  const [sizes, setSizes] = useState(DEFAULT_SIZE);
  const [popover, setPopover] = useState(null); // "size" | "color" | "more"
  const [penMode, setPenMode] = useState(true); // 켜면 펜·마우스로만 그리고 손가락은 화면 이동

  const layersRef = useRef(new Map()); // 카드 id → { el, canvas(필기 있을 때만), x, y, w, h, ratio }
  const liveRef = useRef(null); // 지금 그리는 획 { id, anchor, stroke, start } 또는 지우개 { id, before }
  const presentRef = useRef(hist.present);
  presentRef.current = hist.present;
  const settingsRef = useRef({ tool, colors, sizes, penMode, popover });
  settingsRef.current = { tool, colors, sizes, penMode, popover };
  const dirtyRef = useRef(new Set()); // 다시 그릴 카드
  const rafRef = useRef(0);
  const uiRef = useRef(null);
  const closeTimer = useRef(0);

  useEffect(() => {
    setPenMode(loadSitePrefs().notesPenMode !== false);
  }, []);

  // ---- 불러오기 / 저장 ----
  useEffect(() => {
    setHist({ past: [], present: loadNotes(storageKey), future: [] });
    setLoaded(true);
  }, [storageKey]);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => saveNotes(storageKey, hist.present), 400);
    const flush = () => saveNotes(storageKey, presentRef.current);
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pagehide", flush);
    };
  }, [hist.present, loaded, storageKey]);

  const commit = useCallback((next, before) => {
    setHist((h) => ({
      past: [...h.past, before ?? h.present].slice(-MAX_HISTORY),
      present: next,
      future: [],
    }));
  }, []);

  // ---- 카드마다 캔버스 (필기가 있는 카드에, 필기가 있는 부분만큼만) ----
  // 캔버스가 크면 화면을 내릴 때마다 부담이 되므로, 필기가 없는 카드에는 캔버스를 두지 않고
  // 있는 카드도 글씨가 있는 영역만 덮도록 작게 만듭니다. 쓰는 중에는 여유를 두고 키웁니다.
  const drawLayer = useCallback((id) => {
    const layer = layersRef.current.get(id);
    if (!layer) return;
    const live = liveRef.current?.stroke && liveRef.current.anchor === id ? liveRef.current.stroke : null;
    const mine = presentRef.current.filter((s) => s.anchor === id);
    if (live) mine.push(live);
    const W = layer.el.clientWidth;
    const H = layer.el.clientHeight;
    let box = null;
    for (const s of mine) box = unionBox(box, strokeBox(s, s === live));
    if (box) box = clampBox(box, W, H);
    if (!box) {
      if (layer.canvas) {
        layer.canvas.remove();
        Object.assign(layer, { canvas: null, x: 0, y: 0, w: 0, h: 0, ratio: 0 });
      }
      return;
    }
    if (!layer.canvas) {
      const canvas = document.createElement("canvas");
      canvas.className = "ln-layer";
      canvas.setAttribute("aria-hidden", "true");
      layer.el.appendChild(canvas);
      layer.canvas = canvas;
    }
    // 쓰는 중: 지금 캔버스 안에 들어오면 그대로, 벗어나면 넉넉히 키움 (매번 크기를 바꾸지 않게)
    const cur = { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
    let target = box;
    if (live) {
      target = layer.w && containsBox(cur, box) ? cur : clampBox(padBox(box, LIVE_MARGIN), W, H);
    }
    const dpr = window.devicePixelRatio || 1;
    const ratio = Math.min(dpr, Math.sqrt(MAX_LAYER_PIXELS / (target.w * target.h)));
    const { canvas } = layer;
    if (target.w !== layer.w || target.h !== layer.h || ratio !== layer.ratio) {
      canvas.width = Math.max(1, Math.round(target.w * ratio));
      canvas.height = Math.max(1, Math.round(target.h * ratio));
      canvas.style.width = `${target.w}px`;
      canvas.style.height = `${target.h}px`;
    }
    if (target.x !== layer.x || target.y !== layer.y || !layer.w) {
      canvas.style.transform = `translate(${target.x}px, ${target.y}px)`;
    }
    Object.assign(layer, { ...target, ratio });
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(ratio, 0, 0, ratio, -target.x * ratio, -target.y * ratio);
    // 형광펜을 먼저, 펜을 나중에 그려 형광펜이 항상 글씨 아래로 가게
    for (const hlPass of [true, false]) {
      for (const s of mine) {
        if ((s.tool === "hl") !== hlPass) continue;
        ctx.globalAlpha = s.tool === "hl" ? 0.4 : 1;
        ctx.fillStyle = s.color;
        ctx.fill(s === live ? outlinePath(s) : strokePath(s));
      }
    }
    ctx.globalAlpha = 1;
  }, []);

  const flushDirty = useCallback(() => {
    rafRef.current = 0;
    const ids = [...dirtyRef.current];
    dirtyRef.current.clear();
    for (const id of ids) drawLayer(id);
  }, [drawLayer]);

  const markDirty = useCallback(
    (ids) => {
      for (const id of ids) dirtyRef.current.add(id);
      if (!rafRef.current) rafRef.current = requestAnimationFrame(flushDirty);
    },
    [flushDirty]
  );

  // 카드를 찾아 두고, 크기가 바뀌면 그 카드만 다시 그림
  useEffect(() => {
    const root = document.querySelector("[data-note-root]");
    if (!root) return;
    const layers = layersRef.current;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries)
        for (const [id, l] of layers) if (l.el === e.target && l.canvas) markDirty([id]);
    });
    const drop = (l) => {
      ro.unobserve(l.el);
      l.canvas?.remove();
    };
    const attach = () => {
      const els = [root, ...root.querySelectorAll("[data-note-anchor]")];
      const seen = new Set();
      for (const el of els) {
        const id = anchorOf(el);
        seen.add(id);
        const cur = layers.get(id);
        if (cur && cur.el === el && (!cur.canvas || cur.canvas.parentNode === el)) continue;
        if (cur) drop(cur);
        layers.set(id, { el, canvas: null, x: 0, y: 0, w: 0, h: 0, ratio: 0 });
        ro.observe(el);
        markDirty([id]);
      }
      for (const [id, l] of layers) {
        if (!seen.has(id)) {
          drop(l);
          layers.delete(id);
        }
      }
    };
    attach();
    // 문제 카드가 새로 생기거나 바뀌었을 때만 다시 찾음 (화면 내리기와는 상관없음)
    let pending = 0;
    const isOurs = (n) => n.nodeType === 1 && n.classList.contains("ln-layer");
    const mo = new MutationObserver((records) => {
      if (records.every((r) => [...r.addedNodes, ...r.removedNodes].every(isOurs))) return;
      if (!pending) pending = requestAnimationFrame(() => ((pending = 0), attach()));
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      ro.disconnect();
      cancelAnimationFrame(pending);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      dirtyRef.current.clear();
      for (const l of layers.values()) l.canvas?.remove();
      layers.clear();
    };
  }, [markDirty]);

  // 필기가 바뀌면 바뀐 카드만 다시 그림
  const prevStrokesRef = useRef([]);
  useEffect(() => {
    const prev = prevStrokesRef.current;
    const cur = hist.present;
    prevStrokesRef.current = cur;
    const prevSet = new Set(prev);
    const curSet = new Set(cur);
    const changed = new Set();
    for (const s of cur) if (!prevSet.has(s)) changed.add(s.anchor);
    for (const s of prev) if (!curSet.has(s)) changed.add(s.anchor);
    if (changed.size) markDirty(changed);
  }, [hist.present, markDirty]);

  // ---- 필기 막대 열기/닫기 (닫을 때는 내려가며 사라지는 애니메이션 뒤에 없앰) ----
  function toggleBar() {
    setPopover(null);
    clearTimeout(closeTimer.current);
    if (open) {
      setBarState("closing");
      closeTimer.current = setTimeout(() => setBarState("closed"), CLOSE_MS);
    } else {
      setBarState("open");
    }
  }
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const setPen = useCallback((next) => {
    setPenMode(next);
    saveSitePrefs({ notesPenMode: next });
  }, []);

  // ---- 입력 (필기 막대가 열려 있을 때만) ----
  useEffect(() => {
    if (!open) return;
    let penDown = false;
    const touches = new Map(); // 손가락으로 그리는 모드에서 닿아 있는 손가락 → y
    let twoFingerY = null; // 두 손가락 화면 이동 중이면 두 손가락 가운데 y

    const isUi = (t) => uiRef.current && uiRef.current.contains(t);
    const layerAt = (target) => {
      const el = target?.closest?.("[data-note-anchor]") || document.querySelector("[data-note-root]");
      if (!el) return null;
      const id = anchorOf(el);
      return layersRef.current.has(id) ? id : null;
    };
    const localPoint = (id, cx, cy) => {
      const r = layersRef.current.get(id).el.getBoundingClientRect();
      return [Math.round((cx - r.left) * 10) / 10, Math.round((cy - r.top) * 10) / 10];
    };
    const avgY = () => [...touches.values()].reduce((a, y) => a + y, 0) / touches.size;

    const eraseAt = (cx, cy) => {
      const rects = new Map();
      const cur = presentRef.current;
      const next = cur.filter((s) => {
        let r = rects.get(s.anchor);
        if (r === undefined) {
          const l = layersRef.current.get(s.anchor);
          r = l ? l.el.getBoundingClientRect() : null;
          rects.set(s.anchor, r);
        }
        if (!r || cx < r.left - 40 || cx > r.right + 40 || cy < r.top - 40 || cy > r.bottom + 40) return true;
        const x = cx - r.left;
        const y = cy - r.top;
        const reach = ERASER_RADIUS + s.size / 2;
        const pts = s.points;
        if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) > reach;
        for (let i = 0; i < pts.length - 1; i++) if (distToSegment(x, y, pts[i], pts[i + 1]) <= reach) return false;
        return true;
      });
      if (next.length !== cur.length) {
        presentRef.current = next;
        setHist((h) => ({ ...h, present: next }));
      }
    };

    const startStroke = (e) => {
      const { tool: t, colors: c, sizes: sz } = settingsRef.current;
      if (t === "eraser") {
        liveRef.current = { id: e.pointerId, before: presentRef.current, start: Date.now() };
        eraseAt(e.clientX, e.clientY);
        return;
      }
      const anchor = layerAt(e.target);
      if (!anchor) return;
      liveRef.current = {
        id: e.pointerId,
        anchor,
        start: Date.now(),
        stroke: {
          anchor,
          tool: t,
          color: c[t],
          size: sz[t],
          sl: e.pointerType === "mouse" ? STREAMLINE.mouse : STREAMLINE.pen,
          points: [localPoint(anchor, e.clientX, e.clientY)],
        },
      };
      markDirty([anchor]);
    };

    const finishStroke = (keep) => {
      const live = liveRef.current;
      liveRef.current = null;
      if (!live) return;
      if (live.stroke) {
        if (keep) commit([...presentRef.current, live.stroke]);
        markDirty([live.anchor]);
      } else if (live.before !== presentRef.current) {
        if (keep) commit(presentRef.current, live.before);
        else {
          presentRef.current = live.before;
          setHist((h) => ({ ...h, present: live.before }));
        }
      }
    };

    const onDown = (e) => {
      if (isUi(e.target)) return;
      // 굵기·색·더 보기 창이 열려 있으면 바깥을 누른 건 창 닫기만 (점이 찍히지 않게)
      const closingPopover = !!settingsRef.current.popover && !liveRef.current && touches.size === 0;
      if (closingPopover) setPopover(null);
      if (e.pointerType === "touch") {
        if (settingsRef.current.penMode || isFormControl(e.target)) return; // 펜 모드: 손가락은 평소대로
        if (closingPopover) return;
        touches.set(e.pointerId, e.clientY);
        if (touches.size >= 2) {
          // 두 번째 손가락: 막 시작한 획은 취소하고 두 손가락 화면 이동으로
          const live = liveRef.current;
          if (live) finishStroke(Date.now() - live.start > CANCEL_STROKE_MS);
          twoFingerY = avgY();
          return;
        }
        if (!liveRef.current) startStroke(e);
        return;
      }
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.pointerType === "pen") {
        penDown = true;
        if (!settingsRef.current.penMode) setPen(true); // 애플펜슬을 쓰면 펜 모드로
      }
      e.preventDefault();
      if (closingPopover) return;
      if (liveRef.current) finishStroke(true);
      startStroke(e);
    };

    const onMove = (e) => {
      if (e.pointerType === "touch" && touches.has(e.pointerId)) {
        touches.set(e.pointerId, e.clientY);
        if (twoFingerY !== null) {
          const y = avgY();
          window.scrollBy(0, twoFingerY - y);
          twoFingerY = y;
          return;
        }
      }
      const live = liveRef.current;
      if (!live || live.id !== e.pointerId) return;
      if (live.stroke) {
        const p = localPoint(live.anchor, e.clientX, e.clientY);
        const pts = live.stroke.points;
        const last = pts[pts.length - 1];
        if (p[0] !== last[0] || p[1] !== last[1]) pts.push(p);
        markDirty([live.anchor]);
      } else {
        const evs = e.getCoalescedEvents?.() || [];
        for (const ev of evs.length ? evs : [e]) eraseAt(ev.clientX, ev.clientY);
      }
    };

    const onUp = (e) => {
      if (e.pointerType === "touch") {
        touches.delete(e.pointerId);
        if (!touches.size) twoFingerY = null;
        else if (twoFingerY !== null) twoFingerY = avgY();
      }
      if (e.pointerType === "pen") penDown = false;
      const live = liveRef.current;
      if (live && live.id === e.pointerId) finishStroke(true);
    };

    // 애플펜슬이 화면을 내리지 않게, 펜으로 쓰는 동안 닿은 손바닥도 화면을 내리지 않게.
    // 펜 모드를 끄면 손가락 필기·두 손가락 이동을 직접 하므로 브라우저 기본 동작을 막음 (답 칸 등 제외)
    const onTouch = (e) => {
      if (isUi(e.target)) return;
      const stylus = [...e.changedTouches].some((t) => t.touchType === "stylus");
      const fingerDraw = !settingsRef.current.penMode && !isFormControl(e.target);
      if ((stylus || penDown || fingerDraw) && e.cancelable) e.preventDefault();
    };

    document.addEventListener("pointerdown", onDown, { passive: false, capture: true });
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.addEventListener("touchstart", onTouch, { passive: false });
    document.addEventListener("touchmove", onTouch, { passive: false });
    document.documentElement.classList.add("ln-drawing");
    return () => {
      document.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("touchstart", onTouch);
      document.removeEventListener("touchmove", onTouch);
      document.documentElement.classList.remove("ln-drawing");
      liveRef.current = null;
    };
  }, [open, commit, markDirty, setPen]);

  function undo() {
    setHist((h) =>
      h.past.length
        ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] }
        : h
    );
  }
  function redo() {
    setHist((h) =>
      h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h
    );
  }
  function clearAll() {
    setPopover(null);
    if (!hist.present.length) return;
    if (!window.confirm("이 수업의 필기를 모두 지울까요? (되돌리기로 되살릴 수 있어요)")) return;
    commit([]);
  }

  function pickTool(key) {
    if (key === tool && key !== "eraser") setPopover((p) => (p === "size" ? null : "size"));
    else {
      setTool(key);
      setPopover(null);
    }
  }

  const colorTool = tool === "hl" ? "hl" : "pen";
  const curColor = colors[colorTool];
  const setColor = (c) => setColors((prev) => ({ ...prev, [colorTool]: c }));

  return (
    <div ref={uiRef}>
      {barState !== "closed" && (
        <div className={`ln-bar${barState === "closing" ? " closing" : ""}`} role="toolbar" aria-label="필기 도구">
          <div className="ln-group">
            <button type="button" className="ln-round" aria-label="되돌리기" disabled={!hist.past.length} onClick={undo}>
              <UndoIcon />
            </button>
            <button type="button" className="ln-round" aria-label="다시하기" disabled={!hist.future.length} onClick={redo}>
              <RedoIcon />
            </button>
          </div>

          <div className="ln-tools">
            {TOOLS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`ln-tool${tool === t.key ? " active" : ""}`}
                aria-label={t.label}
                aria-pressed={tool === t.key}
                onClick={() => pickTool(t.key)}
              >
                <ToolArt kind={t.key} color={t.key === "eraser" ? null : colors[t.key]} />
              </button>
            ))}
          </div>

          <div className="ln-colors">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`ln-color${curColor.toLowerCase() === c ? " active" : ""}`}
                style={{ background: c }}
                aria-label={`색 ${c}`}
                disabled={tool === "eraser"}
                onClick={() => setColor(c)}
              />
            ))}
            <button
              type="button"
              className={`ln-color ln-rainbow${!COLORS.includes(curColor.toLowerCase()) ? " active" : ""}`}
              aria-label="다른 색 고르기"
              disabled={tool === "eraser"}
              onClick={() => setPopover((p) => (p === "color" ? null : "color"))}
            />
          </div>

          <button
            type="button"
            className="ln-round"
            aria-label="더 보기"
            onClick={() => setPopover((p) => (p === "more" ? null : "more"))}
          >
            <span style={{ fontSize: 18, lineHeight: 1, letterSpacing: 1 }}>···</span>
          </button>
        </div>
      )}

      {open && popover && (
        <div className="ln-pop-dock">
          {popover === "size" && (
            <div className="ln-pop">
              <div className="ln-pop-label">
                {tool === "hl" ? "형광펜" : "펜"} 굵기 <b>{sizes[tool]}</b>
              </div>
              <input
                type="range"
                className="ln-range"
                min={SIZE_RANGE[tool][0]}
                max={SIZE_RANGE[tool][1]}
                value={sizes[tool]}
                aria-label="굵기"
                onChange={(e) => setSizes((prev) => ({ ...prev, [tool]: Number(e.target.value) }))}
              />
            </div>
          )}
          {popover === "color" && (
            <div className="ln-pop ln-pop-color wbx-vars">
              <WhiteboardColorPicker color={curColor} onChange={setColor} shadeIndex={tool === "hl" ? 2 : 4} />
            </div>
          )}
          {popover === "more" && (
            <div className="ln-pop ln-pop-more">
              <div className="ln-menu-row">
                <div>
                  <div className="ln-menu-title">펜 모드</div>
                  <div className="ln-menu-desc">
                    {penMode ? "펜으로만 쓰고, 손가락으로 화면 이동" : "손가락으로 쓰고, 두 손가락으로 화면 이동"}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={penMode}
                  aria-label="펜 모드"
                  className={`switch${penMode ? " on" : ""}`}
                  onClick={() => setPen(!penMode)}
                >
                  <span className="switch-knob" />
                </button>
              </div>
              <div className="ln-menu-sep" />
              <button type="button" className="ln-menu-item" disabled={!hist.present.length} onClick={clearAll}>
                필기 모두 지우기
              </button>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        className={`ln-fab${open ? " active" : ""}`}
        aria-label={open ? "필기 끝내기" : "필기하기"}
        aria-pressed={open}
        onClick={toggleBar}
      >
        <PenIcon />
      </button>
    </div>
  );
}
