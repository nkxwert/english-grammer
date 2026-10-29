import { auth } from "@/lib/firebase";

// 관리자 전용 서버 기능(AI 문제 만들기 등)을 부를 때 로그인 토큰을 같이 보냄
export async function adminFetch(url, init = {}) {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : "";
  return fetch(url, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` },
  });
}
