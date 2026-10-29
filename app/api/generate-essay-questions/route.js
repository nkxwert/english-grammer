import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

// Vercel 서버리스 함수의 기본 실행 제한은 10초라서, 지문이 여러 개고 문제
// 개수가 많으면 AI 응답이 그보다 오래 걸려 502(Bad Gateway)로 끊겼습니다.
// Hobby 플랜에서 지정 가능한 최대치인 60초로 늘려서 이 문제를 줄입니다.
export const maxDuration = 60;

export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const { passages, summaryCount, findWordCount, conditionCount, customInstruction } = await request.json();

    const cleanPassages = Array.isArray(passages)
      ? passages.map((p) => String(p || "").trim()).filter(Boolean).slice(0, 5)
      : [];

    if (cleanPassages.length === 0) {
      return NextResponse.json({ error: "지문이 최소 1개 필요합니다." }, { status: 400 });
    }

    const sCount = Math.max(0, Math.min(5, Math.round(Number(summaryCount) || 0)));
    const fCount = Math.max(0, Math.min(10, Math.round(Number(findWordCount) || 0)));
    const cCount = Math.max(0, Math.min(10, Math.round(Number(conditionCount) || 0)));

    if (sCount + fCount + cCount === 0) {
      return NextResponse.json({ error: "최소 한 유형은 1개 이상이어야 합니다." }, { status: 400 });
    }

    const systemPrompt = `당신은 한국 고등학교 영어 논술형(서술형) 내신 시험 문제를 만드는 선생님입니다.
실제 고등학교 내신 논술형 문제의 관행을 따라 아래 세 가지 유형을 지정된 개수만큼 만드세요.

여러 개의 지문이 주어집니다. 반드시 문제를 서로 다른 지문에 최대한 고르게 분산해서
만드세요 (같은 지문에 문제가 몰리면 학생이 그 지문 하나만 봐도 다른 문제의 답을
유추할 수 있게 되어 시험으로서 의미가 없어집니다). 지문 개수보다 문제 개수가 많다면
그때만 한 지문에 문제가 2개 이상 배정되도록 하세요. 각 문제의 passage(또는 before/after)
필드에는 그 문제가 실제로 사용한 지문의 내용을 그대로 넣으세요 (지문을 섞지 마세요).

공통 원칙 (실제 내신 논술형 문제의 특징):
- 조건은 막연하지 않고 구체적이어야 합니다: 단어 수 제한("5단어 이내로 작성"), 반드시
  포함해야 할 단어/어구 지정, 특정 문법 구조 지정(가정법 과거/과거완료, 가주어 it과
  진주어 that, it~that 강조구문, 원급/비교급/배수 비교 구문, to부정사, 관계사, 분사구문
  중 본문 내용에 어울리는 것 하나를 골라서) 등을 실제로 넣으세요.
- 학생이 스스로 어휘를 창작하게 두기보다, 본문에 있는 단어/표현을 찾아 쓰거나
  약간 변형해서 쓰게 하는 것이 원칙입니다 (완전히 새로운 단어를 요구하지 마세요).
- 특정 문법 구조(가정법, 강조구문, 비교구문 등)를 요구하는 조건에는, 학생이 어순을
  스스로 다 창작하지 않도록 "보기(wordBank)"에 필요한 단어/어구를 3~6개 정도
  제시하세요 (실제 시험에서 흔한 방식). 단순 어휘 채우기(패러프레이즈)에는 보기가
  없어도 됩니다 — 필요할 때만 넣으세요.

1. "summary" (요약문/대화문 빈칸): 지문 하나를 골라, 그 내용을 재구성한 짧은
   글(요약문이거나, 본문 내용을 언급하는 대화문 형식도 가능)을 만들고, 핵심 표현
   1~3곳을 (A), (B), (C)로 표시하세요. 각 빈칸은 본문의 표현을 그대로 찾거나
   형태를 바꿔서 채우는 것이 기본이며, 그중 하나 정도는 비교/배수 표현처럼
   <보기> 단어를 배열해서 완성하는 유형으로 만들어도 좋습니다.
   중요: "summary" 필드의 빈칸은 반드시 (A), (B), (C) 형태로만 표시하세요.
   "_____"나 "____" 같은 밑줄 표시는 절대 쓰지 마세요.
   나쁜 예: "Mosquitoes locate their victims by detecting _____, sweat chemicals"
   좋은 예: "Mosquitoes locate their victims by detecting (A), sweat chemicals"
   그리고 "blanks" 배열에 적은 marker(예: "A")는 "summary" 텍스트 안에 실제로
   "(A)" 형태로 등장해야 합니다. blanks에는 있는데 텍스트에는 없는 marker를
   만들지 마세요.
   각 항목: { "passage": "사용한 지문 전문 그대로", "layout": "paragraph" 또는 "table",
   "summary": "요약문/대화문/표 내용 (빈칸은 반드시 (A)(B)(C)로 표시, 밑줄 금지)",
   "blanks": [ { "marker": "A", "answer": "그 빈칸의 모범 답안", "conditions": ["조건1"],
   "wordBank": ["필요한 경우만"], "wordBankRequireAll": true/false,
   "minWords": 숫자, "maxWords": 숫자, "startsWith": "첫 단어", "korean": "우리말",
   "answerLine": true/false } ] }
   빈칸 개수는 문제당 1~6개. 아래 선택 필드는 필요할 때만 넣으세요.

   실제 내신 논술형에 자주 나오는 변형 (요약문 문제가 여러 개면 문단형만 반복하지
   말고 아래 형태도 섞어서 만드세요):
   - 표 정리형: layout을 "table"로 하고, summary를 줄마다 "항목명 | 내용" 형식으로
     쓰세요. '|' 없이 쓴 첫 줄은 표 제목이 됩니다. 같은 칸 안에서 줄을 바꾸려면
     다음 줄을 ">"로 시작하세요. 빈칸 (A)(B)는 내용 칸 안에 넣으세요.
     예: "Banksy's New Work\\n장소 | Port Talbot\\n제작 동기 | at the request of a resident\\n묘사 | It depicts a child whose (A) is open to snowflakes."
   - 단어 수·첫 단어 조건: "1단어로", "2~3단어", "13단어 이내", "첫 단어는 they"처럼
     딱 떨어지는 조건은 conditions 문장에 쓰지 말고 minWords/maxWords/startsWith
     필드에 숫자·문자로만 넣으세요 (조건 박스에 자동으로 표시되고, 채점 때 프로그램이
     정확히 검사합니다). "지문에서 찾아 쓸 것", "어형 변화 가능" 같은 나머지 조건만
     conditions에 쓰세요.
   - 보기 표현을 모두 쓰는 유형: wordBank에 표현들을 넣고 wordBankRequireAll을 true로
     하면 "보기를 모두, 있는 그대로 한 번씩 써야 함"으로 검사됩니다.
   - 밑줄 친 우리말 영작형: 지문의 한 구절을 우리말로 바꿔서 korean에 넣고,
     summary 텍스트에는 그 자리에 (A)만 두세요. answerLine을 true로 하면 답을
     아래 별도 줄에 쓰게 됩니다 (긴 문장일 때 사용).

2. "findword" (본문에서 찾아 쓰기): 지문 하나를 골라, 그 안의 한 단어를 빈칸으로
   만들되, 그 단어와 같은 단어(형태가 달라도 됨, 예: 단수/복수, 시제)가 그 지문의
   다른 부분에도 반드시 등장해야 합니다. 그래야 학생이 지문에서 그 단어를
   "찾아서" 쓸 수 있습니다.
   각 항목: { "passage": "사용한 지문 그대로", "targetWord": "빈칸으로 만들 단어(지문에
   등장하는 형태 그대로)" }
   중요: targetWord와 같은 단어(어근)가 그 passage 안에 최소 2번 이상 나와야 합니다.

3. "condition" (조건부 영작): 지문 하나를 골라, 그 안의 한 문장(또는 구)을 한국어로
   번역하고, 나머지 앞뒤 문장은 영어 그대로 유지하세요. 조건에는 반드시 특정 문법
   구조를 하나 지정하세요(가정법 과거/과거완료, 가주어-진주어 it~that, it~that
   강조구문, 원급/비교급/배수 비교 구문 중 문맥에 자연스러운 것). 그 문법 구조를
   만드는 데 필요한 단어/어구를 wordBank에 3~6개 담고, "wordBank에 주어진 것을
   모두 한 번씩 사용할 것"을 조건에 포함하세요.
   각 항목: { "before": "사용한 지문에서 빈칸 앞 부분", "korean": "빈칸 부분의 한국어 번역",
   "wordBank": ["필요한 단어/어구들"], "answer": "그 부분의 모범 영어 답안",
   "conditions": ["조건1(문법 구조 지정)", "조건2(wordBank 모두 사용)"], "after": "사용한 지문에서 빈칸 뒤 부분" }

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트, 설명, 코드블록 없이:
{
  "summary": [ ... ],
  "findword": [ ... ],
  "condition": [ ... ]
}
summary는 정확히 ${sCount}개, findword는 정확히 ${fCount}개, condition은 정확히
${cCount}개 만드세요. 개수가 0인 유형은 빈 배열 []로 응답하세요.`;

    const passagesText = cleanPassages
      .map((p, i) => `지문 ${i + 1}:\n${p}`)
      .join("\n\n");

    const extra = typeof customInstruction === "string" ? customInstruction.trim().slice(0, 1000) : "";
    const extraBlock = extra
      ? `\n\n[출제자의 추가 요청사항 - 문제 선정/난이도/초점에 반영하되, 위에서 정한 JSON 형식과 개수 규칙, (A) 표시 규칙은 반드시 지키세요]\n${extra}`
      : "";

    const userPrompt = `${passagesText}\n\nsummary ${sCount}개, findword ${fCount}개, condition ${cCount}개 (지문 ${cleanPassages.length}개에 최대한 고르게 분산)${extraBlock}`;

    const totalCount = sCount + fCount + cCount;

    // 각 문제 항목이 사용한 지문의 내용을 그대로 다시 포함하기 때문에(passage나
    // before+after), 지문이 길면 항목당 필요한 토큰도 비례해서 늘어납니다.
    // 문항 개수만 보고 예산을 잡으면 지문이 길 때 응답이 중간에 잘려서
    // JSON 파싱에 실패하므로, 지문의 평균 길이를 반영해서 예산을 계산합니다.
    const avgPassageChars =
      cleanPassages.reduce((sum, p) => sum + p.length, 0) / cleanPassages.length;
    const avgPassageTokens = Math.ceil(avgPassageChars / 3); // 대략적인 글자→토큰 환산
    const perItemTokens = avgPassageTokens + 250; // 조건/보기/빈칸 등 부가 필드 몫
    const maxTokens = Math.min(8000, totalCount * perItemTokens + 600);

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens });

    const parsed = parseAiJson(rawText);
    if (!parsed) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json(
        {
          error: "생성 결과를 해석하지 못했습니다. 문제 개수를 줄여서 다시 시도해보세요.",
          raw: String(rawText || "").slice(-500),
        },
        { status: 502 }
      );
    }

    // 정규식 특수문자 이스케이프 (마커/단어를 정규식에 안전하게 넣기 위함)
    function escapeRegExp(s) {
      return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    // summary: blanks에 적힌 marker가 실제로 summary 텍스트 안에 "(A)" 형태로
    // 있는지 확인합니다. AI가 가끔 blanks 데이터는 정상으로 만들어놓고 정작
    // summary 텍스트에는 "_____" 같은 밑줄을 써서, 화면에서 빈칸으로 안 바뀌고
    // 밑줄이 그대로 노출되는 문제가 있었습니다.
    const toLimit = (v) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) && n > 0 && n <= 60 ? n : null;
    };
    const summary = Array.isArray(parsed.summary)
      ? parsed.summary
          .filter((it) => it && it.passage && it.summary && Array.isArray(it.blanks) && it.blanks.length > 0)
          .map((it) => {
            const summaryText = String(it.summary).trim();
            const validBlanks = it.blanks
              .filter((b) => b && b.marker && b.answer)
              .map((b) => ({
                // "(A)", " a " 처럼 와도 대문자 한 글자로 정리합니다.
                marker: (String(b.marker).toUpperCase().match(/[A-Z]/) || [""])[0],
                answer: String(b.answer).trim(),
                conditions: Array.isArray(b.conditions)
                  ? b.conditions.map((c) => String(c).trim()).filter(Boolean)
                  : [],
                wordBank: Array.isArray(b.wordBank)
                  ? b.wordBank.map((w) => String(w).trim()).filter(Boolean)
                  : [],
                wordBankRequireAll: b.wordBankRequireAll === true,
                minWords: toLimit(b.minWords),
                maxWords: toLimit(b.maxWords),
                startsWith: typeof b.startsWith === "string" ? b.startsWith.trim() : "",
                korean: typeof b.korean === "string" ? b.korean.trim() : "",
                answerLine: b.answerLine === true,
              }))
              .filter((b) => b.marker && new RegExp(`\\(${escapeRegExp(b.marker)}\\)`).test(summaryText))
              // 같은 마커가 두 번 오면 첫 번째만 사용
              .filter((b, i, arr) => arr.findIndex((x) => x.marker === b.marker) === i);
            return {
              passage: String(it.passage).trim(),
              layout: it.layout === "table" ? "table" : "paragraph",
              summary: summaryText,
              blanks: validBlanks,
            };
          })
          .filter((it) => it.blanks.length > 0)
      : [];
    const findword = Array.isArray(parsed.findword)
      ? parsed.findword
          .filter((it) => it && it.passage && it.targetWord)
          .map((it) => ({ passage: String(it.passage).trim(), targetWord: String(it.targetWord).trim() }))
          .filter((it) => {
            const matches = it.passage.match(new RegExp(`\\b${escapeRegExp(it.targetWord)}\\b`, "gi"));
            return matches && matches.length >= 2;
          })
      : [];

    const condition = Array.isArray(parsed.condition)
      ? parsed.condition
          .filter((it) => it && it.korean && it.answer)
          .map((it) => ({
            before: it.before ? String(it.before).trim() : "",
            korean: String(it.korean).trim(),
            wordBank: Array.isArray(it.wordBank)
              ? it.wordBank.map((w) => String(w).trim()).filter(Boolean)
              : [],
            answer: String(it.answer).trim(),
            conditions: Array.isArray(it.conditions)
              ? it.conditions.map((c) => String(c).trim()).filter(Boolean)
              : [],
            after: it.after ? String(it.after).trim() : "",
          }))
      : [];

    return NextResponse.json({ summary, findword, condition });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "서버 오류가 발생했습니다.", detail: err.message || String(err) },
      { status: 500 }
    );
  }
}
