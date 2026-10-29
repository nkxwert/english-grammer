import { NextResponse } from "next/server";

// 채점처럼 누구나 부를 수 있는 기능을 한 접속 주소(IP)에서 지나치게 부르면 잠시 막습니다.
// 학교에서는 반 학생 모두가 같은 IP로 보일 수 있어서 넉넉하게 잡았어요.
// (서버 한 대 기준 기억이라 완벽하진 않지만, 무한 반복 호출로 AI 요금이 새는 것은 막아 줌)
const WINDOW_MS = 60 * 1000;
const LIMIT = 300;
const hits = new Map(); // ip → { start, count }

export function rateLimit(request) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || now - h.start > WINDOW_MS) {
    h = { start: now, count: 0 };
    hits.set(ip, h);
    if (hits.size > 5000) hits.clear();
  }
  h.count++;
  if (h.count > LIMIT) {
    return NextResponse.json({ error: "요청이 너무 많아요. 1분 뒤에 다시 채점해 주세요." }, { status: 429 });
  }
  return null;
}
