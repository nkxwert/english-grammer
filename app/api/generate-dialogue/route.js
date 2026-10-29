import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

export const maxDuration = 60;

const SOURCES = ["dialogue", "passage", "none"];

// 지문 + W/M 대화문 빈칸 <조건> 영작 문제 만들기
export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;
  try {
    const body = await request.json();
    const passage = String(body.passage || "").trim().slice(0, 6000);
    const count = Math.max(1, Math.min(3, Math.round(Number(body.count) || 1)));
    const customInstruction = String(body.customInstruction || "").trim().slice(0, 500);
    if (!passage) return NextResponse.json({ error: "지문을 먼저 입력해 주세요." }, { status: 400 });

    const systemPrompt = `당신은 한국 고등학교 1학년 영어 내신 논술형(서술형) 문제를 만드는 선생님입니다.
유형: 영어 지문과, 그 지문 내용을 두고 W(여자)와 M(남자)이 나누는 대화문을 주고, 빈칸 (A), (B)…에 들어갈 말을 <조건>에 맞게 영작하게 합니다.

규칙:
- 대화문은 6~10줄, 한 줄에 "W: ..." 또는 "M: ..."로 시작. 지문의 핵심 내용을 자연스럽게 이야기하게 하세요.
- 빈칸은 문제마다 2~3개. 대부분 대화문 안에 (A)처럼 넣고, 필요하면 1개는 지문 안에 둘 수 있어요.
  - 대화문 빈칸: dialogue 텍스트 안에 바로 "(A)"를 쓰세요.
  - 지문 빈칸: passageTarget에 지문에서 빈칸으로 바꿀 부분을 원문 그대로(정확히 같은 글자) 적으세요. 대화문 빈칸이면 passageTarget은 빈 문자열.
- 빈칸마다 조건:
  - source: "dialogue"(대화문에 있는 단어만), "passage"(지문에 있는 단어만), "none"(제한 없음) 중 하나
  - allowInflection: 어형 변화 허용 여부 (true/false)
  - minWords, maxWords: 단어 수 (없으면 null)
  - startsWith: 첫 단어 지정 (없으면 "")
  - wordBank: <보기> 단어 목록 (없으면 []), wordBankRequireAll: 보기 단어를 모두 써야 하면 true
  - conditions: 그 밖의 조건 문장 목록 (예: "관계대명사를 사용할 것"), 없으면 []
  - answer: 모범 답안 (조건을 모두 지킨 답)
- 정답이 하나로 정해지도록 문맥과 조건을 충분히 주세요.

반드시 아래 JSON 형식으로만 응답하세요. 다른 텍스트 없이:
{ "questions": [ { "dialogue": "W: ...\\nM: ... (A) ...", "blanks": [ { "marker": "A", "passageTarget": "", "answer": "...", "source": "dialogue", "allowInflection": true, "minWords": 5, "maxWords": 7, "startsWith": "", "wordBank": [], "wordBankRequireAll": false, "conditions": [] } ] } ] }`;
    const userPrompt = `${customInstruction ? `선생님 요청사항: ${customInstruction}\n\n` : ""}만들 문제 수: ${count}개

지문:
${passage}`;

    const rawText = await callAI(systemPrompt, userPrompt, { purpose: "generate", maxTokens: 2000 * count + 400 });
    const data = parseAiJson(rawText);
    const list = Array.isArray(data?.questions) ? data.questions : null;
    if (!list) {
      console.error("JSON parse failed:", rawText);
      return NextResponse.json({ error: "생성 결과를 해석하지 못했습니다.", raw: rawText }, { status: 502 });
    }
    const questions = list
      .map((q) => {
        let qPassage = passage;
        const blanks = [];
        for (const b of Array.isArray(q?.blanks) ? q.blanks : []) {
          const marker = String(b?.marker || "").replace(/[^A-Z]/g, "").slice(0, 1);
          if (!marker) continue;
          const target = String(b?.passageTarget || "").trim();
          // 지문 빈칸: 원문에서 그 부분을 (A)로 바꿈 (못 찾으면 그 빈칸은 버림)
          if (target) {
            const at = qPassage.indexOf(target);
            if (at < 0) continue;
            qPassage = qPassage.slice(0, at) + `(${marker})` + qPassage.slice(at + target.length);
          }
          blanks.push({
            marker,
            answer: String(b?.answer || ""),
            source: SOURCES.includes(b?.source) ? b.source : "none",
            allowInflection: b?.allowInflection !== false,
            minWords: Number(b?.minWords) > 0 ? Math.round(Number(b.minWords)) : "",
            maxWords: Number(b?.maxWords) > 0 ? Math.round(Number(b.maxWords)) : "",
            startsWith: String(b?.startsWith || ""),
            wordBank: (Array.isArray(b?.wordBank) ? b.wordBank : []).map((w) => String(w).trim()).filter(Boolean),
            wordBankRequireAll: b?.wordBankRequireAll === true,
            conditions: (Array.isArray(b?.conditions) ? b.conditions : []).map((c) => String(c).trim()).filter(Boolean),
          });
        }
        return { passage: qPassage, dialogue: String(q?.dialogue || "").trim(), blanks };
      })
      .filter((q) => q.dialogue && q.blanks.length);
    return NextResponse.json({ questions });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "서버 오류가 발생했습니다.", detail: err.message || String(err) }, { status: 500 });
  }
}
