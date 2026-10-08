"use client";

import { useMemo } from "react";
import WordBox from "@/components/WordBox";

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function BlankFillQuestion({ question, value, onChange, disabled, result, showHint, hideBox }) {
  const blanks = (question.parts || []).filter((p) => p.type === "blank");
  // 보기 박스가 빈칸 순서 그대로 나오면 답 위치가 그대로 드러나서 섞어서 보여줍니다.
  const boxWords = useMemo(
    () => shuffle(blanks.map((p) => p.boxWord || p.answer)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [question.id]
  );
  const hasTransform = blanks.some((p) => p.boxWord !== p.answer);

  return (
    <div>
      {showHint && hasTransform && (
        <p className="muted" style={{ marginBottom: 4 }}>
          단, 변형이 포함되어 있음
        </p>
      )}
      {!hideBox && <WordBox words={boxWords} />}
      <p style={{ lineHeight: 2.4 }}>
        {(question.parts || []).map((part, i) =>
          part.type === "text" ? (
            <span key={i}> {part.value} </span>
          ) : (
            <span key={part.id}>
              <input
                type="text"
                value={(value && value[part.id]) || ""}
                onChange={(e) => onChange(part.id, e.target.value)}
                disabled={disabled}
                style={{
                  width: Math.max(60, String(part.answer || "").length * 12 + 24),
                  display: "inline-block",
                  textAlign: "center",
                  borderColor: result?.perBlank
                    ? result.perBlank[part.id]
                      ? "var(--good)"
                      : "var(--bad)"
                    : "var(--line)",
                }}
              />
              {part.trailing}{" "}
            </span>
          )
        )}
      </p>
      {result && (
        <p className="muted" style={{ marginTop: 8 }}>
          {result.correctCount} / {result.total}개 정답
          {result.correctCount < result.total && (
            <> — 정답: {blanks.map((p) => p.answer).join(", ")}</>
          )}
        </p>
      )}
    </div>
  );
}
