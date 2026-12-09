import { NextResponse } from "next/server";
import { readJson } from "@/lib/readJson";
import { appealPrompt } from "@/lib/appeal";
import { rateLimit } from "@/lib/rateLimit";
import { getAiSettings } from "@/lib/aiClient";
import { callAIJson } from "@/lib/aiGrade";
import { GRAMMAR_CATEGORIES } from "@/lib/grammarCategories";
import { normalizeFeedback, hasEnglish, NOT_ENGLISH_MSG, quoteAnswer } from "@/lib/aiJson";

export const maxDuration = 60;

export async function POST(request) {
  const blocked = rateLimit(request);
  if (blocked) return blocked;
  try {
    const body = await readJson(request);
    if (!body) return NextResponse.json({ error: "요청이 너무 크거나 형식이 잘못됐어요." }, { status: 413 });
    const { korean, modelAnswer, grammarCategory, grammarDetail } = body;
    const studentAnswer = String(body.studentAnswer || "").trim().slice(0, 1000);

    if (!korean || !modelAnswer || !studentAnswer) {
      return NextResponse.json({ error: "필수 항목이 누락되었습니다." }, { status: 400 });
    }
    // 영어 글자가 없는 답(한글·기호만)은 AI 없이 바로 오답
    if (!hasEnglish(studentAnswer)) {
      return NextResponse.json({ score: 0, isCorrect: false, explanation: NOT_ENGLISH_MSG, suggestion: String(modelAnswer) });
    }

    const settings = await getAiSettings();
    const gradingMode = settings.gradingMode === "lenient" ? "lenient" : "strict";

    const gradingCriteria =
      gradingMode === "lenient"
        ? `평가 기준 (관대한 채점 모드):
- 이번 문장에서 지정된 목표 문법 카테고리를 정확히 사용했는가 (가장 중요, 점수의 핵심 기준)
- 한국어 문장의 의미가 통하게 전달되는가
- 위 두 가지만 만족하면 정답(isCorrect: true, 높은 점수)으로 인정하세요. 목표 문법과
  무관한 사소한 실수(전치사, 관사, 철자, 그 외 어순 등)가 있어도 감점하지 말고,
  explanation에 참고 사항으로만 짧게 언급하세요.`
        : `평가 기준:
- 이번 문장에서 지정된 목표 문법 카테고리를 정확히 사용했는가 (가장 중요)
- 문법적으로 올바른 문장인가 (시제, 어순, 주어-동사 일치 등 목표 문법 외 요소도 확인)
- 한국어 문장의 의미를 정확히 전달하는가 (단, 위 우선순위 규칙 적용)`;

    // 시스템 프롬프트는 요청마다 내용이 동일해야 캐싱이 걸리므로,
    // 특정 문장의 목표 문법(target)은 여기 넣지 않고 아래 userPrompt에서 전달합니다.
    // (gradingMode가 바뀌면 시스템 프롬프트 내용도 바뀌어 새로 캐싱됩니다.)
    const systemPrompt = `당신은 한국 고등학교 영어 교과과정 문법 기준으로 학생의 영작을 채점하는 선생님입니다.
학생은 한국어 문장을 보고 수업에서 배운 문법 포인트를 사용해 영어로 작문해야 합니다.

이 학교에서 사용하는 문법 단원 분류 기준은 다음과 같습니다. 설명할 때 이 목록에서
쓰는 것과 같은 학교문법 용어를 사용하세요 (원어민 문법 용어나 학술 언어학 용어 대신):
${GRAMMAR_CATEGORIES.filter((c) => c !== "기타 (직접 입력)").join(", ")}

중요 - 채점 기준의 우선순위:
- "모범 답안(영어)"이 이 문제의 진짜 기준입니다. 목표 문법 카테고리가 실제로 어떻게
  쓰였는지는 모범 답안의 문장 구조를 보고 판단하세요.
- "한국어 문장"은 관리자가 참고용으로 수동 입력한 번역이라 부정확하거나 어색할 수
  있습니다. 한국어 문장과 모범 답안(영어)의 의미가 서로 다르게 느껴진다면, 모범
  답안(영어)의 문법 구조와 의미를 우선 신뢰해서 채점하세요. 한국어 번역 자체의
  오류를 학생 탓으로 채점하지 마세요.
- 모범 답안과 표현이 달라도(다른 어휘, 다른 어순 등) 목표 문법 카테고리를 올바르게
  사용했고 의미가 통하면 정답으로 인정하세요.

${gradingCriteria}
- explanation에서는 반드시 목표 문법 카테고리 명칭을 언급하며 학생이 그 문법을 맞게/틀리게
  썼는지부터 짚고, 그 외 다른 문법 오류가 있으면 이어서 설명할 것

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트나 설명, 코드블록 없이 순수 JSON만 출력하세요.
{
  "score": 0부터 10 사이의 정수,
  "isCorrect": true 또는 false (목표 문법 카테고리를 올바르게 사용했으면 true),
  "explanation": "목표 문법을 맞게/틀리게 썼는지, 어디가 왜 그런지 한국어로 구체적으로 설명 (2~4문장)",
  "suggestion": "틀렸다면 올바른 문장 예시. 맞았다면 빈 문자열"
}`;

    const userPrompt = `한국어 문장: ${korean}
목표 문법 카테고리: ${grammarCategory || "(별도 지정 없음)"}
문법 세부 설명(참고용): ${grammarDetail || "(없음)"}
모범 답안(영어, 채점의 진짜 기준): ${modelAnswer}
학생 답안: ${quoteAnswer(studentAnswer)}`;

    const { data: feedback, raw: rawText } = await callAIJson(systemPrompt, userPrompt + appealPrompt(body.appeal), { maxTokens: 900, cacheSystem: true });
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
