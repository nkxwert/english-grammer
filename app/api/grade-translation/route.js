import { NextResponse } from "next/server";
import { readJson } from "@/lib/readJson";
import { appealPrompt } from "@/lib/appeal";
import { rateLimit } from "@/lib/rateLimit";
import { getAiSettings } from "@/lib/aiClient";
import { callAIJson } from "@/lib/aiGrade";
import { toBool, toScore, hasEnglish, NOT_ENGLISH_MSG, quoteAnswer } from "@/lib/aiJson";
import { TRANSLATION_ERROR_TYPES, normalizeErrorType } from "@/lib/translationErrors";

export const maxDuration = 60;

function norm(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .trim();
}

// 전 지문 영작: 한 문장씩 채점 (관사·시제·수 일치·전치사·어순·철자 등 틀린 곳을 유형별로)
export async function POST(request) {
  const blocked = rateLimit(request);
  if (blocked) return blocked;
  try {
    const body = await readJson(request);
    if (!body) return NextResponse.json({ error: "요청이 너무 크거나 형식이 잘못됐어요." }, { status: 413 });
    const korean = String(body.korean || "").trim().slice(0, 600);
    const english = String(body.english || "").trim().slice(0, 800);
    const studentAnswer = String(body.studentAnswer || "").trim().slice(0, 800);
    const prev = String(body.prev || "").trim().slice(0, 600);
    const next = String(body.next || "").trim().slice(0, 600);
    if (!korean || !english || !studentAnswer) {
      return NextResponse.json({ error: "필수 항목이 누락되었습니다." }, { status: 400 });
    }
    // 영어 글자가 없는 답(한글·기호만)은 AI 없이 바로 오답
    if (!hasEnglish(studentAnswer)) {
      return NextResponse.json({
        score: 0,
        isCorrect: false,
        errors: [{ type: "뜻이 다름", wrong: studentAnswer.slice(0, 200), fix: english.slice(0, 200), note: NOT_ENGLISH_MSG }],
        corrected: english,
        explanation: NOT_ENGLISH_MSG,
      });
    }

    // 원문과 똑같으면 AI 없이 바로 정답
    if (norm(studentAnswer) === norm(english)) {
      return NextResponse.json({ score: 10, isCorrect: true, errors: [], corrected: english, explanation: "원문과 똑같이 정확하게 썼어요!" });
    }

    const settings = await getAiSettings();
    const lenient = settings.gradingMode === "lenient";

    const systemPrompt = `당신은 한국 고등학교 1학년 영어 영작을 채점하는 선생님입니다. 학생은 영어 지문의 한국어 번역을 보고 그 문장을 영어로 다시 썼습니다.

채점 기준:
- 원문(모범 답안)과 단어가 달라도, 한국어 뜻을 정확히 전달하고 문법적으로 맞으면 정답으로 인정하세요.
- 문법·어법 오류를 꼼꼼히 찾으세요: 관사(a/an/the 빠짐·잘못 씀), 시제, 수 일치(주어-동사, 단수/복수), 전치사, 어순, 철자, 단어 선택(뜻이 다르거나 어색한 단어), 빠진 내용(번역에 있는 내용을 빠뜨림), 문장 구조(관계사·분사·수동태 등 구조 오류).
${lenient
  ? "- 관대하게 채점: 뜻이 통하고 주요 문법이 맞으면 정답. 사소한 실수(대소문자, 문장부호, 사소한 철자 1개)는 errors에 적되 정답으로 처리하세요."
  : "- 엄격하게 채점: 문법·어법 오류가 하나라도 있으면 오답(isCorrect false). 대소문자·문장부호 실수는 errors에 '기타'로 적되 그것만으로는 오답 처리하지 마세요."}
- 점수(0~10): 10 = 완벽, 오류 개수와 심각도에 따라 감점. 뜻이 크게 다르면 3점 이하.
- errors의 type은 반드시 다음 중 하나: ${TRANSLATION_ERROR_TYPES.join(", ")}
- 오답(isCorrect false)이면 errors를 절대 비워 두지 마세요. 틀린 이유를 하나 이상 반드시 적으세요.
- 학생 답이 한국어 뜻과 크게 다르거나, 거의 비어 있거나, 상관없는 문장이면 type "뜻이 다름"으로 적고(wrong에는 학생 답 전체, fix에는 올바른 문장), 점수는 0~3점으로 주세요.
- wrong에는 학생 답에서 틀린 부분을 그대로(빠진 내용이면 빈 문자열), fix에는 고친 표현을 쓰세요.
- corrected에는 학생이 쓴 문장을 최소한으로 고친 올바른 문장을 쓰세요 (원문으로 통째로 바꾸지 말고 학생 문장을 살려서).

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{
  "score": 0~10 정수,
  "isCorrect": true 또는 false,
  "errors": [ { "type": "관사", "wrong": "틀린 부분", "fix": "고친 표현", "note": "짧은 한국어 설명" } ],
  "corrected": "고친 문장",
  "explanation": "전체 평가를 한국어로 1~2문장"
}`;
    const userPrompt = `${prev ? `(앞 문장 원문, 참고용) ${prev}\n` : ""}${next ? `(뒤 문장 원문, 참고용) ${next}\n` : ""}한국어 번역: ${korean}
원문(모범 답안): ${english}
학생 영작: ${quoteAnswer(studentAnswer)}`;

    const { data: fb, raw: rawText } = await callAIJson(systemPrompt, userPrompt + appealPrompt(body.appeal), { maxTokens: 1500 });
    if (!fb) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "채점 결과를 해석하지 못했습니다.", raw: rawText }, { status: 502 });
    }
    const errors = (Array.isArray(fb.errors) ? fb.errors : [])
      .slice(0, 12)
      .map((e) => ({
        type: normalizeErrorType(e?.type),
        wrong: String(e?.wrong || "").slice(0, 200),
        fix: String(e?.fix || "").slice(0, 200),
        note: String(e?.note || "").slice(0, 300),
      }));
    const score = toScore(fb.score);
    const isCorrect = toBool(fb.isCorrect);
    const corrected = typeof fb.corrected === "string" ? fb.corrected : "";
    // 오답인데 AI가 틀린 부분을 하나도 안 적은 경우: 요약에 빠지지 않도록 하나 채움
    if (!isCorrect && errors.length === 0) {
      errors.push({
        type: score <= 3 ? "뜻이 다름" : "기타",
        wrong: score <= 3 ? studentAnswer.slice(0, 200) : "",
        fix: (corrected || english).slice(0, 200),
        note: "",
      });
    }
    return NextResponse.json({
      score,
      isCorrect,
      errors,
      corrected,
      explanation: typeof fb.explanation === "string" ? fb.explanation : "",
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}
