import { NextResponse } from "next/server";
import { callAI } from "@/lib/aiClient";

export const maxDuration = 60;

function buildPrompt(type, body) {
  if (type === "summary") {
    const { passage, marker, answer, conditions, wordBank, studentAnswer } = body;
    const systemPrompt = `당신은 한국 고등학교 영어 논술형 시험을 채점하는 선생님입니다.
학생은 글 전문을 읽고 요약문의 빈칸(${marker})에 들어갈 표현을 조건에 맞게 작성해야 합니다.

채점 기준:
- 글 전문의 내용과 문맥에 맞는 답인가
- 주어진 조건을 모두 지켰는가 (단어 수, 반드시 포함할 단어/표현, 문법 형식 등)
- <보기> 단어가 주어졌다면, 그 단어/어구를 모두 사용했는가
- 모범 답안과 표현이 달라도 문맥에 맞고 조건을 지켰다면 정답으로 인정하세요
- 조건을 하나라도 어겼다면 isCorrect는 false로 하고, explanation에서 어떤 조건을
  못 지켰는지 구체적으로 짚어주세요

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{
  "score": 0부터 10 사이의 정수,
  "isCorrect": true 또는 false,
  "explanation": "문맥에 맞는지, 조건을 지켰는지 한국어로 구체적으로 설명 (2~4문장)",
  "suggestion": "틀렸다면 올바른 답안 예시. 맞았다면 빈 문자열"
}`;
    const userPrompt = `글 전문:\n${passage}\n\n빈칸: (${marker})\n조건:\n${conditions.map((c) => `- ${c}`).join("\n")}\n${wordBank && wordBank.length ? `<보기> (모두 사용해야 함): ${wordBank.join(", ")}\n` : ""}모범 답안(참고용): ${answer}\n학생 답안: ${studentAnswer}`;
    return { systemPrompt, userPrompt };
  }

  if (type === "findword") {
    const { passage, answer, studentAnswer } = body;
    const systemPrompt = `당신은 한국 고등학교 영어 시험을 채점하는 선생님입니다.
학생은 본문을 읽고, 빈칸에 들어갈 단어를 본문의 다른 곳에서 찾아 적절한 형태로
바꿔서 써야 합니다 (예: 원문이 복수형이면 복수형으로, 시제가 다르면 시제에 맞게).

채점 기준:
- 학생이 쓴 단어가 본문에서 찾아야 할 정답 단어와 같은 어휘(어근)인가
- 빈칸이 들어간 문장의 문법/문맥에 맞게 형태를 올바르게 바꿔 썼는가
- 정답 단어의 원래 형태와 철자가 달라도, 같은 단어이고 문맥에 맞으면 정답으로 인정하세요
- 완전히 다른 단어를 썼다면 오답입니다

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{
  "score": 0부터 10 사이의 정수,
  "isCorrect": true 또는 false,
  "explanation": "정답 단어와 같은지, 형태가 문맥에 맞는지 한국어로 설명 (2~3문장)",
  "suggestion": "틀렸다면 올바른 답 예시. 맞았다면 빈 문자열"
}`;
    const userPrompt = `본문(빈칸은 ___로 표시):\n${passage}\n\n본문에서 찾아야 할 정답 단어(원래 형태): ${answer}\n학생 답안: ${studentAnswer}`;
    return { systemPrompt, userPrompt };
  }

  // type === "condition"
  const { before, korean, wordBank, answer, conditions, after, studentAnswer } = body;
  const systemPrompt = `당신은 한국 고등학교 영어 논술형 시험을 채점하는 선생님입니다.
본문 중 한 부분이 한국어로 제시되어 있고, 학생은 그 부분을 조건에 맞게 영작해서
앞뒤 영어 본문과 자연스럽게 이어지도록 채워야 합니다.

채점 기준:
- 한국어 부분의 의미를 정확히 전달했는가
- 앞뒤 문맥과 자연스럽게 이어지는가
- 주어진 조건을 모두 지켰는가 (지정된 문법 구조를 정확히 사용했는지 포함)
- <보기> 단어가 주어졌다면, 그 단어/어구를 모두 한 번씩 사용했는가
- 모범 답안과 표현이 달라도 의미가 통하고 조건을 지켰다면 정답으로 인정하세요
- 조건을 하나라도 어겼다면 isCorrect는 false로 하세요

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{
  "score": 0부터 10 사이의 정수,
  "isCorrect": true 또는 false,
  "explanation": "의미가 맞는지, 조건을 지켰는지 한국어로 구체적으로 설명 (2~4문장)",
  "suggestion": "틀렸다면 올바른 답안 예시. 맞았다면 빈 문자열"
}`;
  const userPrompt = `앞부분: ${before || "(없음)"}\n한국어(영작할 부분): ${korean}\n뒷부분: ${after || "(없음)"}\n조건:\n${conditions.map((c) => `- ${c}`).join("\n")}\n${wordBank && wordBank.length ? `<보기> (모두 사용해야 함): ${wordBank.join(", ")}\n` : ""}모범 답안(참고용): ${answer}\n학생 답안: ${studentAnswer}`;
  return { systemPrompt, userPrompt };
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { type, studentAnswer } = body;

    if (!type || !studentAnswer) {
      return NextResponse.json({ error: "필수 항목이 누락되었습니다." }, { status: 400 });
    }

    const { systemPrompt, userPrompt } = buildPrompt(type, body);
    const rawText = await callAI(systemPrompt, userPrompt, { maxTokens: 500 });
    const cleaned = rawText.replace(/```json|```/g, "").trim();

    let feedback;
    try {
      feedback = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error("JSON parse failed:", cleaned);
      return NextResponse.json({ error: "채점 결과를 해석하지 못했습니다.", raw: cleaned }, { status: 502 });
    }

    const score = Math.max(0, Math.min(10, Math.round(Number(feedback.score) || 0)));

    return NextResponse.json({
      score,
      isCorrect: !!feedback.isCorrect,
      explanation: feedback.explanation || "",
      suggestion: feedback.suggestion || "",
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다.", detail: err.message || String(err) },
      { status: 500 }
    );
  }
}
