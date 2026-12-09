import { NextResponse } from "next/server";
import { readJson } from "@/lib/readJson";
import { appealPrompt } from "@/lib/appeal";
import { rateLimit } from "@/lib/rateLimit";
import { callAIJson } from "@/lib/aiGrade";
import { normalizeFeedback, hasEnglish, NOT_ENGLISH_MSG, quoteAnswer } from "@/lib/aiJson";

function norm(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const maxDuration = 60;

export async function POST(request) {
  const blocked = rateLimit(request);
  if (blocked) return blocked;
  try {
    const body = await readJson(request);
    if (!body) return NextResponse.json({ error: "요청이 너무 크거나 형식이 잘못됐어요." }, { status: 413 });
    const { sentence, wrong, correct, explanation } = body;
    const studentAnswer = String(body.studentAnswer || "").trim().slice(0, 300);

    if (!sentence || !wrong || !correct || !studentAnswer) {
      return NextResponse.json({ error: "필수 항목이 누락되었습니다." }, { status: 400 });
    }
    if (!hasEnglish(studentAnswer)) {
      return NextResponse.json({ score: 0, isCorrect: false, explanation: NOT_ENGLISH_MSG, suggestion: String(correct) });
    }

    // 모범 답안과 똑같거나, 틀린 표현을 그대로 다시 쓴 경우는 AI 없이 바로 채점합니다.
    // (비용 절약 + AI가 가끔 정답을 오답으로 처리하던 문제 방지)
    if (norm(studentAnswer) === norm(correct)) {
      return NextResponse.json({
        score: 10,
        isCorrect: true,
        explanation: explanation ? `정답이에요! ${explanation}` : "정답이에요!",
        suggestion: "",
      });
    }
    if (norm(studentAnswer) === norm(wrong)) {
      return NextResponse.json({
        score: 0,
        isCorrect: false,
        explanation: `밑줄 친 부분을 고치지 않고 그대로 썼어요.${explanation ? " " + explanation : ""}`,
        suggestion: correct,
      });
    }

    const systemPrompt = `당신은 한국 고등학교 영어 어법(문법 오류 찾기) 문제를 채점하는 선생님입니다.
학생에게는 문장이 주어지고, 그 중 한 부분(원래 어법상 틀린 표현)이 밑줄로 표시되어
있습니다. 학생은 그 부분만 어법에 맞게 고쳐 써야 합니다.

채점 기준:
- 학생이 쓴 표현이 문장을 어법에 맞게 만드는가 (모범 답안과 똑같지 않아도, 같은
  문법 문제를 올바르게 해결하는 다른 표현이면 정답으로 인정하세요)
- 원래 틀린 표현을 그대로 쓰거나, 여전히 어법에 맞지 않으면 오답입니다
- 문장 전체가 아니라 밑줄 친 부분만 평가하세요

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{
  "score": 0부터 10 사이의 정수,
  "isCorrect": true 또는 false,
  "explanation": "왜 맞았는지/틀렸는지 문법 설명을 포함해서 한국어로 (2~3문장)",
  "suggestion": "틀렸다면 올바른 표현. 맞았다면 빈 문자열"
}`;
    const userPrompt = `전체 문장(밑줄 친 부분이 원래 어법상 틀린 표현): ${sentence}
밑줄 친(틀린) 표현: ${wrong}
모범 답안(참고용): ${correct}
${explanation ? `문법 설명(참고용): ${explanation}\n` : ""}학생이 고쳐 쓴 표현: ${quoteAnswer(studentAnswer)}`;

    const { data: feedback, raw: rawText } = await callAIJson(systemPrompt, userPrompt + appealPrompt(body.appeal), { maxTokens: 800 });
    if (!feedback) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "채점 결과를 해석하지 못했습니다.", raw: rawText }, { status: 502 });
    }

    return NextResponse.json(normalizeFeedback(feedback));
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다.", detail: err.message || String(err) },
      { status: 500 }
    );
  }
}
