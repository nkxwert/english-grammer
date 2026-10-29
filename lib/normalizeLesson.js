// Firestore 문서에 예상한 필드(parts, words, conditions, wordBank 등)가 없어도
// 화면 코드가 그냥 죽지 않도록, 불러온 직후 한 번에 안전한 기본값으로 채웁니다.
// (예전 버전에서 만들어진 수업이나, 스크립트로 직접 넣은 데이터가 최신 스키마와
// 완전히 안 맞을 때 특히 중요합니다.)

function normalizeParts(parts) {
  return (parts || []).map((p) =>
    p && p.type === "blank"
      ? { ...p, conditions: p.conditions || [], wordBank: p.wordBank || [] }
      : p
  );
}

function normalizeOrderWords(words) {
  return (words || []).map((w) =>
    typeof w === "string" ? { answer: w, boxWord: w } : w
  );
}

export function normalizeLesson(id, data) {
  return {
    id,
    ...data,
    grammarPoints: data.grammarPoints || [],
    underlineQuestions: (Array.isArray(data.underlineQuestions) ? data.underlineQuestions : [])
      .filter((q) => q && q.id && typeof q.text === "string")
      .map((q) => ({
        id: q.id,
        text: q.text,
        marks: (Array.isArray(q.marks) ? q.marks : []).map((m) => ({
          wrong: !!m?.wrong,
          wrongPart: String(m?.wrongPart || ""),
          fix: String(m?.fix || ""),
          fixSentence: String(m?.fixSentence || ""),
          note: String(m?.note || ""),
        })),
      })),
    dialogueQuestions: (Array.isArray(data.dialogueQuestions) ? data.dialogueQuestions : [])
      .filter((q) => q && q.id)
      .map((q) => ({
        id: q.id,
        passage: String(q.passage || ""),
        dialogue: String(q.dialogue || ""),
        blanks: (Array.isArray(q.blanks) ? q.blanks : [])
          .filter((b) => b && b.id && b.marker)
          .map((b) => ({
            ...b,
            answer: String(b.answer || ""),
            wordBank: Array.isArray(b.wordBank) ? b.wordBank : [],
            conditions: Array.isArray(b.conditions) ? b.conditions : [],
          })),
      })),
    translateSentences: (Array.isArray(data.translateSentences) ? data.translateSentences : [])
      .filter((x) => x && x.id)
      .map((x) => ({ id: x.id, english: String(x.english || ""), korean: String(x.korean || "") })),
    blankQuestions: (data.blankQuestions || []).map((q) => ({
      ...q,
      parts: normalizeParts(q.parts),
    })),
    orderQuestions: (data.orderQuestions || []).map((q) => ({
      ...q,
      words: normalizeOrderWords(q.words),
    })),
    grammarErrorQuestions: (data.grammarErrorQuestions || []).map((q) => ({
      ...q,
      parts: (q.parts || []).map((p) => (p && p.type === "error" ? { trailing: "", ...p } : p)),
    })),
    summaryQuestions: (data.summaryQuestions || []).map((q) => ({
      ...q,
      parts: normalizeParts(q.parts),
    })),
    findWordQuestions: (data.findWordQuestions || []).map((q) => ({
      ...q,
      parts: normalizeParts(q.parts),
    })),
    conditionQuestions: (data.conditionQuestions || []).map((q) => ({
      ...q,
      conditions: q.conditions || [],
      wordBank: q.wordBank || [],
    })),
  };
}
