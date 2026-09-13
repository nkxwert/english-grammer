// /api/grade 와 /api/generate-questions 라우트가 공통으로 쓰는 AI 호출 함수.
// .env.local의 AI_PROVIDER 값(anthropic 기본 / gemini)에 따라 자동으로 분기합니다.

export async function callAI(systemPrompt, userPrompt, options = {}) {
  const { maxTokens = 500, cacheSystem = false } = options;

  if (process.env.AI_PROVIDER === "gemini") {
    return callGemini(systemPrompt, userPrompt, maxTokens);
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

// 테스트/개발 단계에서 비용 없이 써보고 싶을 때용 (.env.local에 AI_PROVIDER=gemini,
// GEMINI_API_KEY 설정). Google AI Studio(aistudio.google.com)에서 무료로 키를
// 발급받을 수 있지만, 분당/일일 요청 수 제한이 있고 정식 서비스용은 아닙니다.
async function callGemini(systemPrompt, userPrompt, maxTokens) {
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
        // JSON 형식으로만 응답하도록 강제 (코드블록 등 불필요한 텍스트 방지)
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: maxTokens },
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
