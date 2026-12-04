// 목록 화면(홈·게임 목록)이 문제 내용 전체를 받지 않아도 되도록, 저장할 때 미리 계산해 두는 요약 값
// - 수업: questionCount (문제 수)
// - 지문: preview (앞부분 160자)
// - 게임: itemCount (풀 수 있는 문제 수)

export function lessonQuestionCount(l) {
  if (!l) return 0;
  const n = (k) => (Array.isArray(l[k]) ? l[k].length : 0);
  if (l.category === "translate") return n("translateSentences");
  if (l.category === "essay") return n("summaryQuestions") + n("findWordQuestions") + n("conditionQuestions") + n("dialogueQuestions");
  return n("grammarPoints") + n("blankQuestions") + n("orderQuestions") + n("grammarErrorQuestions") + n("underlineQuestions");
}

export const PREVIEW_LEN = 160;

export function passagePreview(content) {
  return String(content || "").trim().slice(0, PREVIEW_LEN);
}

export function gameItemCount(g) {
  return Array.isArray(g?.items) ? g.items.length : 0;
}

// 관리자 목록을 불러올 때: 요약 값이 없거나 틀린 문서만 골라 한 번에 채워 둠 (예전에 만든 것들)
// docs: [{ id, ...전체 데이터 }], field: 저장할 항목 이름, compute: 문서 → 값
export async function backfillSummary(collectionName, docs, field, compute) {
  const need = docs.filter((d) => d[field] !== compute(d));
  if (!need.length) return 0;
  const { writeBatch, doc } = await import("firebase/firestore");
  const { db } = await import("@/lib/firebase");
  for (let i = 0; i < need.length; i += 400) {
    const batch = writeBatch(db);
    need.slice(i, i + 400).forEach((d) => batch.update(doc(db, collectionName, d.id), { [field]: compute(d) }));
    await batch.commit();
  }
  return need.length;
}
