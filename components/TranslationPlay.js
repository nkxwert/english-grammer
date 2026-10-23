"use client";

import { TRANSLATION_ERROR_TYPES } from "@/lib/translationErrors";

// 전 지문 영작: 한 문장 (한국어 → 학생 영작 → 채점 결과)
export function TranslationSentence({ num, sentence, value, onChange, disabled, result }) {
  const graded = result && !result.error;
  return (
    <div className={`tr-row${graded ? (result.isCorrect ? " ok" : " bad") : ""}`}>
      <div className="tr-korean">
        <span className="tr-num">{num}</span>
        {sentence.korean}
      </div>
      <textarea
        className="tr-input"
        rows={2}
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder="영어로 쓰세요"
        disabled={disabled}
        spellCheck={false}
        autoCapitalize="sentences"
      />
      {graded && (
        <div className="tr-result">
          <div className="tr-result-head">
            <span className={`tr-score ${result.isCorrect ? "correct" : "incorrect"}`}>{result.score}/10</span>
            <span>{result.isCorrect ? "정답" : "고칠 부분이 있어요"}</span>
          </div>
          {result.errors?.length > 0 && (
            <ul className="tr-errors">
              {result.errors.map((e, i) => (
                <li key={i}>
                  <span className="tr-type">{e.type}</span>
                  {e.wrong ? <s>{e.wrong}</s> : <span className="muted">(빠짐)</span>}
                  {e.fix && <> → <b>{e.fix}</b></>}
                  {e.note && <span className="tr-note"> {e.note}</span>}
                </li>
              ))}
            </ul>
          )}
          {!result.isCorrect && result.corrected && (
            <p className="tr-line">
              <span className="tr-label">고친 문장</span> {result.corrected}
            </p>
          )}
          <p className="tr-line">
            <span className="tr-label">원문</span> {sentence.english}
          </p>
          {result.explanation && <p className="tr-expl">{result.explanation}</p>}
        </div>
      )}
    </div>
  );
}

// 채점 결과 요약: 평균 점수, 맞은 문장 수, 자주 틀린 유형
export function TranslationSummary({ sentences, results }) {
  const graded = sentences.map((s) => results[s.id]).filter((r) => r && !r.error);
  if (graded.length === 0) return null;
  const correct = graded.filter((r) => r.isCorrect).length;
  const avg = graded.reduce((a, r) => a + (Number(r.score) || 0), 0) / graded.length;
  const counts = {};
  for (const r of graded) for (const e of r.errors || []) counts[e.type] = (counts[e.type] || 0) + 1;
  const types = TRANSLATION_ERROR_TYPES.filter((t) => counts[t]).sort((a, b) => counts[b] - counts[a]);
  const max = Math.max(1, ...types.map((t) => counts[t]));
  return (
    <div className="card tr-summary">
      <div className="tr-summary-top">
        <div>
          <div className="tr-big">{avg.toFixed(1)}<span>/10</span></div>
          <div className="muted">평균 점수</div>
        </div>
        <div>
          <div className="tr-big">
            {correct}
            <span>/{sentences.length}</span>
          </div>
          <div className="muted">맞은 문장</div>
        </div>
      </div>
      {types.length > 0 ? (
        <>
          <div className="tr-summary-title">자주 틀린 부분</div>
          {types.map((t) => (
            <div key={t} className="tr-bar-row">
              <span className="tr-bar-label">{t}</span>
              <span className="tr-bar">
                <i style={{ width: `${(counts[t] / max) * 100}%` }} />
              </span>
              <span className="tr-bar-count">{counts[t]}</span>
            </div>
          ))}
        </>
      ) : correct === graded.length ? (
        <p className="muted">틀린 부분이 없어요. 완벽해요!</p>
      ) : (
        <p className="muted">고칠 문장이 있어요. 아래에서 문장마다 고친 문장과 설명을 확인해 보세요.</p>
      )}
    </div>
  );
}
