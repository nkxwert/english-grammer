// 서버 라우트에서 "관리자 로그인한 요청인지" 확인합니다.
// 화면이 보낸 Firebase 로그인 토큰을 구글 서버에 물어봐서(accounts:lookup) 진짜인지,
// 그 계정이 관리자 이메일인지 봅니다. 확인 결과는 5분 동안 기억해서 매번 묻지 않음.
import { NextResponse } from "next/server";
import { ADMIN_EMAILS } from "@/lib/adminAuth";

const cache = new Map(); // token → { ok, until }

async function lookupEmail(idToken) {
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!key) return null;
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.users?.[0]?.email?.toLowerCase() || null;
}

// 관리자가 아니면 바로 돌려줄 응답, 관리자면 null
export async function requireAdmin(request) {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 5000) {
    return NextResponse.json({ error: "관리자 로그인이 필요합니다. 다시 로그인해 주세요." }, { status: 401 });
  }
  const now = Date.now();
  const hit = cache.get(token);
  let ok = hit && hit.until > now ? hit.ok : null;
  if (ok === null) {
    try {
      const email = await lookupEmail(token);
      ok = !!email && ADMIN_EMAILS.includes(email);
    } catch {
      ok = false;
    }
    if (cache.size > 500) cache.clear();
    cache.set(token, { ok, until: now + 5 * 60 * 1000 });
  }
  if (!ok) {
    return NextResponse.json({ error: "관리자 로그인이 필요합니다. 다시 로그인해 주세요." }, { status: 401 });
  }
  return null;
}
