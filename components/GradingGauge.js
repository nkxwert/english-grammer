// 채점 중 화면: 채점이 끝난 문제 수만큼 차는 게이지 + 경과 시간(초)만 보여 줍니다.
export default function GradingGauge({ done, total, elapsedMs }) {
  const pct = total ? Math.min(100, (done / total) * 100) : 0;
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
      <p className="gauge-time">{(elapsedMs / 1000).toFixed(1)}초</p>
    </div>
  );
}
