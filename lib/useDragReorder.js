"use client";

import { useEffect, useRef, useState } from "react";

// "≡" 손잡이를 잡고 끌어서 목록 순서를 바꾸는 공용 훅입니다 (수업 목록, 지문 즐겨찾기).
// - 잡은 항목은 손가락/마우스를 그대로 따라 움직이고, 살짝 떠오른 것처럼(그림자,
//   테두리 강조) 보여서 지금 무엇을 옮기는지 한눈에 보입니다.
// - 다른 항목들은 자리를 비켜주며 부드럽게 미끄러집니다.
// - 화면 위/아래 끝으로 끌면 자동으로 스크롤됩니다.
// - 손을 떼는 순간 한 번만 onReorder(새 id 순서)를 부릅니다 (순서가 바뀐 경우에만).
export function useDragReorder(onReorder) {
  const [drag, setDrag] = useState(null); // { id, ids, from, to, dy, shift }
  const [settling, setSettling] = useState(false);
  const itemEls = useRef({});
  const cleanupRef = useRef(null);
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  useEffect(() => () => cleanupRef.current && cleanupRef.current(), []);

  function itemRef(id) {
    return (el) => {
      if (el) itemEls.current[id] = el;
      else delete itemEls.current[id];
    };
  }

  function start(e, id, ids) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();

    const rects = ids.map((i) => {
      const r = itemEls.current[i]?.getBoundingClientRect();
      return r ? { top: r.top + window.scrollY, height: r.height } : null;
    });
    const from = ids.indexOf(id);
    if (from === -1 || rects.some((r) => !r)) return;

    const gap =
      ids.length > 1 ? Math.max(0, rects[1].top - (rects[0].top + rects[0].height)) : 0;
    const shift = rects[from].height + gap;
    const startPageY = e.clientY + window.scrollY;
    let lastClientY = e.clientY;
    let state = { id, ids, from, to: from, dy: 0, shift };
    setDrag(state);

    try {
      navigator.vibrate && navigator.vibrate(10);
    } catch {}
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    function compute() {
      const dy = lastClientY + window.scrollY - startPageY;
      const center = rects[from].top + dy + rects[from].height / 2;
      // 잡은 항목의 중심보다 위에 있는(다른 항목의 중심이 더 위인) 항목 수 = 새 위치
      let to = 0;
      rects.forEach((r, i) => {
        if (i !== from && r.top + r.height / 2 < center) to += 1;
      });
      if (dy !== state.dy || to !== state.to) {
        state = { ...state, dy, to };
        setDrag(state);
      }
    }

    // 화면 가장자리 근처에서는 자동 스크롤
    let raf = null;
    function autoScroll() {
      const edge = 70;
      let speed = 0;
      if (lastClientY < edge) speed = -Math.ceil((edge - lastClientY) / 6);
      else if (lastClientY > window.innerHeight - edge)
        speed = Math.ceil((lastClientY - (window.innerHeight - edge)) / 6);
      if (speed !== 0) {
        window.scrollBy(0, speed);
        compute();
      }
      raf = requestAnimationFrame(autoScroll);
    }
    raf = requestAnimationFrame(autoScroll);

    function onMove(ev) {
      lastClientY = ev.clientY;
      compute();
    }

    function finish() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      cancelAnimationFrame(raf);
      document.body.style.userSelect = prevUserSelect;
      cleanupRef.current = null;

      const { from: f, to: t, ids: list } = state;
      // 순서 변경과 위치 초기화가 같은 화면 갱신에 반영되도록 하고, 그 순간에는
      // 애니메이션을 꺼서 항목이 튀어 보이지 않게 합니다.
      setSettling(true);
      setDrag(null);
      if (f !== t) {
        const next = [...list];
        const [moved] = next.splice(f, 1);
        next.splice(t, 0, moved);
        onReorderRef.current && onReorderRef.current(next);
      }
      requestAnimationFrame(() => requestAnimationFrame(() => setSettling(false)));
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    cleanupRef.current = finish;
  }

  function handleProps(id, ids) {
    return {
      onPointerDown: (e) => start(e, id, ids),
      style: {
        touchAction: "none",
        cursor: drag && drag.id === id ? "grabbing" : "grab",
      },
      "aria-label": "드래그해서 순서 변경",
    };
  }

  function itemStyle(id) {
    if (!drag) return settling ? { transition: "none" } : undefined;
    const idx = drag.ids.indexOf(id);
    if (idx === -1) return undefined;

    if (id === drag.id) {
      return {
        position: "relative",
        zIndex: 20,
        transform: `translateY(${drag.dy}px) scale(1.02)`,
        transition: "box-shadow 150ms ease",
        boxShadow: "0 10px 28px rgba(0,0,0,0.18)",
        background: "var(--paper-raised)",
        outline: "2px solid var(--accent)",
        outlineOffset: 2,
        borderRadius: 6,
        borderBottomColor: "transparent",
      };
    }

    let t = 0;
    if (drag.from < drag.to && idx > drag.from && idx <= drag.to) t = -drag.shift;
    if (drag.from > drag.to && idx >= drag.to && idx < drag.from) t = drag.shift;
    return {
      transform: `translateY(${t}px)`,
      transition: "transform 180ms ease",
      opacity: 0.85,
    };
  }

  return { itemRef, handleProps, itemStyle, draggingId: drag ? drag.id : null };
}
