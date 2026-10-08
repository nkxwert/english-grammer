"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { loadBoard, saveBoard } from "@/lib/whiteboardStorage";

// 지문(제목+본문)은 HTML 글자로 아래에 깔고, 그 위에 투명한 캔버스를 겹쳐 필기를 받습니다.
// 지문은 캔버스에 그려진 게 아니라서 지우개나 "전체 지우기"로 절대 지워지지 않습니다.
//
// 보드는 항상 같은 폭(BOARD_WIDTH)으로 글자를 배치하고 화면 폭에 맞춰 통째로 확대/축소합니다.
// 그래야 휴대폰을 돌리거나 창 크기가 바뀌어도 줄바꿈이 그대로라 필기 위치가 어긋나지 않습니다.
const BOARD_WIDTH = 720;
const EXTRA_SPACE = 600; // 지문 아래 자유 필기 공간
const MAX_CANVAS_PIXELS = 12_000_000; // 휴대폰 브라우저의 캔버스 크기 한도 대비
const MAX_HISTORY = 100;

const PEN_COLORS = ["#1c2b3a", "#d32f2f", "#1565c0", "#2e7d32", "#ef6c00", "#7b1fa2"];
const HL_COLORS = ["#ffeb3b", "#76ff03", "#ff80ab", "#40c4ff", "#ffab40"];
const SIZES = {
  pen: [2, 4, 7],
  hl: [14, 22, 32],
  eraser: [10, 22, 40],
};
const SIZE_LABELS = ["가늘게", "보통", "굵게"];
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];

const TOOLS = [
  { key: "move", label: "✋ 이동" },
  { key: "pen", label: "✏️ 펜" },
  { key: "hl", label: "🖍 형광펜" },
  { key: "eraser", label: "🧽 지우개" },
];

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
  ctx.globalAlpha = s.tool === "hl" ? 0.35 : 1;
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
  t = Math.max(0, Math.min(1, t));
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

function setupCanvas(canvas, w, h, ratio) {
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

export default function PassageWhiteboard({ storageKey, title, text }) {
  const [board, dispatch] = useReducer(boardReducer, { past: [], present: [], future: [] });
  const [loaded, setLoaded] = useState(false);
  const [textChanged, setTextChanged] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const [tool, setTool] = useState("pen");
  const [penColor, setPenColor] = useState(PEN_COLORS[1]);
  const [hlColor, setHlColor] = useState(HL_COLORS[0]);
  const [sizeIdx, setSizeIdx] = useState({ pen: 1, hl: 1, eraser: 1 });
  const [zoom, setZoom] = useState(1);

  const [fitScale, setFitScale] = useState(1);
  const [boardHeight, setBoardHeight] = useState(800);

  const viewportRef = useRef(null);
  const passageRef = useRef(null);
  const mainCanvasRef = useRef(null);
  const liveCanvasRef = useRef(null);
  const ratioRef = useRef(1);
  const presentRef = useRef(board.present);
  presentRef.current = board.present;
  const gestureRef = useRef(null); // 지금 그리는/지우는 중인 손가락·펜 정보
  const rafRef = useRef(0);

  const scale = fitScale * zoom;

  // ---- 저장된 필기 불러오기 ----
  useEffect(() => {
    const saved = loadBoard(storageKey);
    dispatch({ type: "load", strokes: saved?.strokes || [] });
    setTextChanged(!!saved && saved.strokes.length > 0 && saved.text !== text);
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

  // 저장 대기 중에 화면을 떠나도 마지막 필기가 남도록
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

  // ---- 화면 폭에 맞는 배율, 지문 길이에 맞는 보드 높이 ----
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const ps = passageRef.current;
    if (!vp || !ps) return;
    const update = () => {
      setFitScale(Math.min(vp.clientWidth / BOARD_WIDTH, 1.4) || 1);
      setBoardHeight(Math.ceil(ps.offsetHeight + EXTRA_SPACE));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(vp);
    ro.observe(ps);
    return () => ro.disconnect();
  }, []);

  // ---- 캔버스 크기 맞추고 저장된 필기 다시 그리기 ----
  useEffect(() => {
    const main = mainCanvasRef.current;
    const live = liveCanvasRef.current;
    if (!main || !live) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const want = dpr * scale;
    const cap = Math.sqrt(MAX_CANVAS_PIXELS / (BOARD_WIDTH * boardHeight));
    const ratio = Math.max(0.5, Math.min(want, cap));
    ratioRef.current = ratio;
    setupCanvas(main, BOARD_WIDTH, boardHeight, ratio);
    setupCanvas(live, BOARD_WIDTH, boardHeight, ratio);
  }, [scale, boardHeight]);

  useEffect(() => {
    const main = mainCanvasRef.current;
    if (!main) return;
    const ctx = main.getContext("2d");
    ctx.clearRect(0, 0, BOARD_WIDTH, boardHeight);
    for (const s of board.present) drawStroke(ctx, s);
  }, [board.present, scale, boardHeight]);

  // ---- 펜 입력 ----
  function toPoint(e) {
    const rect = liveCanvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * BOARD_WIDTH) / rect.width;
    const y = ((e.clientY - rect.top) * boardHeight) / rect.height;
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  }

  function drawLive() {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const live = liveCanvasRef.current;
      const g = gestureRef.current;
      if (!live) return;
      const ctx = live.getContext("2d");
      ctx.clearRect(0, 0, BOARD_WIDTH, boardHeight);
      if (g && g.stroke) drawStroke(ctx, g.stroke);
    });
  }

  function eraseAt(points) {
    const r = SIZES.eraser[sizeIdx.eraser] / 2;
    const cur = presentRef.current;
    const next = cur.filter((s) => !points.some(([x, y]) => strokeHit(s, x, y, r)));
    if (next.length !== cur.length) {
      presentRef.current = next;
      dispatch({ type: "set", strokes: next });
    }
  }

  function handlePointerDown(e) {
    if (tool === "move" || gestureRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = toPoint(e);
    if (tool === "eraser") {
      gestureRef.current = { id: e.pointerId, before: presentRef.current };
      eraseAt([p]);
    } else {
      gestureRef.current = {
        id: e.pointerId,
        stroke: {
          tool,
          color: tool === "hl" ? hlColor : penColor,
          size: SIZES[tool][sizeIdx[tool]],
          points: [p],
        },
      };
      drawLive();
    }
  }

  function handlePointerMove(e) {
    const g = gestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    e.preventDefault();
    const events = e.nativeEvent.getCoalescedEvents?.() || [];
    const pts = (events.length ? events : [e.nativeEvent]).map(toPoint);
    if (g.stroke) {
      const list = g.stroke.points;
      for (const p of pts) {
        const last = list[list.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.8) list.push(p);
      }
      drawLive();
    } else {
      eraseAt(pts);
    }
  }

  function handlePointerUp(e) {
    const g = gestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    gestureRef.current = null;
    if (g.stroke) {
      dispatch({ type: "add", stroke: g.stroke });
      drawLive(); // 임시 캔버스 비우기
    } else {
      dispatch({ type: "commit", before: g.before });
    }
  }

  function handleClear() {
    if (!board.present.length) return;
    if (!window.confirm("필기를 모두 지울까요? (지문은 그대로 남아요)")) return;
    dispatch({ type: "clear" });
  }

  const colors = tool === "hl" ? HL_COLORS : PEN_COLORS;
  const currentColor = tool === "hl" ? hlColor : penColor;
  const setColor = tool === "hl" ? setHlColor : setPenColor;
  const zoomIdx = ZOOMS.indexOf(zoom);

  return (
    <div className="wb">
      <div className="wb-toolbar">
        <div className="wb-row">
          {TOOLS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`wb-btn${tool === t.key ? " active" : ""}`}
              onClick={() => setTool(t.key)}
            >
              {t.label}
            </button>
          ))}
          <span className="wb-sep" />
          <button type="button" className="wb-btn" disabled={!board.past.length} onClick={() => dispatch({ type: "undo" })}>
            ↶ 되돌리기
          </button>
          <button type="button" className="wb-btn" disabled={!board.future.length} onClick={() => dispatch({ type: "redo" })}>
            ↷ 다시하기
          </button>
          <button type="button" className="wb-btn" disabled={!board.present.length} onClick={handleClear}>
            🗑 필기 전체 지우기
          </button>
        </div>

        {(tool === "pen" || tool === "hl" || tool === "eraser") && (
          <div className="wb-row">
            {tool !== "eraser" && (
              <>
                {colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`색 ${c}`}
                    className={`wb-swatch${currentColor === c ? " active" : ""}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
                <label className="wb-custom-color" title="다른 색 고르기">
                  <input type="color" value={currentColor} onChange={(e) => setColor(e.target.value)} />
                  <span>다른 색</span>
                </label>
                <span className="wb-sep" />
              </>
            )}
            {SIZE_LABELS.map((label, i) => (
              <button
                key={label}
                type="button"
                className={`wb-btn${sizeIdx[tool] === i ? " active" : ""}`}
                onClick={() => setSizeIdx((prev) => ({ ...prev, [tool]: i }))}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="wb-row">
          <span className="muted">확대</span>
          <button type="button" className="wb-btn" disabled={zoomIdx <= 0} onClick={() => setZoom(ZOOMS[zoomIdx - 1])}>
            －
          </button>
          <span style={{ minWidth: 48, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="wb-btn"
            disabled={zoomIdx >= ZOOMS.length - 1}
            onClick={() => setZoom(ZOOMS[zoomIdx + 1])}
          >
            ＋
          </button>
          {tool !== "move" && <span className="muted wb-hint">화면을 움직이려면 ✋ 이동을 누르세요</span>}
        </div>
      </div>

      {textChanged && (
        <p className="wb-notice">선생님이 지문을 수정해서 예전 필기 위치가 조금 어긋날 수 있어요.</p>
      )}
      {saveFailed && (
        <p className="wb-notice error-text">기기 저장 공간이 부족해 필기를 저장하지 못했어요.</p>
      )}

      <div className="wb-viewport" ref={viewportRef}>
        <div style={{ width: BOARD_WIDTH * scale, height: boardHeight * scale, position: "relative" }}>
          <div
            className="wb-board"
            style={{ width: BOARD_WIDTH, height: boardHeight, transform: `scale(${scale})` }}
          >
            <div ref={passageRef} className="wb-passage">
              <h2 className="wb-title">{title}</h2>
              <div className="wb-text">{text}</div>
            </div>
            <canvas ref={mainCanvasRef} className="wb-canvas" />
            <canvas
              ref={liveCanvasRef}
              className="wb-canvas"
              style={{
                touchAction: tool === "move" ? "auto" : "none",
                pointerEvents: tool === "move" ? "none" : "auto",
                cursor: tool === "move" ? "default" : "crosshair",
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
