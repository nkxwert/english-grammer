"use client";

import { CIRCLED, sentenceMarks, splitUnderline } from "@/lib/markedText";

// 밑줄 친 5곳 중 어법상 틀린 것 고르기 (틀린 곳 1~2개, AI 없이 바로 채점)
export function wrongIndexes(q) {
  return (q.marks || []).map((m, i) => (m.wrong ? i : -1)).filter((i) => i >= 0);
}

// 밑줄 친 글자들 (문제 텍스트의 [[ ]] 안)
export function markTexts(q) {
  return splitUnderline(q.text).filter((p) => p.type === "mark").map((p) => p.value);
}

// 밑줄이 모두 문장 전체면 "문장", 아니면 "부분"
export function underlineUnit(q) {
  const n = markTexts(q).length;
  return n > 0 && sentenceMarks(q.text).filter((x) => x.marked).length === n ? "문장" : "부분";
}

// "are → is" (틀린 부분을 적지 않았으면 밑줄 글 → 바른 표현)
function fixLabel(text, m) {
  return `${m.wrongPart || text || ""} → ${m.fix || "?"}`;
}

export function parsePicks(value) {
  return String(value || "")
    .split(",")
    .map((x) => Number(x))
    .filter((n) => Number.isInteger(n) && n >= 0);
}

// 다 맞히면 10점, 2개 중 1개만 맞히면 5점 (틀린 번호를 같이 고르면 그만큼 빠짐)
export function gradeUnderline(q, value) {
  const wrong = wrongIndexes(q);
  const picks = parsePicks(value);
  const hit = picks.filter((i) => wrong.includes(i)).length;
  const miss = picks.length - hit;
  const isCorrect = hit === wrong.length && miss === 0;
  const score = isCorrect ? 10 : wrong.length === 2 && hit === 1 && miss <= 1 ? 5 : 0;
  const texts = markTexts(q);
  const fixes = wrong.map((i) => `${CIRCLED[i]} ${fixLabel(texts[i], q.marks[i])}`).join(", ");
  return {
    score,
    isCorrect,
    partial: score === 5,
    explanation: isCorrect
      ? "정답이에요!"
      : score === 5
        ? `틀린 것 ${wrong.length}개 중 1개만 맞혔어요. 정답: ${wrong.map((i) => CIRCLED[i]).join(", ")}`
        : `정답: ${wrong.map((i) => CIRCLED[i]).join(", ")}`,
    suggestion: fixes,
  };
}

export default function UnderlineQuestionPlay({ question, value, onChange, disabled, result }) {
  const parts = splitUnderline(question.text);
  const need = wrongIndexes(question).length || 1;
  const picks = parsePicks(value);
  const graded = result && !result.error;
  const wrong = wrongIndexes(question);
  const texts = markTexts(question);

  function toggle(i) {
    if (disabled) return;
    let next;
    if (picks.includes(i)) next = picks.filter((x) => x !== i);
    else if (need === 1) next = [i];
    else next = picks.length >= need ? [...picks.slice(1), i] : [...picks, i];
    onChange(next.sort((a, b) => a - b).join(","));
  }

  return (
    <div>
      <div className="ul-text">
        {parts.map((p, k) =>
          p.type === "text" ? (
            <span key={k}>{p.value}</span>
          ) : (
            <span
              key={k}
              className={`ul-mark${picks.includes(p.index) ? " picked" : ""}${graded && wrong.includes(p.index) ? " wrong" : ""}`}
            >
              <span className="ul-no">{CIRCLED[p.index]}</span>
              <u>{p.value}</u>
            </span>
          )
        )}
      </div>
      <div className="ul-choices" role="group" aria-label="틀린 것 고르기">
        {(question.marks || []).map((m, i) => (
          <button
            key={i}
            type="button"
            className={`ul-choice${picks.includes(i) ? " active" : ""}${graded ? (wrong.includes(i) ? " ans" : picks.includes(i) ? " no" : "") : ""}`}
            onClick={() => toggle(i)}
            disabled={disabled}
            aria-pressed={picks.includes(i)}
          >
            {CIRCLED[i]}
          </button>
        ))}
        <span className="muted">
          {picks.length}/{need}개 고름
        </span>
      </div>
      {graded && (
        <div className={`feedback ${result.isCorrect ? "correct" : "incorrect"}`}>
          <div className={`score ${result.isCorrect ? "correct" : "incorrect"}`}>{result.score}/10</div>
          <p style={{ marginTop: 8 }}>{result.explanation}</p>
          <ul className="ul-notes">
            {(question.marks || []).map((m, i) => (
              <li key={i} className={m.wrong ? "wrong" : ""}>
                <b>{CIRCLED[i]}</b>{" "}
                {m.wrong ? (
                  <>
                    <span className="ul-tag">틀림</span> <s>{m.wrongPart || texts[i]}</s> → <b>{m.fix}</b>
                    {m.fixSentence && (
                      <div className="ul-fixed">
                        <span className="ul-fixed-label">고친 문장</span> {m.fixSentence}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="ul-tag ok">맞음</span>
                )}
                {m.note && <div className="muted ul-note">{m.note}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
