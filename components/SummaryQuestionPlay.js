"use client";

import WordBox from "@/components/WordBox";
import ConditionBox from "@/components/ConditionBox";
import SummaryTemplateView from "@/components/SummaryTemplateView";
import { buildRuleLines } from "@/lib/blankRules";

export default function SummaryQuestionPlay({ question, value, onChange, disabled, result }) {
  const parts = question.parts || [];
  const blanks = parts.filter((p) => p.type === "blank");
  const isTable = question.layout === "table";
  const answers = value || {};
  // 우리말 영작형/긴 답안형 빈칸은 본문에는 표시만 하고, 답은 아래 별도 줄에 씁니다.
  const separateBlanks = blanks.filter((b) => b.answerLine || b.korean);

  const manualLines = blanks.flatMap((b) =>
    (b.conditions || []).map((c) => (blanks.length > 1 ? `(${b.marker}) ${c}` : c))
  );
  const combinedConditions = [...manualLines, ...buildRuleLines(blanks)];

  // 정상 채점이 끝난 빈칸만 잠그고, 채점 오류가 난 빈칸은 다시 고쳐서 채점할 수 있게 둡니다.
  const lockedFor = (blankId) => {
    const r = result?.perBlank?.[blankId];
    return disabled || (!!r && !r.error);
  };

  const borderFor = (blankId) =>
    result?.perBlank?.[blankId] && !result.perBlank[blankId].error
      ? result.perBlank[blankId].isCorrect
        ? "var(--good)"
        : "var(--bad)"
      : "var(--line)";

  function renderBlank(part) {
    if (part.korean) {
      return (
        <u>
          ({part.marker}) {part.korean}
        </u>
      );
    }
    if (part.answerLine) {
      return <span style={{ whiteSpace: "nowrap" }}>_____ ({part.marker}) _____</span>;
    }
    return (
      <input
        type="text"
        value={answers[part.id] || ""}
        onChange={(e) => onChange(part.id, e.target.value)}
        disabled={lockedFor(part.id)}
        style={{
          width: Math.max(90, String(part.answer || "").length * 10 + 30),
          maxWidth: "100%",
          display: "inline-block",
          textAlign: "center",
          margin: "0 4px",
          borderColor: borderFor(part.id),
        }}
      />
    );
  }

  return (
    <div>
      {question.passage2 ? (
        <>
          <p className="muted" style={{ marginBottom: 4 }}>&lt;가&gt;</p>
          <div className="card" style={{ whiteSpace: "pre-wrap", marginBottom: 12, background: "var(--paper)" }}>
            {question.passage}
          </div>
          <p className="muted" style={{ marginBottom: 4 }}>&lt;나&gt;</p>
          <div className="card" style={{ whiteSpace: "pre-wrap", marginBottom: 12, background: "var(--paper)" }}>
            {question.passage2}
          </div>
        </>
      ) : (
        <>
          <p className="muted" style={{ marginBottom: 4 }}>글 전문</p>
          <div className="card" style={{ whiteSpace: "pre-wrap", marginBottom: 12, background: "var(--paper)" }}>
            {question.passage}
          </div>
        </>
      )}

      <p className="muted" style={{ marginBottom: 4 }}>{isTable ? "표" : "요약문"}</p>
      <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
        <SummaryTemplateView parts={parts} layout={question.layout} renderBlank={renderBlank} />
      </div>

      {combinedConditions.length > 0 && <ConditionBox conditions={combinedConditions} />}

      {blanks.map(
        (b) =>
          b.wordBank?.length > 0 && (
            <WordBox key={b.id} words={b.wordBank} label={blanks.length > 1 ? `보기 (${b.marker})` : "보기"} />
          )
      )}

      {separateBlanks.map((b) => (
        <div key={b.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontWeight: 500, flexShrink: 0 }}>({b.marker})</span>
          <input
            type="text"
            value={answers[b.id] || ""}
            onChange={(e) => onChange(b.id, e.target.value)}
            disabled={lockedFor(b.id)}
            placeholder="영어로 작성하세요"
            style={{ flex: 1, borderColor: borderFor(b.id) }}
          />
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
