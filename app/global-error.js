"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/reportError";

// 맨 바깥(레이아웃)까지 오류가 난 경우. 스타일 파일도 못 불러올 수 있어서 최소한으로
export default function GlobalError({ error, reset }) {
  useEffect(() => {
    reportError({
      kind: "crash",
      message: error?.message || "화면 오류",
      detail: [error?.digest ? `digest: ${error.digest}` : "", String(error?.stack || "").slice(0, 2500)].filter(Boolean).join("\n"),
    });
  }, [error]);

  return (
    <html lang="ko">
      <body style={{ fontFamily: "sans-serif", padding: 32, background: "#f2f3ef", color: "#1c2b3a" }}>
        <h1 style={{ fontSize: 22 }}>문제가 생겼어요</h1>
        <p>화면을 보여 주다가 오류가 났어요. 선생님께 자동으로 알렸어요.</p>
        <button type="button" onClick={() => reset()} style={{ padding: "10px 20px", marginRight: 8 }}>
          다시 시도
        </button>
        <a href="/">홈으로</a>
      </body>
    </html>
  );
}
