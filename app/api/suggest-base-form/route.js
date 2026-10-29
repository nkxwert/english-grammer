import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

export const maxDuration = 60;

// 관리자가 "단어 넣기" 문제를 만들 때, 특정 단어를 문맥 속 형태(예: bought)에서
// 사전형/원형(예: buy)으로 자동 제안해주는 아주 가벼운 엔드포인트입니다.
export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const { word, sentence } = await request.json();

    if (!word || !sentence) {
      return NextResponse.json({ error: "단어와 문장이 필요합니다." }, { status: 400 });
    }

    const systemPrompt = `당신은 영어 형태소 분석기입니다. 문장 속에서 특정 단어가
어떤 원형(사전형)에서 변형된 것인지 알려주세요.
- 동사는 동사원형으로 (bought → buy, attacking → attack, was → be)
- 명사는 단수형으로 (cakes → cake)
- 형용사/부사는 원급으로 (better → good)
- 이미 원형이면 그대로 답하세요.

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "baseForm": "..." }`;

    const userPrompt = `문장: ${sentence}\n단어: ${word}`;

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 50 });
    const parsed = parseAiJson(rawText);
    if (!parsed) return NextResponse.json({ baseForm: word });

    return NextResponse.json({
      baseForm: typeof parsed.baseForm === "string" && parsed.baseForm.trim() ? parsed.baseForm.trim() : word,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}
