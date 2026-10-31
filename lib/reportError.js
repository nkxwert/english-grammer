// 오류를 관리자 이메일로 알림 (/api/report-error). 보내는 데 실패해도 화면에는 영향 없음.
// 같은 오류는 이 기기에서 10분에 한 번만 보냅니다.
const SAME_ERROR_MS = 10 * 60 * 1000;
const KEY = "errreport:sent";

// 화면에서 지금 상황(수업·학생)을 넣어 두면 메일에 함께 들어감
export const reportContext = { lessonTitle: "", student: "" };

// force: 학생이 직접 "오류 보내기"를 누른 경우처럼 10분 제한 없이 보냄 (결과를 Promise로 돌려줌)
export function reportError({ kind, message, detail, status, question, force = false } = {}) {
  try {
    if (typeof window === "undefined") return Promise.resolve(false);
    const msg = String(message || "알 수 없는 오류");
    const sig = `${kind}|${window.location.pathname}|${question || ""}|${msg}`.slice(0, 300);
    if (force) return send({ kind, msg, detail, status, question });
    let sent = {};
    try {
      sent = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {}
    const now = Date.now();
    for (const k of Object.keys(sent)) if (now - sent[k] > SAME_ERROR_MS) delete sent[k];
    if (sent[sig]) return Promise.resolve(false);
    sent[sig] = now;
    try {
      localStorage.setItem(KEY, JSON.stringify(sent));
    } catch {}

    return send({ kind, msg, detail, status, question });
  } catch {
    // 알림 보내기 자체가 실패해도 무시
    return Promise.resolve(false);
  }
}

function send({ kind, msg, detail, status, question }) {
  try {
    return fetch("/api/report-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        kind,
        message: msg,
        detail: (typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : "").slice(0, 4000),
        status: status ?? "",
        question: question || "",
        lessonTitle: reportContext.lessonTitle,
        student: reportContext.student,
        page: window.location.href,
        time: new Date().toLocaleString("ko-KR"),
        userAgent: navigator.userAgent,
      }),
    })
      .then((r) => r.json())
      .then((d) => !!d?.sent)
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}
