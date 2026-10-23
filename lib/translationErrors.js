// 전 지문 영작 채점에서 쓰는 틀린 유형 (AI가 이 이름 중 하나로 분류)
export const TRANSLATION_ERROR_TYPES = [
  "관사",
  "시제",
  "수 일치",
  "전치사",
  "어순",
  "철자",
  "단어 선택",
  "빠진 내용",
  "뜻이 다름",
  "문장 구조",
  "기타",
];

export function normalizeErrorType(t) {
  const s = String(t || "").replace(/\s+/g, "");
  return TRANSLATION_ERROR_TYPES.find((x) => x.replace(/\s+/g, "") === s) || "기타";
}
