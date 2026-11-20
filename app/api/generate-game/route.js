import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

export const maxDuration = 60;

// 난이도별 문장 기준 (고1 학생 기준)
const LEVEL_GUIDE = {
  easy: `난이도 "하": 중학교~고1 초반 수준. 6~9단어 정도의 짧은 문장. 쉬운 어휘. 기본 시제, 조동사, to부정사·동명사 기본, 간단한 수동태 정도.`,
  mid: `난이도 "중": 고1 교과서 본문 수준. 9~13단어 정도. 관계대명사, 현재완료, 수동태, 분사의 한정적 용법, 비교 구문, 명사절 접속사 등.`,
  hard: `난이도 "상": 고1 상위권·모의고사 수준. 12~18단어 정도. 분사구문, 가정법 과거/과거완료, 관계부사, 강조 구문, 도치, 계속적 용법, 조동사+have p.p. 등.`,
};

function clean(s, n) {
  return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
}

export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const body = await request.json();
    const type = body.type === "grammar" || body.type === "battle" ? body.type : "speed";
    if (type === "battle") return generateBattle(body);
    const level = LEVEL_GUIDE[body.level] ? body.level : "mid";
    const count = Math.max(1, Math.min(20, Math.round(Number(body.count) || 10)));
    const topic = clean(body.topic, 200);
    const passage = String(body.passage || "").trim().slice(0, 6000);
    const customInstruction = clean(body.customInstruction, 500);

    const source = passage
      ? `아래 영어 지문의 내용·어휘·문법을 바탕으로 문장을 만드세요. 지문 문장을 그대로 써도 되고, 학생 수준에 맞게 조금 바꿔도 됩니다.`
      : `주제${topic ? `(${topic})` : "(학교생활, 일상, 환경, 과학, 진로 등 고등학생에게 친숙한 것)"}에 맞는 문장을 새로 만드세요.`;

    const systemPrompt =
      type === "speed"
        ? `당신은 한국 고등학교 1학년 영어 선생님입니다. 학생들이 한국어 문장을 몇 초 동안 보고 기억해서 빠르게 영어로 쓰는 "스피드 영작" 게임 문제를 만듭니다.

${LEVEL_GUIDE[level]}
${source}

규칙:
- 문제 ${count}개. 서로 다른 문법·표현이 골고루 나오게.
- korean: 자연스러운 한국어 한 문장. 학생이 보고 정답 영어 문장을 떠올릴 수 있도록 내용과 구조가 드러나게 (어색한 직역은 피함).
- answer: 정답 영어 한 문장. 한국어 문장과 뜻이 정확히 맞아야 함.
- alternatives: 뜻과 문법이 맞는 다른 정답 영어 문장 0~2개 (어순·표현이 다른 것. 없으면 빈 배열).
- 고유명사·숫자는 되도록 피하세요 (기억력 게임이 아니라 영작 연습).

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "items": [ { "korean": "...", "answer": "...", "alternatives": ["..."] } ] }`
        : `당신은 한국 고등학교 1학년 영어 선생님입니다. 영어 문장 하나와 문법 카드 4장을 보여 주고, 그 문장에 쓰인 문법을 고르는 "문법 카드" 게임 문제를 만듭니다.

${LEVEL_GUIDE[level]}
${source}

규칙:
- 문제 ${count}개. 정답 문법이 골고루 나오게.
- sentence: 영어 한 문장.
- korean: 그 문장의 한국어 해석.
- highlight: 정답 문법이 드러나는 부분 (sentence 안에 글자 그대로 있는 2~6단어).
- answer: 그 문장에서 핵심으로 쓰인 문법 이름. 학교 문법 용어로 짧게 (예: "현재완료 (계속)", "관계대명사 which (계속적 용법)", "to부정사 (형용사적 용법)", "분사구문 (이유)", "가정법 과거").
- wrongs: 오답 카드 3개. 비슷해 보여서 헷갈리지만 이 문장에는 **쓰이지 않은** 문법이어야 함 (예: 정답이 "현재완료 (계속)"이면 "과거완료", "현재완료 (경험)", "현재진행형"). 문장 안에 실제로 들어 있는 다른 문법은 오답으로 쓰지 마세요.
- explanation: 왜 정답인지 한국어 1~2문장 (어느 부분이 어떤 형태라서 그 문법인지).

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "items": [ { "sentence": "...", "korean": "...", "highlight": "...", "answer": "...", "wrongs": ["...", "...", "..."], "explanation": "..." } ] }`;

    const userPrompt = [
      customInstruction && `선생님 요청사항: ${customInstruction}`,
      passage && `영어 지문:\n${passage}`,
      `문제 ${count}개를 만들어 주세요.`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 6000 });
    const data = parseAiJson(rawText);
    const list = Array.isArray(data?.items) ? data.items : null;
    if (!list) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "AI 응답을 해석하지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
    }

    const items =
      type === "speed"
        ? list
            .map((it) => ({
              korean: clean(it?.korean, 300),
              answer: clean(it?.answer, 300),
              alternatives: (Array.isArray(it?.alternatives) ? it.alternatives : [])
                .map((s) => clean(s, 300))
                .filter(Boolean)
                .slice(0, 3),
            }))
            .filter((it) => it.korean && it.answer)
        : list
            .map((it) => {
              const sentence = clean(it?.sentence, 300);
              const highlight = clean(it?.highlight, 100);
              const answer = clean(it?.answer, 60);
              const wrongs = [...new Set((Array.isArray(it?.wrongs) ? it.wrongs : []).map((s) => clean(s, 60)))]
                .filter((w) => w && w !== answer)
                .slice(0, 3);
              return {
                sentence,
                korean: clean(it?.korean, 300),
                highlight: highlight && sentence.includes(highlight) ? highlight : "",
                answer,
                wrongs,
                explanation: clean(it?.explanation, 400),
              };
            })
            .filter((it) => it.sentence && it.answer && it.wrongs.length >= 2);

    if (!items.length) return NextResponse.json({ error: "만들어진 문제가 없습니다. 다시 시도해 주세요." }, { status: 502 });
    return NextResponse.json({ items });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}

const KIND_RULES = {
  speed: `"speed" (스피드 영작): 한국어 문장을 몇 초 보고 기억해서 영어로 쓰기.
  { "kind": "speed", "korean": "자연스러운 한국어 한 문장 (영어 정답의 내용·구조가 드러나게)", "answer": "정답 영어 한 문장", "alternatives": ["뜻과 문법이 맞는 다른 정답 (0~2개)"] }
  - 고유명사·숫자는 되도록 피함.`,
  card: `"card" (문법 카드): 영어 문장 하나에 쓰인 핵심 문법을 카드 4장 중 고르기.
  { "kind": "card", "sentence": "영어 문장", "korean": "해석", "highlight": "문법이 드러나는 부분(문장 속 글자 그대로 2~6단어)", "answer": "정답 문법 이름(학교 문법 용어, 짧게. 예: 현재완료 (계속), 관계대명사 which (계속적 용법), 분사구문 (이유))", "wrongs": ["오답1", "오답2", "오답3"], "explanation": "왜 정답인지 1~2문장" }
  - wrongs는 헷갈리지만 이 문장에는 쓰이지 않은 문법이어야 함.`,
  error: `"error" (틀린 곳 고르기): 문장 속 밑줄 4개 중 어법상 틀린 것 1개 고르기.
  { "kind": "error", "sentence": "밑줄 부분을 [[ ]]로 감싼 영어 문장 (예: She [[has lived]] here [[since]] she [[were]] [[a child]].)", "wrongIndex": 틀린 밑줄 번호(0부터), "fix": "틀린 밑줄의 바른 표현", "korean": "바르게 고친 문장의 해석", "explanation": "왜 틀렸는지 1~2문장" }
  - 밑줄은 정확히 4개. 틀린 것은 딱 1개이고 나머지 3개는 확실히 맞아야 함. 틀린 밑줄은 시험에 잘 나오는 어법 실수(수 일치, 시제, 능동/수동, 관계사, 분사, to부정사/동명사 등).`,
  blank: `"blank" (빈칸 채우기): 문장 속 빈칸 하나에 알맞은 말을 직접 쓰기.
  { "kind": "blank", "sentence": "빈칸을 ___ (밑줄 3개)로 표시한 영어 문장", "answers": ["정답", "다른 정답(있으면)"], "hint": "짧은 힌트 (예: 동사 live를 알맞은 형태로 / 관계사 한 단어)", "korean": "문장 해석", "explanation": "정답 이유 1~2문장" }
  - 빈칸은 1개, 정답은 1~3단어. 힌트를 보면 답이 하나로 정해져야 함.`,
};

async function generateBattle(body) {
  const level = LEVEL_GUIDE[body.level] ? body.level : "mid";
  const kinds = (Array.isArray(body.kinds) ? body.kinds : []).filter((k) => KIND_RULES[k]);
  if (!kinds.length) return NextResponse.json({ error: "문제 종류를 하나 이상 골라 주세요." }, { status: 400 });
  const count = Math.max(1, Math.min(20, Math.round(Number(body.count) || 10)));
  const topic = clean(body.topic, 200);
  const passage = String(body.passage || "").trim().slice(0, 6000);
  const customInstruction = clean(body.customInstruction, 500);

  const systemPrompt = `당신은 한국 고등학교 1학년 영어 선생님입니다. 학생이 AI 봇과 번갈아 푸는 "문법 배틀" 게임의 문법 퀴즈를 만듭니다.

${LEVEL_GUIDE[level]}
${passage ? "아래 영어 지문의 내용·어휘·문법을 바탕으로 문장을 만드세요." : `주제${topic ? `(${topic})` : "(학교생활, 일상, 환경, 과학, 진로 등)"}에 맞는 문장을 새로 만드세요.`}

문제 종류 (아래 종류를 골고루 섞어서, 종류마다 비슷한 개수로):
${kinds.map((k) => KIND_RULES[k]).join("\n\n")}

규칙:
- 문제 ${count}개. 서로 다른 문법이 골고루 나오게. 정답이 확실해야 함.

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "items": [ ...위 형식의 문제들... ] }`;
  const userPrompt = [customInstruction && `선생님 요청사항: ${customInstruction}`, passage && `영어 지문:\n${passage}`, `문제 ${count}개를 만들어 주세요.`]
    .filter(Boolean)
    .join("\n\n");

  try {
    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 7000 });
    const data = parseAiJson(rawText);
    const list = Array.isArray(data?.items) ? data.items : null;
    if (!list) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "AI 응답을 해석하지 못했습니다. 다시 시도해 주세요." }, { status: 502 });
    }
    const items = list.map((it) => cleanQuiz(it, level)).filter((it) => it && kinds.includes(it.kind));
    if (!items.length) return NextResponse.json({ error: "만들어진 문제가 없습니다. 다시 시도해 주세요." }, { status: 502 });
    return NextResponse.json({ items });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}

// AI가 만든 문제 하나 검사·정리 (형식이 틀리면 null)
function cleanQuiz(it, level) {
  const kind = it?.kind;
  if (kind === "speed") {
    const korean = clean(it?.korean, 300);
    const answer = clean(it?.answer, 300);
    if (!korean || !answer) return null;
    const alternatives = (Array.isArray(it?.alternatives) ? it.alternatives : []).map((s) => clean(s, 300)).filter(Boolean).slice(0, 3);
    return { kind, level, sentence: "", korean, answer, alternatives, explanation: clean(it?.explanation, 400) };
  }
  const sentence = clean(it?.sentence, 300);
  const base = { kind, level, sentence, korean: clean(it?.korean, 300), explanation: clean(it?.explanation, 400) };
  if (!sentence) return null;
  if (kind === "error") {
    const marks = sentence.match(/\[\[(.+?)\]\]/g) || [];
    const wrongIndex = Math.round(Number(it?.wrongIndex));
    const fix = clean(it?.fix, 100);
    if (marks.length < 3 || marks.length > 5 || !(wrongIndex >= 0 && wrongIndex < marks.length) || !fix) return null;
    if (marks[wrongIndex].slice(2, -2).trim().toLowerCase() === fix.toLowerCase()) return null;
    return { ...base, wrongIndex, fix };
  }
  if (kind === "blank") {
    const blanks = sentence.match(/_{2,}/g) || [];
    const answers = (Array.isArray(it?.answers) ? it.answers : []).map((s) => clean(s, 60)).filter(Boolean).slice(0, 4);
    if (blanks.length !== 1 || !answers.length) return null;
    return { ...base, sentence: sentence.replace(/_{2,}/, "___"), answers, hint: clean(it?.hint, 100) };
  }
  if (kind === "card") {
    const answer = clean(it?.answer, 60);
    const highlight = clean(it?.highlight, 100);
    const wrongs = [...new Set((Array.isArray(it?.wrongs) ? it.wrongs : []).map((s) => clean(s, 60)))].filter((w) => w && w !== answer).slice(0, 3);
    if (!answer || wrongs.length < 2) return null;
    return { ...base, highlight: highlight && sentence.includes(highlight) ? highlight : "", answer, wrongs };
  }
  return null;
}
