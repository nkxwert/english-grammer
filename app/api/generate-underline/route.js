import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

export const maxDuration = 60;

// 밑줄 5곳 중 어법상 틀린 것 고르기 문제 만들기
export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const body = await request.json();
    const passage = String(body.passage || "").trim().slice(0, 6000);
    const count = Math.max(1, Math.min(5, Math.round(Number(body.count) || 1)));
    const twoWrong = Math.max(0, Math.min(count, Math.round(Number(body.twoWrongCount) || 0)));
    const customInstruction = String(body.customInstruction || "").trim().slice(0, 500);
    if (!passage) return NextResponse.json({ error: "수업 본문을 먼저 입력해 주세요." }, { status: 400 });

    const systemPrompt = `당신은 한국 고등학교 1학년 영어 내신 어법 문제를 만드는 선생님입니다.
"다음 글의 밑줄 친 부분 중, 어법상 틀린 것을 고르시오" 유형을 만듭니다.

규칙:
- 문제마다 본문의 연속된 1~3문장을 가져와 쓰세요 (내용은 바꾸지 말고, 틀린 곳만 일부러 바꿈).
- 밑줄은 정확히 5곳. 밑줄 칠 부분을 [[ ]]로 감싸세요. 밑줄은 시험에 자주 나오는 문법 요소에 치세요
  (동사 시제/수 일치, 관계사, 분사, to부정사/동명사, 대명사, 형용사/부사, 접속사, 수동태 등).
- 틀린 곳의 개수: 문제마다 wrongCount개(1 또는 2). 틀린 밑줄은 원래 맞는 표현을 틀린 형태로 바꿔 쓰고, 나머지는 원문 그대로(맞는 표현)
- marks는 밑줄 순서대로 5개: wrong(틀렸으면 true), fix(틀린 것의 바른 표현, 맞으면 빈 문자열), note(왜 맞는지/틀렸는지 한국어 한 문장)

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "questions": [ { "text": "... [[밑줄1]] ... [[밑줄2]] ...", "marks": [ { "wrong": false, "fix": "", "note": "..." } ] } ] }`;
    const userPrompt = `${customInstruction ? `선생님 요청사항: ${customInstruction}\n\n` : ""}만들 문제 수: ${count}개 (그중 틀린 곳이 2개인 문제 ${twoWrong}개, 나머지는 틀린 곳 1개)

수업 본문:
${passage}`;

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 1200 * count + 400 });
    const data = parseAiJson(rawText);
    const list = Array.isArray(data?.questions) ? data.questions : null;
    if (!list) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "생성 결과를 해석하지 못했습니다.", raw: rawText }, { status: 502 });
    }
    const questions = list
      .map((q) => ({
        text: String(q?.text || "").trim(),
        marks: (Array.isArray(q?.marks) ? q.marks : []).map((m) => ({
          wrong: m?.wrong === true || m?.wrong === "true",
          fix: String(m?.fix || ""),
          note: String(m?.note || ""),
        })),
      }))
      .filter((q) => q.text.includes("[["));
    return NextResponse.json({ questions });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}
