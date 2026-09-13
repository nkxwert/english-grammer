import { NextResponse } from "next/server";
import { callAI } from "@/lib/aiClient";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";

export async function POST(request) {
  try {
    const { bodyText, count } = await request.json();

    if (!bodyText || !bodyText.trim() || !count) {
      return NextResponse.json({ error: "본문과 문항 개수가 필요합니다." }, { status: 400 });
    }

    const safeCount = Math.max(1, Math.min(20, Math.round(Number(count))));
    const categories = GRAMMAR_CATEGORIES.filter((c) => c !== OTHER_CATEGORY);

    const systemPrompt = `당신은 한국 고등학교 영어 수업용 문법 영작 문제를 만드는 선생님입니다.
관리자가 준 영어 본문에서, 학생에게 "한국어를 보고 영어로 다시 쓰기" 연습을 시킬
문장을 고르는 것이 목표입니다.

이 학교에서 사용하는 문법 단원 분류는 다음과 같습니다. 각 문장마다 이 목록 중
가장 관련 있는 것을 하나 골라 태그하세요:
${categories.join(", ")}

문장을 고르는 기준:
- 본문에 실제로 있는 문장을 그대로 쓰거나, 필요하면 앞뒤를 살짝 다듬어 독립된
  문장으로 만드세요 (문법 구조 자체는 바꾸지 마세요).
- 문법적으로 학습 가치가 높은 문장을 우선하고, 가능하면 서로 다른 문법
  카테고리가 되도록 다양하게 고르세요 (본문 특성상 겹칠 수밖에 없다면 겹쳐도 됨).
- 너무 짧아서 문법 포인트가 드러나지 않는 문장(단순 인사말 등)은 피하세요.

각 문장마다 다음을 만드세요:
- "englishSentence": 본문에서 가져온(또는 다듬은) 영어 문장 원문
- "korean": 그 문장의 자연스러운 한국어 번역. 학생은 이 한국어만 보고 영어로
  다시 작문해야 하므로, 원문의 문법 구조를 유추할 수 있을 만큼 정확해야 합니다.
- "grammarCategory": 위 목록 중 하나 (정확히 목록에 있는 표현 그대로)
- "grammarDetail": 이 문장에서 그 문법이 구체적으로 어떻게 쓰였는지 한 줄 설명

반드시 아래 JSON 배열 형식으로만 응답하세요. 다른 텍스트, 설명, 코드블록 없이:
[
  { "englishSentence": "...", "korean": "...", "grammarCategory": "...", "grammarDetail": "..." }
]
정확히 ${safeCount}개를 만드세요. 본문에 그만큼 다룰 만한 문장이 부족하면 만들 수 있는
만큼만 만들고 억지로 채우지 마세요.`;

    const userPrompt = `본문:\n${bodyText.trim()}\n\n문항 개수: ${safeCount}개`;

    const rawText = await callAI(systemPrompt, userPrompt, {
      maxTokens: Math.min(4000, safeCount * 220 + 300),
    });

    const cleaned = rawText.replace(/```json|```/g, "").trim();

    let items;
    try {
      items = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error("JSON parse failed:", cleaned);
      return NextResponse.json(
        { error: "생성 결과를 해석하지 못했습니다.", raw: cleaned },
        { status: 502 }
      );
    }

    if (!Array.isArray(items)) {
      return NextResponse.json({ error: "생성 결과 형식이 올바르지 않습니다." }, { status: 502 });
    }

    const cleanItems = items
      .filter((it) => it && it.englishSentence && it.korean)
      .map((it) => ({
        englishSentence: String(it.englishSentence).trim(),
        korean: String(it.korean).trim(),
        grammarCategory: categories.includes(it.grammarCategory)
          ? it.grammarCategory
          : String(it.grammarCategory || "").trim() || OTHER_CATEGORY,
        grammarDetail: it.grammarDetail ? String(it.grammarDetail).trim() : "",
      }));

    return NextResponse.json({ items: cleanItems });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다.", detail: err.message || String(err) },
      { status: 500 }
    );
  }
}
