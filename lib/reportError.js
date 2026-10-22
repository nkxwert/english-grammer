// 오류를 관리자 이메일로 알림 (/api/report-error). 보내는 데 실패해도 화면에는 영향 없음.
// 같은 오류는 이 기기에서 10분에 한 번만 보냅니다.
const SAME_ERROR_MS = 10 * 60 * 1000;
const KEY = "errreport:sent";

// 화면에서 지금 상황(수업·학생)을 넣어 두면 메일에 함께 들어감
export const reportContext = { lessonTitle: "", student: "" };

export function reportError({ kind, message, detail, status, question } = {}) {
  try {
    if (typeof window === "undefined") return;
    const msg = String(message || "알 수 없는 오류");
    const sig = `${kind}|${window.location.pathname}|${question || ""}|${msg}`.slice(0, 300);
    let sent = {};
    try {
      sent = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {}
    const now = Date.now();
    for (const k of Object.keys(sent)) if (now - sent[k] > SAME_ERROR_MS) delete sent[k];
    if (sent[sig]) return;
    sent[sig] = now;
    try {
      localStorage.setItem(KEY, JSON.stringify(sent));
    } catch {}

    fetch("/api/report-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        kind,
        message: msg,
        detail: typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : "",
        status: status ?? "",
        question: question || "",
        lessonTitle: reportContext.lessonTitle,
        student: reportContext.student,
        page: window.location.href,
        time: new Date().toLocaleString("ko-KR"),
        userAgent: navigator.userAgent,
      }),
    }).catch(() => {});
  } catch {
    // 알림 보내기 자체가 실패해도 무시
  }
}
