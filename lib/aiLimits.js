// AI 답변 길이 제한 기본값 (관리자 > AI 설정에서 바꿈, 최소 100자, 위쪽 한도 없음)
export const DEFAULT_MAX_GRADE_CHARS = 1500;
export const DEFAULT_MAX_GENERATE_CHARS = 15000;
export const MIN_MAX_CHARS = 100;
// 이보다 크게 정하면 관리자 화면에 시간 초과·요금 안내를 보여 줌 (막지는 않음)
export const RECOMMENDED_MAX = { grade: 5000, generate: 20000 };
