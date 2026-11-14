import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/serverAuth";
import { anthropicAuth, federationConfigured } from "@/lib/anthropicAuth";

export const maxDuration = 30;

// 관리자 설정 > "AI 연결 확인": 지금 Claude API에 어떤 방법으로 로그인되는지 실제로 확인
// (페더레이션이면 새로 출입증을 받아 보고, 모델 목록을 1개만 불러 봄 — AI 요금은 들지 않음)
export async function POST(request) {
  const blocked = await requireAdmin(request);
  if (blocked) return blocked;

  const result = { federationConfigured: federationConfigured(), apiKeyConfigured: !!process.env.ANTHROPIC_API_KEY };
  let auth;
  try {
    auth = await anthropicAuth({ force: true });
  } catch (err) {
    return NextResponse.json({ ...result, ok: false, step: "login", message: err.message });
  }
  result.mode = auth.mode;
  if (auth.federationError) result.federationError = auth.federationError.message;

  try {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=1", {
      headers: { ...auth.headers, "anthropic-version": "2023-06-01" },
    });
    const text = await res.text();
    result.ok = res.ok;
    result.status = res.status;
    if (!res.ok) result.message = text.slice(0, 400);
  } catch (err) {
    result.ok = false;
    result.step = "request";
    result.message = err.message;
  }
  return NextResponse.json(result);
}
