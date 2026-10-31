// 누구나 부를 수 있는 서버 기능에서 요청 본문을 읽을 때, 지나치게 큰 요청은 거절합니다.
// (아주 긴 글을 보내 AI 요금을 쓰게 하는 것 방지) 실패하면 null
export async function readJson(request, maxChars = 40000) {
  try {
    const len = Number(request.headers.get("content-length") || 0);
    if (len > maxChars * 4) return null;
    const text = await request.text();
    if (text.length > maxChars) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}
