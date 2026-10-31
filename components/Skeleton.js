// 스켈레톤: 불러올 내용과 같은 모양의 회색 상자가 은은하게 반짝이다가, 다 불러오면 진짜 내용으로 바뀝니다.
export function SkeletonBar({ width = "100%", height = 14, style }) {
  return <span className="sk" style={{ width, height, ...style }} />;
}

// 학생 "지문 분석하기" 목록 한 줄 (제목 + 미리보기 2줄 + 오른쪽 버튼)
export function PassagePickSkeleton({ count = 5 }) {
  const titles = ["46%", "62%", "38%", "55%", "50%"];
  return (
    <div className="card" role="status" aria-label="지문 목록을 불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="passage-pick-item sk-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <SkeletonBar width={titles[i % titles.length]} height={16} />
            <SkeletonBar width="92%" height={12} style={{ marginTop: 10 }} />
            <SkeletonBar width="68%" height={12} style={{ marginTop: 6 }} />
          </div>
          <SkeletonBar width={84} height={38} style={{ borderRadius: 4, flexShrink: 0 }} />
        </div>
      ))}
    </div>
  );
}

// 관리자 "지문 즐겨찾기" 카드 (제목 + 내용 2줄 + 수정/삭제 버튼)
export function PassageCardSkeleton({ count = 3 }) {
  return (
    <div role="status" aria-label="지문 즐겨찾기를 불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card">
          <SkeletonBar width={["40%", "56%", "34%"][i % 3]} height={16} />
          <SkeletonBar width="96%" height={12} style={{ marginTop: 12 }} />
          <SkeletonBar width="72%" height={12} style={{ marginTop: 6 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <SkeletonBar width={64} height={38} style={{ borderRadius: 4 }} />
            <SkeletonBar width={64} height={38} style={{ borderRadius: 4 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// 수업 폼의 "즐겨찾기에서 가져오기" 목록 (제목 한 줄씩)
export function PassagePickerSkeleton({ count = 4 }) {
  return (
    <div role="status" aria-label="지문 즐겨찾기를 불러오는 중" style={{ padding: "4px 0" }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} style={{ padding: "10px 12px" }}>
          <SkeletonBar width={["70%", "52%", "64%", "45%"][i % 4]} height={14} />
        </div>
      ))}
    </div>
  );
}

// AI로 문제를 만드는 동안: 만들어질 문제 카드 모양이 반짝이며 "만드는 중"임을 보여 줌
export function GenerateSkeleton({ label = "AI가 문제를 만드는 중이에요", count = 2 }) {
  return (
    <div className="gen-sk" role="status" aria-live="polite" aria-label={label}>
      <div className="gen-sk-label">
        <span className="gen-sk-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {label}… 보통 10~40초 걸려요.
      </div>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card gen-sk-card">
          <SkeletonBar width={["30%", "24%", "36%"][i % 3]} height={14} />
          <SkeletonBar width="96%" height={12} style={{ marginTop: 14 }} />
          <SkeletonBar width="88%" height={12} style={{ marginTop: 8 }} />
          <SkeletonBar width="64%" height={12} style={{ marginTop: 8 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <SkeletonBar width="45%" height={34} style={{ borderRadius: 4 }} />
            <SkeletonBar width="45%" height={34} style={{ borderRadius: 4 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
