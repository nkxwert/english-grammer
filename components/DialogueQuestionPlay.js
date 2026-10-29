"use client";

import WordBox from "@/components/WordBox";
import ConditionBox from "@/components/ConditionBox";
import { buildRuleLines } from "@/lib/blankRules";
import { parseDialogue, splitBlanks } from "@/lib/markedText";

// 지문 + W/M 대화문, 빈칸 (A)(B)…는 대화문이나 지문 안에 있고 <조건>에 맞게 영작
export default function DialogueQuestionPlay({ question, value, onChange, disabled, result }) {
  const blanks = question.blanks || [];
  const byMarker = Object.fromEntries(blanks.map((b) => [b.marker, b]));
  const answers = value || {};
  const seen = new Set();
  const lines = parseDialogue(question.dialogue).map((l) => ({ ...l, parts: splitBlanks(l.text, seen) }));
  const passageParts = splitBlanks(question.passage, seen);

  const manualLines = blanks.flatMap((b) => (b.conditions || []).map((c) => (blanks.length > 1 ? `(${b.marker}) ${c}` : c)));
  const conditions = [...manualLines, ...buildRuleLines(blanks)];

  const lockedFor = (id) => {
    const r = result?.perBlank?.[id];
    return disabled || (!!r && !r.error);
  };
  const borderFor = (id) => {
    const r = result?.perBlank?.[id];
    return r && !r.error ? (r.isCorrect ? "var(--good)" : "var(--bad)") : "var(--line)";
  };

  function renderParts(parts) {
    return parts.map((p, i) => {
      if (p.type === "text") return <span key={i}>{p.value}</span>;
      const b = byMarker[p.marker];
      if (!b) return <span key={i}>({p.marker})</span>;
      return (
        <span key={i} className="dl-blank">
          <span className="dl-marker">({p.marker})</span>
          <input
            type="text"
            value={answers[b.id] || ""}
            onChange={(e) => onChange(b.id, e.target.value)}
            disabled={lockedFor(b.id)}
            style={{ width: Math.max(120, String(b.answer || "").length * 9 + 40), borderColor: borderFor(b.id) }}
          />
        </span>
      );
    });
  }

  return (
    <div>
      <p className="muted" style={{ marginBottom: 4 }}>글</p>
      <div className="card dl-passage">{renderParts(passageParts)}</div>

      <p className="muted" style={{ marginBottom: 4 }}>대화문</p>
      <div className="card dl-dialogue">
        {lines.map((l, i) => (
          <div key={i} className="dl-line">
            {l.speaker && <span className="dl-speaker">{l.speaker}:</span>}
            <span>{renderParts(l.parts)}</span>
          </div>
        ))}
      </div>

      {conditions.length > 0 && <ConditionBox conditions={conditions} />}
      {blanks.map(
        (b) => b.wordBank?.length > 0 && <WordBox key={b.id} words={b.wordBank} label={blanks.length > 1 ? `보기 (${b.marker})` : "보기"} />
      )}

      {blanks.map((b) => {
        const r = result?.perBlank?.[b.id];
        if (!r) return null;
        if (r.error) {
          return (
            <div key={b.id} className="feedback incorrect" style={{ marginTop: 8 }}>
              <p>({b.marker}) 채점 중 오류가 발생했습니다: {r.message}</p>
            </div>
          );
        }
        return (
          <div key={b.id} className={`feedback ${r.isCorrect ? "correct" : "incorrect"}`} style={{ marginTop: 8 }}>
            <div className={`score ${r.isCorrect ? "correct" : "incorrect"}`}>
              ({b.marker}) {r.score}/10
            </div>
            <p style={{ marginTop: 8 }}>{r.explanation}</p>
            {r.suggestion && <p className="muted" style={{ marginTop: 8 }}>제안: {r.suggestion}</p>}
          </div>
        );
      })}
    </div>
  );
}
