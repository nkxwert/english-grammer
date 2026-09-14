"use client";

import { useMemo } from "react";

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function OrderQuestionPlay({ question, value, onChange, disabled, result }) {
  // question.id가 바뀔 때만 새로 섞음 (같은 문제를 다시 렌더링해도 순서 유지)
  const shuffledIdx = useMemo(
    () => shuffle(question.words.map((_, idx) => idx)),
    [question.id]
  );

  const chosen = value || [];
  const pool = shuffledIdx.filter((idx) => !chosen.includes(idx));

  function pick(idx) {
    if (disabled) return;
    onChange([...chosen, idx]);
  }

  function unpick(idx) {
    if (disabled) return;
    onChange(chosen.filter((i) => i !== idx));
  }

  return (
    <div>
      {pool.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {pool.map((idx) => (
            <button key={idx} type="button" className="btn btn-outline" onClick={() => pick(idx)}>
              {question.words[idx]}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {chosen.length === 0 && <p className="muted">위에서 단어를 순서대로 누르세요.</p>}
        {chosen.map((idx, pos) => {
          const isCorrect = !!result && idx === pos;
          const isWrong = !!result && idx !== pos;
          return (
            <button
              key={idx}
              type="button"
              className="btn btn-outline"
              onClick={() => unpick(idx)}
              disabled={disabled}
              style={{
                borderColor: isCorrect ? "var(--good)" : isWrong ? "var(--bad)" : "var(--line)",
                color: isCorrect ? "var(--good)" : isWrong ? "var(--bad)" : "inherit",
              }}
            >
              {pos + 1}. {question.words[idx]}
            </button>
          );
        })}
      </div>

      {result && (
        <p className="muted" style={{ marginTop: 8 }}>
          {result.correctCount} / {result.total}개 위치가 맞았어요.
          {result.correctCount < result.total && <> 정답: {question.words.join(" ")}</>}
        </p>
      )}
    </div>
  );
}
