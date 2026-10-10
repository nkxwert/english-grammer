// 점 3개짜리 로딩 표시 (점만, 다른 요소 없음).
// full: 화면 전체 가운데에 (페이지를 처음 불러올 때), 아니면 그 자리에 작게 (목록 안 등)
export default function LoadingDots({ full = false, label = "불러오는 중" }) {
  return (
    <div className={full ? "loading-full" : "loading-inline"}>
      <div className="dots" role="status" aria-label={label}>
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
