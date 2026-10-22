"use client";

import { useState } from "react";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";

// 오류 알림 메일(Resend) 테스트 화면 (관리자만)
// 1) 테스트 메일 바로 보내기: 설정이 맞는지, 안 맞으면 이유를 화면에 보여 줌
// 2) 진짜 화면 오류 만들기: 실제 오류 화면 → 자동 알림 메일까지 그대로 거침

function Crash() {
  throw new Error("테스트용 화면 오류입니다 (/test/error/email/resend)");
}

const REASON_TEXT = {
  "not-configured":
    "Vercel 환경변수가 아직 없어요. RESEND_API_KEY와 ERROR_REPORT_EMAIL을 넣고 Redeploy해 주세요.",
  "rate-limited": "1시간에 보낼 수 있는 수(30통)를 넘었어요. 잠시 뒤에 다시 해 보세요.",
  "send-failed": "Resend가 메일을 보내지 못했어요. 아래 세부 내용을 확인해 주세요.",
};

export default function ResendTest() {
  const user = useAdminAuth();
  const [state, setState] = useState(null); // null | "sending" | 응답
  const [crash, setCrash] = useState(false);

  async function sendTest() {
    setState("sending");
    try {
      const res = await fetch("/api/report-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "test",
          message: "오류 알림 메일 테스트예요. 이 메일이 왔다면 설정이 잘 된 거예요.",
          page: window.location.href,
          time: new Date().toLocaleString("ko-KR"),
          lessonTitle: "(테스트)",
          question: "(테스트)",
          student: "(테스트)",
          detail: "테스트 화면에서 보낸 메일입니다.",
          userAgent: navigator.userAgent,
        }),
      });
      setState(await res.json().catch(() => ({ sent: false, reason: "send-failed", detail: `응답 상태 ${res.status}` })));
    } catch (err) {
      setState({ sent: false, reason: "send-failed", detail: err.message });
    }
  }

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  if (crash) return <Crash />;

  return (
    <div className="page fade-in">
      <AdminTopbar />
      <h1>오류 알림 메일 테스트</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        Vercel에 넣은 Resend 설정으로 관리자 이메일에 메일이 오는지 확인해요.
      </p>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>1. 테스트 메일 보내기</h3>
        <p className="muted" style={{ marginBottom: 12 }}>
          바로 한 통 보내고, 보냈는지 못 보냈다면 이유를 여기에 보여 줘요.
        </p>
        <button type="button" className="btn btn-accent" onClick={sendTest} disabled={state === "sending"}>
          {state === "sending" ? "보내는 중..." : "테스트 메일 보내기"}
        </button>
        {state && state !== "sending" && (
          <div className={`feedback ${state.sent ? "correct" : "incorrect"}`}>
            {state.sent ? (
              <p style={{ margin: 0 }}>
                보냈어요! 메일함을 확인해 주세요. (안 보이면 스팸함도 확인. 보내는 주소는 onboarding@resend.dev)
              </p>
            ) : (
              <>
                <p style={{ margin: 0 }}>못 보냈어요. {REASON_TEXT[state.reason] || ""}</p>
                {(state.status || state.detail) && (
                  <p className="muted" style={{ margin: "8px 0 0", wordBreak: "break-all" }}>
                    세부: {state.status ? `(${state.status}) ` : ""}
                    {state.detail}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>2. 진짜 화면 오류 만들기</h3>
        <p className="muted" style={{ marginBottom: 12 }}>
          일부러 화면 오류를 내요. 학생이 보는 오류 화면이 뜨고, &quot;화면 오류&quot; 메일이 자동으로 가요.
          같은 오류는 이 기기에서 10분에 한 번만 보내요.
        </p>
        <button type="button" className="btn btn-outline" onClick={() => setCrash(true)}>
          화면 오류 만들기
        </button>
      </div>
    </div>
  );
}
