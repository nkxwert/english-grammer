"use client";

import { tokenizeForBlanks } from "@/components/BlankQuestionEditor";

export default function GrammarErrorEditor({
  sentence,
  tokens,
  correctAnswer,
  explanation,
  onChangeSentence,
  onChangeTokens,
  onChangeCorrectAnswer,
  onChangeExplanation,
  onRemove,
}) {
  function handleSentenceChange(value) {
    onChangeSentence(value);
    onChangeTokens(tokenizeForBlanks(value));
    onChangeCorrectAnswer("");
  }

  // 어법 오류는 문장당 하나만 지정하므로, 새로 누르면 이전 선택은 풀립니다.
  function selectError(key) {
    onChangeTokens(tokens.map((t) => ({ ...t, isBlank: t.key === key })));
  }

  const errorToken = tokens.find((t) => t.isBlank);

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>문장 (어법상 틀린 부분이 포함된 문장을 그대로 입력하세요)</label>
        <textarea
          value={sentence}
          onChange={(e) => handleSentenceChange(e.target.value)}
          rows={2}
          placeholder="예: She go to school every day."
        />
      </div>

      {tokens.length > 0 && (
        <div className="field">
          <label>
            어법상 틀린 단어를 누르세요{errorToken ? ` (선택됨: ${errorToken.core})` : ""}
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {tokens.map((t) => (
              <button
                key={t.key}
                type="button"
                className="btn btn-outline"
                onClick={() => selectError(t.key)}
                style={{
                  borderColor: t.isBlank ? "var(--bad)" : "var(--line)",
                  color: t.isBlank ? "var(--bad)" : "inherit",
                }}
              >
                {t.core}
                {t.trailing}
              </button>
            ))}
          </div>
        </div>
      )}

      {errorToken && (
        <>
          <div className="field">
            <label>올바른 형태</label>
            <input
              type="text"
              value={correctAnswer}
              onChange={(e) => onChangeCorrectAnswer(e.target.value)}
              placeholder="예: goes"
            />
          </div>
          <div className="field">
            <label>문법 설명 (선택 — 채점 AI와 학생 피드백에 참고로 쓰입니다)</label>
            <input
              type="text"
              value={explanation}
              onChange={(e) => onChangeExplanation(e.target.value)}
              placeholder="예: 주어가 3인칭 단수이므로 동사에 -s를 붙여야 함"
            />
          </div>
        </>
      )}

      <button type="button" className="btn btn-outline" onClick={onRemove} style={{ marginTop: 8 }}>
        이 문제 삭제
      </button>
    </div>
  );
}
