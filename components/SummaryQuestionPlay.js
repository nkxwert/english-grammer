"use client";

import WordBox from "@/components/WordBox";

export default function SummaryQuestionPlay({ question, value, onChange, disabled, result }) {
  const blanks = question.parts.filter((p) => p.type === "blank");

  return (
    <div>
      <p className="muted" style={{ marginBottom: 4 }}>글 전문</p>
      <div className="card" style={{ whiteSpace: "pre-wrap", marginBottom: 12, background: "var(--paper)" }}>
        {question.passage}
      </div>

      <p className="muted" style={{ marginBottom: 4 }}>요약문</p>
      <p style={{ lineHeight: 2.4, marginBottom: 8 }}>
        {question.parts.map((part, i) =>
          part.type === "text" ? (
            <span key={i}>{part.value}</span>
          ) : (
            <input
              key={part.id}
              type="text"
              value={(value && value[part.id]) || ""}
              onChange={(e) => onChange(part.id, e.target.value)}
              disabled={disabled}
              style={{
                width: Math.max(90, part.answer.length * 10 + 30),
                display: "inline-block",
                textAlign: "center",
                margin: "0 4px",
                borderColor: result?.perBlank?.[part.id]
                  ? result.perBlank[part.id].isCorrect
                    ? "var(--good)"
                    : "var(--bad)"
                  : "var(--line)",
              }}
            />
          )
        )}
      </p>

      {blanks.map((b) => (
        <div key={b.id}>
          <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            ({b.marker}) 조건: {b.conditions.length > 0 ? b.conditions.join(" / ") : "(없음)"}
          </p>
          {b.wordBank?.length > 0 && <WordBox words={b.wordBank} label={`보기 (${b.marker})`} />}
        </div>
      ))}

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
            <div className={`score ${r.isCorrect ? "correct" : "incorrect"}`}>
              ({b.marker}) {r.score}/10
            </div>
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
