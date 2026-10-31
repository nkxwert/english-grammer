import { NextResponse } from "next/server";
import { readJson } from "@/lib/readJson";

// 사이트에서 오류가 나면 관리자 이메일로 알림 (Resend 사용)
// Vercel 환경변수: RESEND_API_KEY, ERROR_REPORT_EMAIL(받을 주소). 없으면 보내지 않고 조용히 끝남.
// 누구나 부를 수 있는 주소라서, 한 서버당 1시간에 최대 30통으로 제한합니다.
const HOURLY_LIMIT = 30;
let windowStart = 0;
let sentInWindow = 0;

const KIND_LABEL = { grading: "채점 오류", crash: "화면 오류", save: "저장 오류", test: "테스트", student: "학생이 보낸 채점 오류" };

function clip(v, n) {
  return String(v ?? "").slice(0, n);
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

export async function POST(request) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.ERROR_REPORT_EMAIL;
  if (!apiKey || !to) return NextResponse.json({ sent: false, reason: "not-configured" });

  const body = await readJson(request, 20000);
  if (!body || !KIND_LABEL[body.kind]) return NextResponse.json({ sent: false }, { status: 400 });

  const now = Date.now();
  if (now - windowStart > 3600_000) {
    windowStart = now;
    sentInWindow = 0;
  }
  if (sentInWindow >= HOURLY_LIMIT) return NextResponse.json({ sent: false, reason: "rate-limited" });
  sentInWindow++;

  const kind = KIND_LABEL[body.kind] || "오류";
  const rows = [
    ["종류", kind],
    ["시간", clip(body.time, 40)],
    ["화면", clip(body.page, 300)],
    ["수업", clip(body.lessonTitle, 200)],
    ["문제", clip(body.question, 300)],
    ["학생", clip(body.student, 80)],
    ["메시지", clip(body.message, 1000)],
    ["상태 코드", clip(body.status, 10)],
    ["세부 내용", clip(body.detail, 3000)],
    ["기기", clip(body.userAgent, 300)],
  ].filter(([, v]) => v);

  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
  const html =
    `<h2 style="margin:0 0 12px">영작 연습장 · ${escapeHtml(kind)}</h2><table style="border-collapse:collapse;font-size:14px">` +
    rows
      .map(
        ([k, v]) =>
          `<tr><td style="padding:4px 12px 4px 0;color:#666;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:4px 0;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`
      )
      .join("") +
    "</table>";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "영작 연습장 <onboarding@resend.dev>",
        to: [to],
        subject: `[영작 연습장] ${kind}: ${clip(body.message, 80)}`,
        text,
        html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("오류 메일 전송 실패:", res.status, errText);
      // Resend가 알려 준 이유를 돌려줌 (테스트 화면에서 원인 확인용, 키 값은 들어 있지 않음)
      return NextResponse.json({ sent: false, reason: "send-failed", status: res.status, detail: errText.slice(0, 500) });
    }
    return NextResponse.json({ sent: true });
  } catch (err) {
    console.error("오류 메일 전송 실패:", err);
    return NextResponse.json({ sent: false, reason: "send-failed", detail: String(err?.message || err).slice(0, 300) });
  }
}
