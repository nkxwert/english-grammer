"use client";

import { useEffect, useState } from "react";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import { copyText } from "@/lib/copyText";
import { reportError } from "@/lib/reportError";

export default function GlobalError({ error, reset }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    console.error(error);
    // 관리자 이메일로 알림 (같은 오류는 10분에 한 번)
    reportError({
      kind: "crash",
      message: error?.message || "화면 오류",
      detail: [error?.digest ? `Digest: ${error.digest}` : "", String(error?.stack || "").slice(0, 2500)].filter(Boolean).join("\n"),
    });
  }, [error]);

  function copyError() {
    const text = [
      "[에러 발생]",
      `시간: ${new Date().toISOString()}`,
      `페이지: ${typeof window !== "undefined" ? window.location.href : ""}`,
      `메시지: ${error?.message || "(메시지 없음)"}`,
      error?.digest ? `Digest: ${error.digest}` : "",
      error?.stack ? `스택:\n${error.stack}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    copyText(text).then((ok) => {
      if (!ok) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand">영작 연습장</div>
      </div>
      <NotFoundDisplay
        reason={`예상치 못한 오류가 발생했어요.${error?.message ? ` (${error.message})` : ""}`}
      />
      <div style={{ textAlign: "center", marginTop: 8 }}>
        <button type="button" className="btn btn-accent" onClick={() => reset()}>
          다시 시도
        </button>
        <div style={{ marginTop: 12 }}>
          <button type="button" className="error-copy-btn" onClick={copyError}>
            {copied ? "복사됨!" : "에러 전문 복사하기"}
          </button>
        </div>
      </div>
    </div>
  );
}
