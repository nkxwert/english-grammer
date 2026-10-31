"use client";

import { useState } from "react";
import { reportError } from "@/lib/reportError";

// 채점 오류가 난 문제가 있을 때: 선생님(관리자 이메일)께 오류 내용을 한 번에 보내기
export default function ErrorReportBanner({ errors }) {
  const [state, setState] = useState(""); // "" | "sending" | "sent" | "failed"
  const [memo, setMemo] = useState("");
  if (!errors.length) return null;

  async function send() {
    setState("sending");
    const detail = [
      memo.trim() ? `학생 메모: ${memo.trim().slice(0, 300)}` : "",
      ...errors.map((e) => `• ${e.label}: ${e.message}${e.status ? ` (상태 ${e.status})` : ""}${e.timestamp ? ` [${e.timestamp}]` : ""}`),
    ]
      .filter(Boolean)
      .join("\n");
    const ok = await reportError({
      kind: "student",
      message: `채점 오류 ${errors.length}개 (${errors[0].message.slice(0, 60)})`,
      detail,
      force: true,
    });
    setState(ok ? "sent" : "failed");
  }

  return (
    <div className="err-banner">
      <p style={{ margin: 0 }}>
        <b>채점 중 오류가 난 문제가 {errors.length}개 있어요.</b> 다시 채점해도 계속 안 되면 선생님께 오류를 보내 주세요.
      </p>
      {state === "sent" ? (
        <p className="muted" style={{ margin: "8px 0 0" }}>선생님께 보냈어요. 고마워요!</p>
      ) : (
        <div className="err-banner-row">
          <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="하고 싶은 말 (선택)" maxLength={300} />
          <button type="button" className="btn btn-outline" onClick={send} disabled={state === "sending"}>
            {state === "sending" ? "보내는 중..." : "선생님께 오류 보내기"}
          </button>
        </div>
      )}
      {state === "failed" && <p className="error-text">보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.</p>}
    </div>
  );
}
