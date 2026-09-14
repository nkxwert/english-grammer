"use client";

export default function BlankFillQuestion({ question, value, onChange, disabled, result }) {
  const blanks = question.parts.filter((p) => p.type === "blank");
  const boxWords = blanks.map((p) => p.boxWord);

  return (
    <div>
      <p className="muted" style={{ marginBottom: 8 }}>
        참고 단어: {boxWords.join(", ")}
      </p>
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
