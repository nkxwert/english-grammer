"use client";

import { useState } from "react";

const MAX_REASON = 300;

// 채점이 부당하다고 생각되면 사유를 적고 한 번 재채점 요청 (문제·빈칸마다 1번)
export default function AppealBox({ label, result, onAppeal, disabled }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!result || result.error) return null;
  if (result.appealed) {
    const prev = Number(result.previousScore);
    const changed = Number.isFinite(prev) && prev !== Number(result.score);
    return (
      <p className="appeal-done">
        <span className="regrade-tag">재채점</span>
        {label ? `${label} ` : ""}
        {Number.isFinite(prev) ? `${prev}점 → ${result.score}점${changed ? "" : " (그대로)"}` : `${result.score}점`}
        <span className="appeal-reason"> · 요청 사유: {result.appealReason}</span>
      </p>
    );
  }
  if (Number(result.score) >= 10) return null;

  async function submit() {
    const r = reason.trim();
    if (r.length < 5) {
      setError("사유를 5글자 이상 적어 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onAppeal(r);
      setOpen(false);
    } catch (err) {
      setError(`재채점하지 못했어요: ${err.message} 이전 결과는 그대로예요. 잠시 뒤 다시 시도해 주세요.`);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="appeal-link" onClick={() => setOpen(true)} disabled={disabled}>
        채점이 이상해요{label ? ` ${label}` : ""} → 사유 적고 재채점
      </button>
    );
  }
  return (
    <div className="appeal-box">
      <label>
        왜 채점이 이상한지 적어 주세요{label ? ` ${label}` : ""} (한 번만 재채점할 수 있어요)
        <textarea
          rows={2}
          maxLength={MAX_REASON}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="예: '-ing'를 써도 문법적으로 맞는 표현이라고 생각해요."
          disabled={busy}
        />
      </label>
      <div className="appeal-actions">
        <span className="muted">
          {reason.length}/{MAX_REASON}
        </span>
        <button type="button" className="btn btn-outline" onClick={() => setOpen(false)} disabled={busy}>
          취소
        </button>
        <button type="button" className="btn btn-accent" onClick={submit} disabled={busy || disabled}>
          {busy ? "다시 채점 중..." : "재채점 요청"}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
