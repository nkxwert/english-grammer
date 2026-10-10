// 점 3개짜리 로딩 표시 (점만, 다른 요소 없음).
// full: 화면 전체 가운데에 (페이지를 처음 불러올 때), 아니면 그 자리에 작게 (목록 안 등)
// whiteboard: 지문 화이트보드 색(배경·점)에 맞춤 / leaving: 다 불러온 뒤 서서히 사라짐
export default function LoadingDots({ full = false, label = "불러오는 중", whiteboard = false, infinite = false, leaving = false }) {
  const cls = full
    ? `loading-full${whiteboard ? (infinite ? " loading-wb loading-wb-infinite" : " loading-wb") : ""}${leaving ? " leaving" : ""}`
    : "loading-inline";
  return (
    <div className={cls} aria-hidden={leaving || undefined}>
      <div className={`dots${whiteboard ? " dots-wb" : ""}`} role={leaving ? undefined : "status"} aria-label={label}>
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
