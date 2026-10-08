"use client";

export default function GrammarErrorPlay({ question, value, onChange, disabled, result }) {
  return (
    <div>
      <p style={{ lineHeight: 2.4, marginBottom: 12 }}>
        {(question.parts || []).map((part, i) =>
          part.type === "text" ? (
            <span key={i}>{part.value} </span>
          ) : (
            <span
              key={i}
              style={{
                textDecoration: "underline",
                textDecorationColor: "var(--bad)",
                textDecorationThickness: 2,
                textUnderlineOffset: 3,
                fontWeight: 500,
              }}
            >
              {part.wrong}
              {part.trailing}{" "}
            </span>
          )
        )}
      </p>
      <div className="field">
        <label>밑줄 친 부분을 어법에 맞게 고쳐 쓰세요</label>
        <input
          type="text"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder="올바른 형태를 입력하세요"
          style={{
            borderColor: result && !result.error ? (result.isCorrect ? "var(--good)" : "var(--bad)") : "var(--line)",
          }}
        />
      </div>

      {result && result.error && (
        <div className="feedback incorrect" style={{ marginTop: 8 }}>
          <p>채점 중 오류가 발생했습니다: {result.message}</p>
        </div>
      )}
      {result && !result.error && (
        <div className={`feedback ${result.isCorrect ? "correct" : "incorrect"}`} style={{ marginTop: 8 }}>
          <div className={`score ${result.isCorrect ? "correct" : "incorrect"}`}>{result.score}/10</div>
          <p style={{ marginTop: 8 }}>{result.explanation}</p>
          {result.suggestion && (
            <p className="muted" style={{ marginTop: 8 }}>제안: {result.suggestion}</p>
          )}
        </div>
      )}
    </div>
  );
}
