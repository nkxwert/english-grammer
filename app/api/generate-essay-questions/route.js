import { NextResponse } from "next/server";
import { callAI } from "@/lib/aiClient";

export async function POST(request) {
  try {
    const { bodyText, summaryCount, findWordCount, conditionCount } = await request.json();

    if (!bodyText || !bodyText.trim()) {
      return NextResponse.json({ error: "본문이 필요합니다." }, { status: 400 });
    }

    const sCount = Math.max(0, Math.min(5, Math.round(Number(summaryCount) || 0)));
    const fCount = Math.max(0, Math.min(10, Math.round(Number(findWordCount) || 0)));
    const cCount = Math.max(0, Math.min(10, Math.round(Number(conditionCount) || 0)));

    if (sCount + fCount + cCount === 0) {
      return NextResponse.json({ error: "최소 한 유형은 1개 이상이어야 합니다." }, { status: 400 });
    }

    const systemPrompt = `당신은 한국 고등학교 영어 논술형(서술형) 시험 문제를 만드는 선생님입니다.
주어진 글을 바탕으로 아래 세 가지 유형의 문제를 지정된 개수만큼 만드세요.

1. "summary" (요약문 빈칸): 글 전체를 1~3문장으로 요약한 문장을 만들되, 핵심
   표현 1~3곳을 (A), (B), (C)처럼 빈칸으로 표시하세요.
   각 항목: { "passage": "글 전문 그대로", "summary": "요약문 (빈칸은 (A)(B)(C)로 표시)",
   "blanks": [ { "marker": "A", "answer": "그 빈칸의 모범 답안",
   "conditions": ["조건1 (예: 5단어 이내로 작성)", "조건2 (예: to부정사를 포함하여 작성)"] } ] }
   조건은 실제 수능/내신 서술형처럼 구체적으로 만드세요 (단어 수 제한, 반드시 포함할
   단어/표현, 특정 문법 형식 사용 등). 빈칸 개수는 문제당 1~3개.

2. "findword" (본문에서 찾아 쓰기): 본문 중 한 단어를 빈칸으로 만들되, 그 단어와
   같은 단어(형태가 달라도 됨, 예: 단수/복수, 시제)가 본문의 다른 부분에도 반드시
   등장해야 합니다. 그래야 학생이 본문에서 그 단어를 "찾아서" 쓸 수 있습니다.
   각 항목: { "passage": "본문 그대로", "targetWord": "빈칸으로 만들 단어(본문에
   등장하는 형태 그대로)" }
   중요: targetWord와 같은 단어(어근)가 passage 안에 최소 2번 이상 나와야 합니다.

3. "condition" (조건부 영작): 본문에서 한 문장(또는 구)을 골라 한국어로 번역하고,
   나머지 앞뒤 문장은 영어 그대로 유지하세요.
   각 항목: { "before": "빈칸 앞 영어 본문", "korean": "빈칸 부분의 한국어 번역",
   "answer": "그 부분의 모범 영어 답안", "conditions": ["조건1", "조건2"], "after": "빈칸 뒤 영어 본문" }
   조건은 문법 형식이나 반드시 포함할 표현 등으로 구체적으로 만드세요.

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트, 설명, 코드블록 없이:
{
  "summary": [ ... ],
  "findword": [ ... ],
  "condition": [ ... ]
}
summary는 정확히 ${sCount}개, findword는 정확히 ${fCount}개, condition은 정확히
${cCount}개 만드세요. 개수가 0인 유형은 빈 배열 []로 응답하세요.`;

    const userPrompt = `본문:\n${bodyText.trim()}\n\nsummary ${sCount}개, findword ${fCount}개, condition ${cCount}개`;

    const totalCount = sCount + fCount + cCount;
    const rawText = await callAI(systemPrompt, userPrompt, {
      maxTokens: Math.min(6000, totalCount * 350 + 400),
    });

    const cleaned = rawText.replace(/```json|```/g, "").trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error("JSON parse failed:", cleaned);
      return NextResponse.json(
        { error: "생성 결과를 해석하지 못했습니다.", raw: cleaned },
        { status: 502 }
      );
    }

    const summary = Array.isArray(parsed.summary)
      ? parsed.summary
          .filter((it) => it && it.passage && it.summary && Array.isArray(it.blanks) && it.blanks.length > 0)
          .map((it) => ({
            passage: String(it.passage).trim(),
            summary: String(it.summary).trim(),
            blanks: it.blanks
              .filter((b) => b && b.marker && b.answer)
              .map((b) => ({
                marker: String(b.marker).toUpperCase().trim(),
                answer: String(b.answer).trim(),
                conditions: Array.isArray(b.conditions)
                  ? b.conditions.map((c) => String(c).trim()).filter(Boolean)
                  : [],
              })),
          }))
          .filter((it) => it.blanks.length > 0)
      : [];

    // findword: targetWord가 실제로 passage에 2번 이상 등장하는지 서버에서 검증
    function escapeRegExp(s) {
      return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    const findword = Array.isArray(parsed.findword)
      ? parsed.findword
          .filter((it) => it && it.passage && it.targetWord)
          .map((it) => ({ passage: String(it.passage).trim(), targetWord: String(it.targetWord).trim() }))
          .filter((it) => {
            const matches = it.passage.match(new RegExp(`\\b${escapeRegExp(it.targetWord)}\\b`, "gi"));
            return matches && matches.length >= 2;
          })
      : [];

    const condition = Array.isArray(parsed.condition)
      ? parsed.condition
          .filter((it) => it && it.korean && it.answer)
          .map((it) => ({
            before: it.before ? String(it.before).trim() : "",
            korean: String(it.korean).trim(),
            answer: String(it.answer).trim(),
            conditions: Array.isArray(it.conditions)
              ? it.conditions.map((c) => String(c).trim()).filter(Boolean)
              : [],
            after: it.after ? String(it.after).trim() : "",
          }))
      : [];

    return NextResponse.json({ summary, findword, condition });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다.", detail: err.message || String(err) },
      { status: 500 }
    );
  }
}
