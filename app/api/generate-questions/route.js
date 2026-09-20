import { NextResponse } from "next/server";
import { callAI } from "@/lib/aiClient";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";

export const maxDuration = 60;

export async function POST(request) {
  try {
    const { bodyText, translationCount, orderCount, blankCount } = await request.json();

    if (!bodyText || !bodyText.trim()) {
      return NextResponse.json({ error: "본문이 필요합니다." }, { status: 400 });
    }

    const tCount = Math.max(0, Math.min(20, Math.round(Number(translationCount) || 0)));
    const oCount = Math.max(0, Math.min(20, Math.round(Number(orderCount) || 0)));
    const bCount = Math.max(0, Math.min(20, Math.round(Number(blankCount) || 0)));

    if (tCount + oCount + bCount === 0) {
      return NextResponse.json({ error: "최소 한 유형은 1개 이상이어야 합니다." }, { status: 400 });
    }

    const categories = GRAMMAR_CATEGORIES.filter((c) => c !== OTHER_CATEGORY);

    const systemPrompt = `당신은 한국 고등학교 영어 수업용 문제를 만드는 선생님입니다.
주어진 영어 본문을 바탕으로 아래 세 가지 유형의 문제를 지정된 개수만큼 만드세요.
본문에 실제로 있는 문장을 최대한 활용하고, 필요하면 독립된 문장이 되도록 다듬으세요.

1. "translation" (한국어를 보고 영어로 다시 쓰기): 문법 학습 가치가 높은 문장을 고르세요.
   이 학교에서 사용하는 문법 단원 분류: ${categories.join(", ")}
   각 항목: { "korean": "자연스러운 한국어 번역", "englishSentence": "원문 영어 문장",
   "grammarCategory": "위 목록 중 하나", "grammarDetail": "이 문장에서 문법이 어떻게
   쓰였는지 한 줄 설명" }

2. "order" (단어를 섞어서 원래 순서로 맞추기): 어순 학습에 도움이 되면서 너무 길지
   않은 문장을 고르세요 (단어 3~8개 정도가 적당).
   각 항목: { "sentence": "정답 문장 그대로" }

3. "blank" (문장에서 단어 1~3개를 빈칸으로 만들기): 문법/어휘적으로 학습 가치가 있는
   단어를 골라 빈칸으로 만드세요. 관사나 대명사처럼 너무 쉬운 단어는 피하세요.
   각 항목: { "sentence": "원문 문장 그대로", "blanks": [
     { "word": "문장에 실제로 등장하는 형태의 단어(빈칸이 될 정답)",
       "transform": true 또는 false,
       "boxWord": "학생에게 힌트로 보여줄 단어 - transform이 false면 word와 동일,
                   true면 원형/기본형 등 다른 형태(예: 정답이 'loved'면 boxWord는 'love')" }
   ] }
   중요: "sentence"는 빈칸 없이 실제 단어가 전부 들어간 완전한 문장이어야 합니다.
   "___", "____", "[blank]" 같은 빈칸 표시를 "sentence"에 절대 넣지 마세요.
   빈칸 지정은 오직 "blanks" 배열로만 하고, "word" 값은 "sentence" 안에 실제로
   그 형태 그대로 있어야 합니다 (그래야 학생 화면에서 정확히 매칭됩니다).

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트, 설명, 코드블록 없이:
{
  "translation": [ ... ],
  "order": [ ... ],
  "blank": [ ... ]
}
translation은 정확히 ${tCount}개, order는 정확히 ${oCount}개, blank는 정확히 ${bCount}개
만드세요. 개수가 0인 유형은 빈 배열 []로 응답하세요. 본문에 그만큼 다룰 만한 내용이
부족하면 만들 수 있는 만큼만 만들고 억지로 채우지 마세요.`;

    const userPrompt = `본문:\n${bodyText.trim()}\n\ntranslation ${tCount}개, order ${oCount}개, blank ${bCount}개`;

    const totalCount = tCount + oCount + bCount;
    const rawText = await callAI(systemPrompt, userPrompt, {
      maxTokens: Math.min(8000, totalCount * 280 + 500),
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

    // 한쪽 배열이 깨져 있어도 나머지는 살리기 위해 각각 개별적으로 안전하게 처리합니다.
    const translation = Array.isArray(parsed.translation)
      ? parsed.translation
          .filter((it) => it && it.korean && it.englishSentence)
          .map((it) => ({
            korean: String(it.korean).trim(),
            englishSentence: String(it.englishSentence).trim(),
            grammarCategory: categories.includes(it.grammarCategory)
              ? it.grammarCategory
              : String(it.grammarCategory || "").trim() || OTHER_CATEGORY,
            grammarDetail: it.grammarDetail ? String(it.grammarDetail).trim() : "",
          }))
      : [];

    const order = Array.isArray(parsed.order)
      ? parsed.order
          .filter((it) => it && it.sentence && String(it.sentence).trim().split(/\s+/).length >= 2)
          .map((it) => ({ sentence: String(it.sentence).trim() }))
      : [];

    // 정규식 특수문자 이스케이프 (단어를 정규식에 안전하게 넣기 위함)
    function escapeRegExp(s) {
      return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    // AI가 "sentence"에 실수로 ___ 같은 빈칸 표시를 그대로 넣는 경우가 있어서
    // (그러면 학생 화면에서 정답 단어를 못 찾아 매칭 없는 빈칸이 생김) 걸러냅니다.
    function hasPlaceholder(sentence) {
      return /_{2,}/.test(sentence) || /\[\s*blank\s*\]/i.test(sentence);
    }

    const blank = Array.isArray(parsed.blank)
      ? parsed.blank
          .filter((it) => it && it.sentence && !hasPlaceholder(String(it.sentence)) && Array.isArray(it.blanks))
          .map((it) => {
            const sentence = String(it.sentence).trim();
            const validBlanks = it.blanks
              .filter((b) => b && b.word)
              .map((b) => ({
                word: String(b.word).trim(),
                transform: !!b.transform,
                boxWord: b.boxWord ? String(b.boxWord).trim() : String(b.word).trim(),
              }))
              // word가 실제로 sentence 안에 그 형태로 존재하는지 확인 (단어 경계 기준)
              .filter((b) => new RegExp(`\\b${escapeRegExp(b.word)}\\b`, "i").test(sentence));
            return { sentence, blanks: validBlanks };
          })
          .filter((it) => it.blanks.length > 0)
      : [];

    return NextResponse.json({ translation, order, blank });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다.", detail: err.message || String(err) },
      { status: 500 }
    );
  }
}
