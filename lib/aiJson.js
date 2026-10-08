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
