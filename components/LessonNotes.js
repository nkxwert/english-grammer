"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LaserPointer } from "@/lib/laserPointer";
import WhiteboardColorPicker from "@/components/WhiteboardColorPicker";
import { PenIcon, UndoIcon, RedoIcon } from "@/components/whiteboardIcons";

// 논술형 수업 풀이 화면 위에 하는 필기.
//
// - 오른쪽 아래 펜 버튼을 누르면 아래 가운데에 필기 막대가 나오고, 그동안 펜(애플펜슬)·마우스로 그립니다.
//   손가락은 평소처럼 화면을 내리거나 답 칸을 누를 수 있습니다.
// - 필기는 화면 전체에 겹친 투명 캔버스에 그리지만, 좌표는 "그린 곳의 문제 카드"(data-note-anchor) 기준으로
//   저장합니다. 채점 후 카드 아래에 해설이 붙어 카드가 길어져도 지문·문제 위 필기는 제자리에 남습니다.
//   카드 밖에서 그린 필기는 페이지(data-note-root) 기준입니다.
// - 필기는 이 기기에만(localStorage) 수업별로 저장됩니다.

const MAX_HISTORY = 100;
const ERASER_RADIUS = 10;
const STREAMLINE = { pen: 0.2, mouse: 0.5 };
const COLORS = ["#1e1e1e", "#1971c2", "#2f9e44", "#fab005", "#e03131"];
const SIZE_RANGE = { pen: [1, 12], hl: [8, 40] };
const DEFAULT_SIZE = { pen: 3, hl: 18 };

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
  const [open, setOpen] = useState(false); // 필기 막대 열림 = 필기 모드
  const [hist, setHist] = useState({ past: [], present: [], future: [] });
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState("pen");
  const [colors, setColors] = useState({ pen: COLORS[0], hl: COLORS[3] });
  const [sizes, setSizes] = useState(DEFAULT_SIZE);
  const [popover, setPopover] = useState(null); // "size" | "color" | "more"

  const canvasRef = useRef(null);
  const liveRef = useRef(null); // 지금 그리는 획 { stroke, anchorEl } 또는 지우개 { before }
  const presentRef = useRef(hist.present);
  presentRef.current = hist.present;
  const openRef = useRef(open);
  openRef.current = open;
  const settingsRef = useRef({ tool, colors, sizes });
  settingsRef.current = { tool, colors, sizes };
  const rafRef = useRef(0);
  const uiRef = useRef(null);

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

  // ---- 그리기: 획마다 붙어 있는 카드(또는 페이지) 위치를 매번 재서 그 자리에 그림 ----
  const anchorRect = useCallback((id, cache) => {
    if (cache.has(id)) return cache.get(id);
    const el =
      id === "page"
        ? document.querySelector("[data-note-root]")
        : document.querySelector(`[data-note-anchor="${CSS.escape(id)}"]`);
    const r = el ? el.getBoundingClientRect() : null;
    cache.set(id, r);
    return r;
  }, []);

  const paint = useCallback(() => {
    rafRef.current = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cache = new Map();
    const live = liveRef.current;
    const list = live?.stroke ? [...presentRef.current, live.stroke] : presentRef.current;
    for (const s of list) {
      const r = anchorRect(s.anchor, cache);
      if (!r) continue;
      if (r.bottom + 200 < 0 || r.top - 200 > h) continue; // 화면 밖 카드는 건너뜀
      ctx.setTransform(dpr, 0, 0, dpr, dpr * r.left, dpr * r.top);
      ctx.globalAlpha = s.tool === "hl" ? 0.4 : 1;
      ctx.fillStyle = s.color;
      ctx.fill(s === live?.stroke ? outlinePath(s) : strokePath(s));
    }
    ctx.globalAlpha = 1;
  }, [anchorRect]);

  const requestPaint = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(paint);
  }, [paint]);

  useEffect(() => {
    requestPaint();
  }, [hist.present, requestPaint]);

  // 화면을 내리거나 크기·배치가 바뀌면 다시 그리기 (채점 해설이 붙어 카드가 길어지는 경우 등)
  useEffect(() => {
    const onChange = () => requestPaint();
    window.addEventListener("scroll", onChange, { passive: true });
    window.addEventListener("resize", onChange);
    const root = document.querySelector("[data-note-root]");
    const ro = new ResizeObserver(onChange);
    if (root) ro.observe(root);
    const mo = new MutationObserver(onChange);
    if (root) mo.observe(root, { childList: true, subtree: true });
    return () => {
      window.removeEventListener("scroll", onChange);
      window.removeEventListener("resize", onChange);
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(rafRef.current);
    };
  }, [requestPaint]);

  // ---- 펜·마우스 입력 (필기 막대가 열려 있을 때만). 손가락은 건드리지 않음 ----
  useEffect(() => {
    if (!open) return;
    let penDown = false;

    const isUi = (t) => uiRef.current && uiRef.current.contains(t);

    const eraseAt = (cx, cy) => {
      const cache = new Map();
      const cur = presentRef.current;
      const next = cur.filter((s) => {
        const r = anchorRect(s.anchor, cache);
        if (!r) return true;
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

    const onDown = (e) => {
      if (e.pointerType === "touch" || isUi(e.target)) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      setPopover(null);
      penDown = e.pointerType === "pen";
      const { tool: t, colors: c, sizes: sz } = settingsRef.current;
      if (t === "eraser") {
        liveRef.current = { id: e.pointerId, before: presentRef.current };
        eraseAt(e.clientX, e.clientY);
        return;
      }
      const anchorEl = e.target.closest?.("[data-note-anchor]");
      const anchor = anchorEl ? anchorEl.getAttribute("data-note-anchor") : "page";
      const el = anchorEl || document.querySelector("[data-note-root]");
      if (!el) return;
      const r = el.getBoundingClientRect();
      liveRef.current = {
        id: e.pointerId,
        anchorEl: el,
        stroke: {
          anchor,
          tool: t,
          color: c[t],
          size: sz[t],
          sl: e.pointerType === "mouse" ? STREAMLINE.mouse : STREAMLINE.pen,
          points: [[Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10]],
        },
      };
      requestPaint();
    };

    const onMove = (e) => {
      const live = liveRef.current;
      if (!live || live.id !== e.pointerId) return;
      e.preventDefault();
      if (live.stroke) {
        const r = live.anchorEl.getBoundingClientRect();
        const p = [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10];
        const pts = live.stroke.points;
        const last = pts[pts.length - 1];
        if (p[0] !== last[0] || p[1] !== last[1]) pts.push(p);
        requestPaint();
      } else {
        const evs = e.getCoalescedEvents?.() || [];
        for (const ev of evs.length ? evs : [e]) eraseAt(ev.clientX, ev.clientY);
      }
    };

    const onUp = (e) => {
      const live = liveRef.current;
      if (!live || live.id !== e.pointerId) return;
      liveRef.current = null;
      penDown = false;
      if (live.stroke) commit([...presentRef.current, live.stroke]);
      else if (live.before !== presentRef.current) commit(presentRef.current, live.before);
      requestPaint();
    };

    // 애플펜슬이 화면을 내리지 않게, 펜으로 쓰는 동안 닿은 손바닥도 화면을 내리지 않게
    const onTouch = (e) => {
      if (isUi(e.target)) return;
      const stylus = [...e.changedTouches].some((t) => t.touchType === "stylus");
      if ((stylus || penDown) && e.cancelable) e.preventDefault();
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
  }, [open, anchorRect, commit, requestPaint]);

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
    <>
      <canvas ref={canvasRef} className="ln-canvas" aria-hidden="true" />
      <div ref={uiRef}>
        {open && (
          <div className="ln-bar" role="toolbar" aria-label="필기 도구">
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
          onClick={() => {
            setOpen((o) => !o);
            setPopover(null);
          }}
        >
          <PenIcon />
        </button>
      </div>
    </>
  );
}
