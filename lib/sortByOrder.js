// 관리자가 드래그로 정한 순서(order)를 기준으로 정렬합니다.
// - order가 있는 항목이 먼저, 작은 순서대로. 새로 만든 수업/지문은 order를
//   -(만든 시각)으로 저장하기 때문에 자동으로 맨 위에 옵니다.
// - order가 없는(예전에 만들어 한 번도 순서를 안 바꾼) 항목은 그 뒤에 fallback 기준으로.
export function compareByOrder(a, b, fallback) {
  const ah = typeof a.order === "number";
  const bh = typeof b.order === "number";
  if (ah && bh && a.order !== b.order) return a.order - b.order;
  if (ah !== bh) return ah ? -1 : 1;
  return fallback ? fallback(a, b) : 0;
}

export function byNewest(a, b) {
  const at = a.createdAt?.toMillis?.() ?? 0;
  const bt = b.createdAt?.toMillis?.() ?? 0;
  return bt - at;
}

export function sortLessons(a, b) {
  return compareByOrder(a, b, byNewest);
}

export function sortPassages(a, b) {
  return compareByOrder(a, b, (x, y) => String(x.title || "").localeCompare(String(y.title || ""), "ko"));
}

// 새 항목을 맨 위에 두기 위한 order 값
export function topOrder() {
  return -Date.now();
}
