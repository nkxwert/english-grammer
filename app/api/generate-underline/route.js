import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";
import { buildUnderlineQuestions, splitSentences } from "@/lib/markedText";

export const maxDuration = 60;

// 지문 전체에서 문장 5개에 밑줄, 그중 1~2개를 어법상 틀리게 바꾼 문제 만들기.
// AI에는 번호 붙인 문장 목록만 보내고, 어느 문장을 고르고 어떻게 틀리게 바꿀지만 받습니다.
// (지문 전체를 다시 쓰게 하면 길고, 원문이 바뀔 위험이 있어서) 지문은 코드가 다시 조립.
export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const body = await request.json();
    const passage = String(body.passage || "").trim().slice(0, 8000);
    const count = Math.max(1, Math.min(5, Math.round(Number(body.count) || 1)));
    const twoWrong = Math.max(0, Math.min(count, Math.round(Number(body.twoWrongCount) || 0)));
    const customInstruction = String(body.customInstruction || "").trim().slice(0, 500);
    if (!passage) return NextResponse.json({ error: "수업 본문을 먼저 입력해 주세요." }, { status: 400 });

    const sentences = splitSentences(passage);
    if (sentences.length < 5) {
      return NextResponse.json({ error: `본문 문장이 5개 이상이어야 해요 (지금 ${sentences.length}문장).` }, { status: 400 });
    }

    const systemPrompt = `당신은 한국 고등학교 1학년 영어 내신 어법 문제를 만드는 선생님입니다.
"다음 글의 밑줄 친 문장 중, 어법상 틀린 것을 고르시오" 유형을 만듭니다. 글 전체를 보여 주고, 문장 5개에 밑줄을 긋습니다.

규칙:
- 번호가 붙은 문장 목록에서, 문제마다 밑줄 칠 문장 5개(n)를 고르세요. 시험에 자주 나오는 문법 요소가 들어 있는 문장을 고르세요 (시제/수 일치, 관계사, 분사, to부정사/동명사, 대명사, 형용사/부사, 접속사, 수동태 등).
- 문제가 여러 개면 문제마다 되도록 다른 문장을 고르세요.
- 그 5개 중 wrongCount개(1 또는 2)만 어법상 틀리게 만드세요: 원래 맞는 표현 한 곳을 틀린 형태로 바꿔 wrongSentence에 문장 전체를 쓰세요 (그 한 곳 말고는 원문과 똑같이).
  - wrongPart: wrongSentence 안의 틀린 부분 (그대로 들어 있어야 함), fix: 바른 표현 (원문의 표현)
- 맞는 문장은 wrong false, wrongSentence/wrongPart/fix는 빈 문자열.
- note: 문장마다 왜 맞는지/왜 틀렸는지 한국어 한 문장 (예: "주어 the house가 단수이므로 is")

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "questions": [ { "marks": [ { "n": 3, "wrong": false, "wrongSentence": "", "wrongPart": "", "fix": "", "note": "..." } ] } ] }`;
    const userPrompt = `${customInstruction ? `선생님 요청사항: ${customInstruction}\n\n` : ""}만들 문제 수: ${count}개 (그중 틀린 문장이 2개인 문제 ${twoWrong}개, 나머지는 틀린 문장 1개)

문장 목록:
${sentences.map((x, i) => `[${i + 1}] ${x.text}`).join("\n")}`;

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 900 * count + 400 });
    const data = parseAiJson(rawText);
    const list = Array.isArray(data?.questions) ? data.questions : null;
    if (!list) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "생성 결과를 해석하지 못했습니다.", raw: rawText }, { status: 502 });
    }

    const questions = buildUnderlineQuestions(sentences, list);
    if (!questions.length) {
      return NextResponse.json({ error: "알맞은 문제를 만들지 못했어요. 다시 시도해 주세요.", raw: rawText }, { status: 502 });
    }
    return NextResponse.json({ questions });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}
