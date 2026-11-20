"use client";

import { useEffect, useRef, useState } from "react";
import { displayName, isMine, levelLabel, playerKey } from "@/lib/gameScoring";

const ROW_H = 52;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function rowKey(r) {
  return r.playerId ? playerKey(r) : `n:${r.name}|${r.numberMasked}|${r.id}`;
}

// 숫자가 from → to로 올라가는 효과
export function useCountUp(to, { from = 0, duration = 1200, start = true } = {}) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (!start) return;
    if (reducedMotion()) {
      setV(to);
      return;
    }
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(Math.round(from + (to - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, from, duration, start]);
  return v;
}

// 색종이 (몇 초 뒤 사라짐)
export function Confetti({ count = 70 }) {
  const [pieces] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.6,
      dur: 2.2 + Math.random() * 1.6,
      color: ["#c0392b", "#2c6fb7", "#c98a12", "#2f8a4f", "#8e44ad", "#e67e22"][i % 6],
      size: 6 + Math.random() * 6,
      rot: Math.random() * 360,
      drift: (Math.random() - 0.5) * 160,
    }))
  );
  const [show, setShow] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 4500);
    return () => clearTimeout(t);
  }, []);
  if (!show || reducedMotion()) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.45,
            background: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.dur}s`,
            "--rot": `${p.rot}deg`,
            "--drift": `${p.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

// 시상대: 3등 → 2등 → 1등 순서로 솟아오름
export function Podium({ ranked, playerId }) {
  const top = ranked.slice(0, 3);
  if (!top.length) return null;
  const order = [1, 0, 2]; // 왼쪽 2등, 가운데 1등, 오른쪽 3등
  return (
    <div className="podium">
      {order.map((i) => {
        const r = top[i];
        if (!r) return <div key={i} className="podium-col empty" />;
        return (
          <div key={i} className={`podium-col p${i + 1}${isMine(r, playerId) ? " me" : ""}`} style={{ "--delay": `${[0.5, 0.25, 0][i] + 0.2}s` }}>
            <div className="podium-name">
              <span className="podium-medal">{["🥇", "🥈", "🥉"][i]}</span>
              <span className="podium-nick">{displayName(r)}</span>
              <span className="podium-score">{r.score.toLocaleString()}</span>
            </div>
            <div className="podium-bar">
              <span>{i + 1}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// 리더보드: 게임 전 순위에서 시작해, 잠시 뒤 내 줄이 새 순위까지 올라감
// before: 이번 판 전 랭킹, after: 이번 판 반영 랭킹
export default function LiveLeaderboard({ before, after, playerId, showLevel, limit = 10, onSettled }) {
  const myAfter = after.findIndex((r) => isMine(r, playerId));
  const myBefore = before.findIndex((r) => isMine(r, playerId));
  const shown = after.slice(0, limit);
  const meOutside = myAfter >= limit;
  if (meOutside) shown.push(after[myAfter]);

  // 처음 자리: 게임 전 순서. 내가 처음이면 맨 아래에서 시작
  const beforeIdx = new Map(before.map((r, i) => [rowKey(r), i]));
  const startOrder = shown
    .map((r, i) => {
      const k = rowKey(r);
      const p = isMine(r, playerId) ? (myBefore >= 0 ? myBefore : Infinity) : beforeIdx.has(k) ? beforeIdx.get(k) : i;
      return { k, p };
    })
    .sort((a, b) => a.p - b.p)
    .map((x) => x.k);
  const startSlot = new Map(startOrder.map((k, i) => [k, i]));

  const [moved, setMoved] = useState(false);
  const myBest = myAfter >= 0 ? after[myAfter].score : 0;
  const myOld = myBefore >= 0 ? before[myBefore].score : 0;
  const myScore = useCountUp(myBest, { from: myOld, duration: 1400, start: moved });
  const settledRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setMoved(true), reducedMotion() ? 0 : 900);
    const t2 = setTimeout(() => {
      if (!settledRef.current) {
        settledRef.current = true;
        onSettled?.();
      }
    }, reducedMotion() ? 0 : 2400);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, []);

  if (!shown.length) return <p className="home-empty">아직 기록이 없어요.</p>;

  const rows = shown.length;
  return (
    <div className="live-board" style={{ height: rows * ROW_H }}>
      {/* 순위 번호는 제자리에, 줄만 움직임 */}
      {shown.map((r, i) => (
        <div key={`n${i}`} className="live-rank" style={{ top: i * ROW_H, height: ROW_H }}>
          {meOutside && i === rows - 1 ? myAfter + 1 : i + 1}
        </div>
      ))}
      {shown.map((r, i) => {
        const k = rowKey(r);
        const mine = isMine(r, playerId);
        const slot = moved ? i : startSlot.get(k);
        const entering = mine && myBefore < 0 && !moved;
        return (
          <div
            key={k}
            className={`live-row${mine ? " me" : ""}${mine && moved && myAfter < myBefore ? " climbed" : ""}${entering ? " entering" : ""}`}
            style={{ transform: `translateY(${slot * ROW_H}px)`, height: ROW_H - 6, zIndex: mine ? 2 : 1 }}
          >
            <span className="game-rank-name">
              {displayName(r)}
              {mine && <span className="muted"> (나)</span>}
            </span>
            {showLevel && r.level && <span className={`battle-level-tag lv-${r.level}`}>{levelLabel(r.level)}</span>}
            <span className="game-rank-meta">
              {r.correct}/{r.total}
            </span>
            <span className="game-rank-score">{(mine ? (moved ? myScore : myOld) : r.score).toLocaleString()}</span>
          </div>
        );
      })}
    </div>
  );
}
