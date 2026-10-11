"use client";

import { useEffect, useRef, useState } from "react";

// 채점 중 화면: 긴 게이지 하나 + 지금 채점 중인 문제
// 게이지 길이를 문제 수만큼 나눠 문제마다 한 몫씩 맡깁니다.
// - 채점이 끝난 문제(정상·오류 모두): 자기 몫을 다 채움
// - 채점 중인 문제: 걸린 시간에 따라 자기 몫의 90%까지 조금씩 채움 (끝나면 바로 100%)
// statuses: 문제마다(화면 순서) "wait" | "run" | "ok" | "err"
// current: 지금 채점 중인 문제들 [{ order, label }]
const RUN_MAX = 0.9; // 채점 중인 문제가 채울 수 있는 최대 몫
const RUN_TAU = 3000; // 채점 중 몫이 차오르는 빠르기 (ms, 문제 하나 채점에 보통 3~8초)

export default function GradingGauge({ statuses = [], current = [] }) {
  const startsRef = useRef(new Map()); // 문제 번호 → 채점을 시작한 시각
  const [now, setNow] = useState(() => performance.now());

  // 채점 중인 문제가 있으면 0.1초마다 다시 계산해 게이지가 계속 움직이게
  const running = statuses.some((s) => s === "run");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(t);
  }, [running]);

  const total = statuses.length;
  let filled = 0;
  statuses.forEach((st, i) => {
    if (st === "ok" || st === "err") {
      filled += 1;
    } else if (st === "run") {
      if (!startsRef.current.has(i)) startsRef.current.set(i, now);
      const t = Math.max(0, now - startsRef.current.get(i));
      filled += RUN_MAX * (1 - Math.exp(-t / RUN_TAU));
    }
  });
  const done = statuses.filter((s) => s === "ok" || s === "err").length;
  const pct = total ? Math.min(100, (filled / total) * 100) : 0;
  const text = current.length
    ? `${current[0].label}${current.length > 1 ? ` 외 ${current.length - 1}개` : ""} 채점 중`
    : "채점 결과 정리 중";

  return (
    <div className="grading-overlay">
      <div
        className="gauge"
        role="progressbar"
        aria-label="채점 진행"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        {/* 아직 거의 안 찼을 때도 움직이는 게 보이도록 조금은 채워 둡니다 */}
        <div className="gauge-fill" style={{ width: `${Math.max(pct, 4)}%` }} />
      </div>
      <p className="gauge-text" aria-live="polite">
        {text}
      </p>
    </div>
  );
}
