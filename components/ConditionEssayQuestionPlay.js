"use client";

import WordBox from "@/components/WordBox";

export default function ConditionEssayQuestionPlay({ question, value, onChange, disabled, result }) {
  return (
    <div>
      {question.before && (
        <p style={{ whiteSpace: "pre-wrap", marginBottom: 8 }}>{question.before}</p>
      )}
      <div className="card" style={{ background: "var(--paper)", marginBottom: 8 }}>
        <p className="muted" style={{ marginBottom: 4 }}>한국어 (영작할 부분)</p>
        <p style={{ fontWeight: 500 }}>{question.korean}</p>
      </div>

      {question.wordBank?.length > 0 && <WordBox words={question.wordBank} />}

      <textarea
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        rows={2}
        placeholder="영어로 작문하세요"
        style={{ borderColor: result ? (result.isCorrect ? "var(--good)" : "var(--bad)") : "var(--line)" }}
      />
      {question.after && (
        <p style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{question.after}</p>
      )}

      {question.conditions?.length > 0 && (
        <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>
          조건: {question.conditions.join(" / ")}
        </p>
      )}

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
