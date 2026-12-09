import { callAI } from "@/lib/aiClient";
import { parseAiJson } from "@/lib/aiJson";

const RETRY_NOTE = `

[다시 요청] 방금 답이 정해진 JSON 형식이 아니었어요. 학생 답(<<< >>> 사이)이 짧거나 이상하거나 문제와 상관없어도 그대로 채점해서, 설명 문장 없이 JSON 하나만 답하세요.`;

// 채점용 AI 호출: 답이 JSON이 아니면 한 번 더 요청 → { data(없으면 null), raw }
export async function callAIJson(systemPrompt, userPrompt, options) {
  let raw = await callAI(systemPrompt, userPrompt, options);
  let data = parseAiJson(raw);
  if (data) return { data, raw };
  console.warn("AI 답이 JSON이 아니어서 다시 요청:", String(raw).slice(0, 200));
  raw = await callAI(systemPrompt, userPrompt + RETRY_NOTE, options);
  data = parseAiJson(raw);
  return { data, raw };
}
