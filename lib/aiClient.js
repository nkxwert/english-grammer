// /api/grade 와 /api/generate-questions, /api/suggest-base-form 라우트가
// 공통으로 쓰는 AI 호출 함수. 어떤 제공자(Anthropic/Gemini)를 쓸지는
// 1) Firestore settings/ai 문서의 provider 값을 최우선으로 보고,
// 2) 없으면(관리자가 아직 안 정했으면) .env.local의 AI_PROVIDER 값을 따릅니다.
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

export async function getAiSettings() {
  try {
    const snap = await getDoc(doc(db, "settings", "ai"));
    if (snap.exists()) return snap.data();
  } catch (err) {
    console.error("AI 설정을 불러오지 못해 기본값을 사용합니다:", err);
  }
  return {};
}

export async function callAI(systemPrompt, userPrompt, options = {}) {
  const { maxTokens = 500, cacheSystem = false } = options;
  const settings = await getAiSettings();

  const provider = settings.provider || (process.env.AI_PROVIDER === "gemini" ? "gemini" : "anthropic");

  if (provider === "gemini") {
    return callGemini(systemPrompt, userPrompt, maxTokens, settings);
  }
  return callAnthropic(systemPrompt, userPrompt, maxTokens, cacheSystem);
}

// 문법 채점처럼 정답 범위가 뚜렷한 작업은 Haiku 4.5로도 충분한 품질이 나오고,
// Sonnet 5 대비 입력 1/2, 출력 1/2 가격입니다. 품질을 더 높이고 싶으면
// "claude-haiku-4-5-20251001" 대신 "claude-sonnet-5"로 바꾸세요.
async function callAnthropic(systemPrompt, userPrompt, maxTokens, cacheSystem) {
  const MODEL = "claude-haiku-4-5-20251001";

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      // 채점 시스템 프롬프트처럼 매 요청 내용이 같을 때만 캐싱 대상으로 표시합니다.
      // 같은 5분 이내에 들어오는 요청은 이 부분 입력 비용이 약 90% 절감됩니다.
      system: cacheSystem
        ? [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }]
        : systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Anthropic API error (${response.status}): ${errText}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  return data.content?.find((b) => b.type === "text")?.text || "";
}

// 테스트/개발 단계에서 비용 없이 써보고 싶을 때용 (GEMINI_API_KEY 필요).
// Google AI Studio(aistudio.google.com)에서 무료로 키를 발급받을 수 있지만,
// 분당/일일 요청 수 제한이 있고 정식 서비스용은 아닙니다.
async function callGemini(systemPrompt, userPrompt, maxTokens, settings) {
  const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          // JSON 형식으로만 응답하도록 강제 (코드블록 등 불필요한 텍스트 방지)
          responseMimeType: "application/json",
          maxOutputTokens: maxTokens,
          // Gemini 2.5 계열은 기본적으로 "생각(thinking)" 토큰을 먼저 쓰는데,
          // 이 토큰도 maxOutputTokens 안에서 차감돼서 실제 답변이 중간에 잘리는
          // 경우가 있었습니다. 관리자 화면의 "AI 생각(thinking) 기능" 토글이
          // 꺼져 있으면(기본값) thinkingBudget을 0으로 보내 이 문제를 막습니다.
          // 켜면 이 필드를 아예 보내지 않아 Gemini 기본 동작(생각 사용)을 따릅니다.
          ...(settings.enableThinking ? {} : { thinkingConfig: { thinkingBudget: 0 } }),
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Gemini API error (${response.status}): ${errText}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}
