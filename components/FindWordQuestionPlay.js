"use client";

export default function FindWordQuestionPlay({ question, value, onChange, disabled, result }) {
  const blanks = (question.parts || []).filter((p) => p.type === "blank");

  return (
    <div>
      <div className="card" style={{ background: "var(--paper)" }}>
        <p style={{ lineHeight: 2.4, margin: 0 }}>
          {(question.parts || []).map((part, i) =>
            part.type === "text" ? (
              <span key={i}> {part.value} </span>
            ) : (
              <input
                key={part.id}
                type="text"
                value={(value && value[part.id]) || ""}
                onChange={(e) => onChange(part.id, e.target.value)}
                disabled={
                  disabled || (!!result?.perBlank?.[part.id] && !result.perBlank[part.id].error)
                }
                style={{
                  width: Math.max(70, String(part.answer || "").length * 11 + 24),
                  display: "inline-block",
                  textAlign: "center",
                  margin: "0 2px",
                  borderColor: result?.perBlank?.[part.id] && !result.perBlank[part.id].error
                    ? result.perBlank[part.id].isCorrect
                      ? "var(--good)"
                      : "var(--bad)"
                    : "var(--line)",
                }}
              />
            )
          )}
        </p>
      </div>

      {blanks.map((b) => {
        const r = result?.perBlank?.[b.id];
        if (!r) return null;
        if (r.error) {
          return (
            <div key={b.id} className="feedback incorrect" style={{ marginTop: 8 }}>
              <p>채점 중 오류가 발생했습니다: {r.message}</p>
            </div>
          );
        }
        return (
          <div key={b.id} className={`feedback ${r.isCorrect ? "correct" : "incorrect"}`} style={{ marginTop: 8 }}>
            <div className={`score ${r.isCorrect ? "correct" : "incorrect"}`}>{r.score}/10</div>
            <p style={{ marginTop: 8 }}>{r.explanation}</p>
            {r.suggestion && (
              <p className="muted" style={{ marginTop: 8 }}>제안: {r.suggestion}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
