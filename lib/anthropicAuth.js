// Claude API에 로그인하는 방법 (서버에서만 사용)
// 1) 워크로드 아이덴티티 페더레이션(WIF): 저장된 비밀 키 없이, Vercel이 발급하는 짧은 신분증(OIDC 토큰)을
//    Anthropic의 짧은 출입증(sk-ant-oat01-…, 보통 1시간)으로 바꿔서 씀. 출입증은 만료 전에 알아서 다시 받음.
//    Vercel 환경변수 ANTHROPIC_FEDERATION_RULE_ID + ANTHROPIC_ORGANIZATION_ID 가 있으면 이 방법을 씀
//    (선택: ANTHROPIC_SERVICE_ACCOUNT_ID, ANTHROPIC_WORKSPACE_ID)
// 2) API 키: ANTHROPIC_API_KEY. 페더레이션 설정이 없거나, 페더레이션이 실패하면 이걸로 (채점이 멈추지 않게)
import { getVercelOidcToken } from "@vercel/oidc";

const TOKEN_URL = "https://api.anthropic.com/v1/oauth/token";
const REFRESH_EARLY_MS = 5 * 60 * 1000; // 만료 5분 전에 미리 새로 받음

let cached = null; // { token, expiresAt }
let pending = null; // 동시에 여러 채점이 들어와도 교환은 한 번만

export function federationConfigured() {
  return !!(process.env.ANTHROPIC_FEDERATION_RULE_ID && process.env.ANTHROPIC_ORGANIZATION_ID);
}

async function exchange() {
  const assertion = await getVercelOidcToken();
  const body = {
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
    federation_rule_id: process.env.ANTHROPIC_FEDERATION_RULE_ID,
    organization_id: process.env.ANTHROPIC_ORGANIZATION_ID,
  };
  if (process.env.ANTHROPIC_SERVICE_ACCOUNT_ID) body.service_account_id = process.env.ANTHROPIC_SERVICE_ACCOUNT_ID;
  if (process.env.ANTHROPIC_WORKSPACE_ID) body.workspace_id = process.env.ANTHROPIC_WORKSPACE_ID;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    const err = new Error(
      `페더레이션 토큰 교환 실패 (${res.status}): ${data?.error?.message || "응답 없음"} — Anthropic Console의 인증 기록(Authentication history)에서 이유를 확인하세요.`
    );
    err.status = res.status;
    throw err;
  }
  const lifeMs = Math.max(60, Number(data.expires_in) || 3600) * 1000;
  return { token: data.access_token, expiresAt: Date.now() + lifeMs };
}

async function federatedToken({ force = false } = {}) {
  if (!force && cached && cached.expiresAt - REFRESH_EARLY_MS > Date.now()) return cached.token;
  if (!pending) {
    pending = exchange()
      .then((t) => {
        cached = t;
        return t;
      })
      .finally(() => {
        pending = null;
      });
  }
  return (await pending).token;
}

// 출입증이 거절됐을 때(401) 다음 요청에서 새로 받도록
export function forgetFederatedToken() {
  cached = null;
}

// Claude API 요청에 붙일 로그인 헤더. mode: "federation" | "apiKey"
export async function anthropicAuth({ force = false } = {}) {
  let federationError = null;
  if (federationConfigured()) {
    try {
      return { mode: "federation", headers: { Authorization: `Bearer ${await federatedToken({ force })}` } };
    } catch (err) {
      federationError = err;
      if (!process.env.ANTHROPIC_API_KEY) throw err;
      console.error("페더레이션 실패, API 키로 대신 진행:", err.message);
    }
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("Claude API 로그인 정보가 없습니다 (Vercel 환경변수에 페더레이션 값 또는 ANTHROPIC_API_KEY 필요).");
  }
  return { mode: "apiKey", headers: { "x-api-key": process.env.ANTHROPIC_API_KEY }, federationError };
}
