// 수업이 어느 시험 대비인지 (학생 홈·관리자 수업 목록의 탭)
// exam 값이 없는 예전 수업은 중간고사로 봅니다. 새 수업은 기본이 기말고사.
export const EXAM_TERMS = [
  { key: "final", label: "기말고사" },
  { key: "midterm", label: "중간고사" },
];

export const DEFAULT_NEW_EXAM = "final";

export function examOf(lesson) {
  return lesson?.exam === "final" ? "final" : "midterm";
}

export function examLabel(key) {
  return EXAM_TERMS.find((t) => t.key === key)?.label || "중간고사";
}

// 처음 보여 줄 시험 탭: 기말고사 수업이 하나라도 있으면 기말고사, 없으면 중간고사
export function defaultExamTab(lessons) {
  return lessons.some((l) => examOf(l) === "final") ? "final" : "midterm";
}
