import { createContext } from "react";

// 수업·지문이 어느 시험 대비인지 (학생 홈·지문 분석하기·관리자 목록의 탭)
// exam 값이 없는 예전 수업·지문은 중간고사로 봅니다. 새로 만드는 것은 기본이 기말고사.
export const EXAM_TERMS = [
  { key: "final", label: "기말고사" },
  { key: "midterm", label: "중간고사" },
];

export const DEFAULT_NEW_EXAM = "final";

export function examOf(item) {
  return item?.exam === "final" ? "final" : "midterm";
}

export function examLabel(key) {
  return EXAM_TERMS.find((t) => t.key === key)?.label || "중간고사";
}

// 처음 보여 줄 시험 탭: 기말고사 수업이 하나라도 있으면 기말고사, 없으면 중간고사
export function defaultExamTab(items) {
  return items.some((l) => examOf(l) === "final") ? "final" : "midterm";
}

// 수업 만들기·수정 폼 안의 "즐겨찾기에 저장" 버튼이 그 수업의 시험으로 지문을 저장하도록
export const ExamContext = createContext(DEFAULT_NEW_EXAM);
