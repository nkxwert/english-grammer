// 채점 중 화면: 채점이 끝난 문제 수만큼 차는 게이지 + 지금 채점 중인 문제
// current: 지금 채점 중인 문제들 [{ order, label }] (화면 순서대로, 동시에 여러 개일 수 있음)
export default function GradingGauge({ done, total, current = [] }) {
  const pct = total ? Math.min(100, (done / total) * 100) : 0;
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
        {/* 아직 하나도 안 끝났을 때도 움직이는 게 보이도록 조금은 채워 둡니다 */}
        <div className="gauge-fill" style={{ width: `${Math.max(pct, 4)}%` }} />
      </div>
      <p className="gauge-text" aria-live="polite">
        {text}
      </p>
    </div>
  );
}
