// 채점 중 화면: 채점할 문제 수만큼 칸이 나뉜 게이지 + 지금 채점 중인 문제
// statuses: 문제마다(화면 순서) "wait" 대기 | "run" 채점 중 | "ok" 끝 | "err" 오류
// current: 지금 채점 중인 문제들 [{ order, label }]
export default function GradingGauge({ statuses = [], current = [] }) {
  const total = statuses.length;
  const done = statuses.filter((s) => s === "ok" || s === "err").length;
  // 문제가 많으면 칸 사이 간격을 좁혀 한 줄에 다 들어가게
  const gap = total <= 12 ? 4 : total < 30 ? 2 : 1;
  const text = current.length
    ? `${current[0].label}${current.length > 1 ? ` 외 ${current.length - 1}개` : ""} 채점 중`
    : "채점 결과 정리 중";
  return (
    <div className="grading-overlay">
      <div
        className="gauge"
        style={{ gap }}
        role="progressbar"
        aria-label="채점 진행"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        {statuses.map((st, i) => (
          <span key={i} className={`gauge-seg ${st}`} />
        ))}
      </div>
      <p className="gauge-text" aria-live="polite">
        {text}
      </p>
    </div>
  );
}
