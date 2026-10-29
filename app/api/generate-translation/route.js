import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

export const maxDuration = 60;

// 전 지문 영작: 영어 지문을 문장별로 나누고 한국어로 번역
export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const body = await request.json();
    const passage = String(body.passage || "").trim().slice(0, 6000);
    const customInstruction = String(body.customInstruction || "").trim().slice(0, 500);
    if (!passage) return NextResponse.json({ error: "지문을 입력해 주세요." }, { status: 400 });

    const systemPrompt = `당신은 한국 고등학교 1학년 영어 선생님입니다. 학생들이 한국어 번역을 보고 영어 지문 전체를 다시 영작하는 연습을 하려고 합니다.

할 일:
1. 영어 지문을 문장 단위로 나누세요. 각 문장의 영어 원문은 한 글자도 바꾸지 말고 그대로 옮기세요. (따옴표 안의 대화 등은 자연스러운 단위로 나누되 원문을 빠뜨리지 마세요)
2. 각 문장을 자연스러운 한국어로 번역하세요.
   - 학생이 한국어만 보고 원문과 비슷한 영어 문장을 쓸 수 있도록, 원문의 내용과 구조(주어, 시제, 수동태/능동태, 관계절 등)가 드러나게 번역하세요.
   - 그렇다고 어색한 직역은 피하세요.
   - 원문에 있는 내용은 빠짐없이 번역하고, 없는 내용은 덧붙이지 마세요.

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "sentences": [ { "english": "영어 원문 문장", "korean": "한국어 번역" } ] }`;
    const userPrompt = `${customInstruction ? `선생님 요청사항: ${customInstruction}\n\n` : ""}영어 지문:\n${passage}`;

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 6000 });
    const data = parseAiJson(rawText);
    const list = Array.isArray(data?.sentences) ? data.sentences : null;
    if (!list) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "번역 결과를 해석하지 못했습니다.", raw: rawText }, { status: 502 });
    }
    const sentences = list
      .map((s) => ({ english: String(s?.english || "").trim(), korean: String(s?.korean || "").trim() }))
      .filter((s) => s.english && s.korean);
    if (!sentences.length) return NextResponse.json({ error: "번역된 문장이 없습니다.", raw: rawText }, { status: 502 });
    return NextResponse.json({ sentences });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}
