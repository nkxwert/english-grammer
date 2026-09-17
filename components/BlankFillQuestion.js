"use client";

import WordBox from "@/components/WordBox";

export default function BlankFillQuestion({ question, value, onChange, disabled, result, showHint, hideBox }) {
  const blanks = question.parts.filter((p) => p.type === "blank");
  const boxWords = blanks.map((p) => p.boxWord);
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
        {question.parts.map((part, i) =>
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
                  width: Math.max(60, part.answer.length * 12 + 24),
                  display: "inline-block",
                  textAlign: "center",
                  borderColor: result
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
