import { NextResponse } from "next/server";
import { readJson } from "@/lib/readJson";
import { appealPrompt } from "@/lib/appeal";
import { rateLimit } from "@/lib/rateLimit";
import { callAIJson } from "@/lib/aiGrade";
import { checkHardConstraints } from "@/lib/blankRules";
import { normalizeFeedback, hasEnglish, NOT_ENGLISH_MSG, quoteAnswer } from "@/lib/aiJson";

export const maxDuration = 60;

function buildPrompt(type, body) {
  if (type === "summary") {
    const {
      passage,
      passage2,
      summaryText,
      marker,
      answer,
      conditions,
      wordBank,
      korean,
      studentAnswer,
    } = body;
    const systemPrompt = `당신은 한국 고등학교 영어 논술형 시험을 채점하는 선생님입니다.
학생은 글을 읽고 요약문/표/대화문의 빈칸(${marker})에 들어갈 표현을 조건에 맞게 작성해야 합니다.
${korean ? `이 빈칸은 밑줄 친 우리말 "${korean}"과 의미가 같도록 영작하는 문제입니다.\n` : ""}
단어 수 제한, 첫 단어 지정, <보기> 표현을 모두 그대로 썼는지 여부는 이미 프로그램이
정확히 검사해서 통과한 상태입니다. 그 부분은 다시 세거나 의심하지 마세요.

채점 기준:
- 글의 내용과, 빈칸이 들어간 문장/표의 앞뒤 문맥에 맞는 답인가 (문법적으로 자연스럽게 이어지는가)
${korean ? "- 우리말의 의미를 정확히 전달했는가\n" : ""}- "글에서 찾아 쓸 것" 같은 조건이 있다면 글에 있는 단어/표현(필요하면 어형 변화)만 썼는가
- 그 밖에 조건에 적힌 문법 구조나 표현 조건을 지켰는가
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
    const passagesText = passage2
      ? `<가>:\n${passage}\n\n<나>:\n${passage2}`
      : `글 전문:\n${passage}`;
    const userPrompt = `${passagesText}\n\n${summaryText ? `빈칸이 들어간 요약문/표/대화문:\n${summaryText}\n\n` : ""}채점할 빈칸: (${marker})\n조건:\n${(conditions || []).map((c) => `- ${c}`).join("\n") || "- (없음)"}\n${wordBank && wordBank.length ? `<보기>: ${wordBank.join(", ")}\n` : ""}모범 답안(참고용): ${answer}\n학생 답안: ${quoteAnswer(studentAnswer)}`;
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
    const userPrompt = `본문(빈칸은 ___로 표시):\n${passage}\n\n본문에서 찾아야 할 정답 단어(원래 형태): ${answer}\n학생 답안: ${quoteAnswer(studentAnswer)}`;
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
  const userPrompt = `앞부분: ${before || "(없음)"}\n한국어(영작할 부분): ${korean}\n뒷부분: ${after || "(없음)"}\n조건:\n${(conditions || []).map((c) => `- ${c}`).join("\n") || "- (없음)"}\n${Array.isArray(wordBank) && wordBank.length ? `<보기> (모두 사용해야 함): ${wordBank.join(", ")}\n` : ""}모범 답안(참고용): ${answer}\n학생 답안: ${quoteAnswer(studentAnswer)}`;
  return { systemPrompt, userPrompt };
}

export async function POST(request) {
  const blocked = rateLimit(request);
  if (blocked) return blocked;
  try {
    const body = await readJson(request);
    if (!body) return NextResponse.json({ error: "요청이 너무 크거나 형식이 잘못됐어요." }, { status: 413 });
    const { type } = body;
    const studentAnswer = String(body.studentAnswer || "").trim().slice(0, 1500);
    body.studentAnswer = studentAnswer;

    if (!["summary", "findword", "condition"].includes(type) || !studentAnswer) {
      return NextResponse.json({ error: "필수 항목이 누락되었습니다." }, { status: 400 });
    }
    if (!hasEnglish(studentAnswer)) {
      return NextResponse.json({ score: 0, isCorrect: false, explanation: NOT_ENGLISH_MSG, suggestion: String(body.answer || "").slice(0, 500) });
    }

    // 단어 수/첫 단어/<보기> 사용 같은 딱 떨어지는 조건은 AI 대신 코드로 정확히 검사합니다.
    // (AI는 단어 개수를 자주 틀리게 세서, 한 단어짜리 빈칸에서 특히 문제였습니다.)
    if (type === "summary") {
      const violations = checkHardConstraints({
        source: body.source,
        sourceText: String(body.sourceText || "").slice(0, 8000),
        allowInflection: !!body.allowInflection,
        studentAnswer,
        minWords: body.minWords,
        maxWords: body.maxWords,
        startsWith: body.startsWith,
        wordBank: body.wordBank,
        wordBankRequireAll: body.wordBankRequireAll,
      });
      if (violations.length > 0) {
        return NextResponse.json({
          score: 3,
          isCorrect: false,
          explanation: `조건을 지키지 못했어요: ${violations.join(" / ")}`,
          suggestion: body.answer || "",
        });
      }
    }

    const { systemPrompt, userPrompt } = buildPrompt(type, body);
    const { data: feedback, raw: rawText } = await callAIJson(systemPrompt, userPrompt + appealPrompt(body.appeal), { maxTokens: 900 });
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
