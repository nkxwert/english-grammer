// 제출 기록(submissions)의 grammarPointId를 실제 문제 텍스트/카테고리로
// 바꿔줍니다. 수업 하나만 보는 제출 현황 페이지와, 여러 수업을 한꺼번에 보는
// 전체 제출 현황 페이지가 이 함수를 공유합니다.
export function lookupQuestion(lesson, gpId) {
  if (typeof gpId !== "string" || !gpId) return { label: "(문제 정보 없음)", category: "-" };
  if (!lesson) return { label: gpId, category: "-" };

  const gp = lesson.grammarPoints?.find((g) => g.id === gpId);
  if (gp) return { label: gp.korean, category: gp.grammarCategory || "-" };

  const bq = lesson.blankQuestions?.find((q) => q.id === gpId);
  if (bq) {
    const label = (bq.parts || []).map((p) => (p.type === "text" ? p.value : "____")).join(" ");
    return { label, category: "단어 넣기" };
  }

  // 요약문/찾아쓰기는 grammarPointId가 "질문id:빈칸id" 형태로 저장됩니다.
  if (gpId.includes(":")) {
    const [qId, blankId] = gpId.split(":");
    const sq = lesson.summaryQuestions?.find((q) => q.id === qId);
    if (sq) {
      const blank = (sq.parts || []).find((p) => p.id === blankId);
      return { label: `요약문 (${blank?.marker ?? "?"})`, category: "요약문 빈칸" };
    }
    const dq = lesson.dialogueQuestions?.find((q) => q.id === qId);
    if (dq) {
      const blank = (dq.blanks || []).find((b) => b.id === blankId);
      return { label: `대화문 빈칸 (${blank?.marker ?? "?"})`, category: "대화문 빈칸 영작" };
    }
    const fq = lesson.findWordQuestions?.find((q) => q.id === qId);
    if (fq) {
      const label = (fq.parts || []).map((p) => (p.type === "text" ? p.value : "____")).join(" ");
      return { label, category: "본문에서 찾아 쓰기" };
    }
  }

  const uq = lesson.underlineQuestions?.find((q) => q.id === gpId);
  if (uq) return { label: String(uq.text || "").replace(/\[\[|\]\]/g, "").slice(0, 120), category: "밑줄 틀린 것 고르기" };

  const ts = lesson.translateSentences?.find((x) => x.id === gpId);
  if (ts) return { label: ts.korean, category: "전 지문 영작" };

  const cq = lesson.conditionQuestions?.find((q) => q.id === gpId);
  if (cq) return { label: cq.korean, category: "조건부 영작" };

  const oq = lesson.orderQuestions?.find((q) => q.id === gpId);
  if (oq) return { label: (oq.words || []).map((w) => (w && typeof w === "object" ? w.answer : w)).join(" "), category: "순서 맞추기" };

  const geq = lesson.grammarErrorQuestions?.find((q) => q.id === gpId);
  if (geq) {
    const label = (geq.parts || []).map((p) => (p.type === "text" ? p.value : `[${p.wrong}]`)).join(" ");
    return { label, category: "어법 오류 고치기" };
  }

  return { label: gpId, category: "-" };
}
