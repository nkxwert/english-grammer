// AI가 JSON 앞뒤에 설명 문장이나 ```json 코드블록을 붙여서 보내는 경우가 있어서,
// 응답 문자열에서 가장 바깥쪽 { ... } 부분만 잘라 파싱합니다. 실패하면 null.
export function parseAiJson(rawText) {
  const cleaned = String(rawText || "").replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // 아래에서 한 번 더 시도
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

// "false" 같은 문자열이 와도 true로 잘못 바뀌지 않도록 엄격하게 판정합니다.
export function toBool(v) {
  return v === true || v === "true";
}

export function toScore(v) {
  return Math.max(0, Math.min(10, Math.round(Number(v) || 0)));
}

// 채점 응답을 화면/제출 기록에 쓰는 공통 형태로 정리합니다.
export function normalizeFeedback(feedback) {
  return {
    score: toScore(feedback.score),
    isCorrect: toBool(feedback.isCorrect),
    explanation: typeof feedback.explanation === "string" ? feedback.explanation : "",
    suggestion: typeof feedback.suggestion === "string" ? feedback.suggestion : "",
  };
}

// 학생 답에 영어 글자가 하나도 없으면(한글·기호·자모만) AI에 보내지 않고 바로 오답 처리
// (예: "ㅇ", ".", "모르겠어요" → AI가 JSON 대신 "학생 답이 없습니다" 같은 문장으로 답해 채점 오류가 나던 문제)
export function hasEnglish(s) {
  return /[A-Za-z]/.test(String(s || ""));
}

export const NOT_ENGLISH_MSG = "영어로 답을 써 주세요. 한글이나 기호만 쓰면 채점할 수 없어요.";

// 프롬프트 안에서 학생 답의 시작과 끝을 분명히 표시 (AI가 학생 답을 못 찾거나 지시로 착각하지 않도록)
export function quoteAnswer(s) {
  return `<<<${s}>>>`;
}
