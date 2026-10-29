"use client";

import { useState } from "react";
import { CIRCLED, joinSentenceMarks, sentenceMarks, splitUnderline } from "@/lib/markedText";

export const UNDERLINE_COUNT = 5;

const emptyMark = () => ({ wrong: false, wrongPart: "", fix: "", fixSentence: "", note: "" });

// 밑줄 개수에 맞춰 marks 길이를 맞춤 (순서 기준)
export function syncMarks(text, marks) {
  const n = splitUnderline(text).filter((p) => p.type === "mark").length;
  return Array.from({ length: n }, (_, i) => ({ ...emptyMark(), ...(marks?.[i] || {}) }));
}

// 밑줄 친 문장이 바뀌었을 때, 같은 문장의 설정은 그대로 옮김
function remapMarks(oldText, oldMarks, newText) {
  const oldTexts = splitUnderline(oldText).filter((p) => p.type === "mark").map((p) => p.value.trim());
  const byText = new Map(oldTexts.map((t, i) => [t, oldMarks?.[i]]));
  return splitUnderline(newText)
    .filter((p) => p.type === "mark")
    .map((p) => ({ ...emptyMark(), ...(byText.get(p.value.trim()) || {}) }));
}

// 지문 전체에서 문장 5개에 밑줄, 그중 어법상 틀린 문장 1~2개 고르기 문제 편집
export default function UnderlineQuestionEditor({ question, index, bodyText, onChange, onRemove }) {
  const [rawOpen, setRawOpen] = useState(false);
  const marks = syncMarks(question.text, question.marks);
  const texts = splitUnderline(question.text).filter((p) => p.type === "mark").map((p) => p.value);
  const sentences = sentenceMarks(question.text);
  const wrongCount = marks.filter((m) => m.wrong).length;
  let no = 0;

  function setText(text) {
    onChange({ text, marks: remapMarks(question.text, marks, text) });
  }

  function toggleSentence(i) {
    const list = sentences.map((x, k) => (k === i ? { ...x, marked: !x.marked } : x));
    if (list.filter((x) => x.marked).length > UNDERLINE_COUNT) return;
    setText(joinSentenceMarks(list));
  }

  // 학생에게 보이는 밑줄 문장을 고침 (틀린 문장을 직접 만들 때)
  function setMarkSentence(i, value) {
    const parts = splitUnderline(question.text);
    const text = parts.map((p) => (p.type === "mark" ? `[[${p.index === i ? value : p.value}]]` : p.value)).join("");
    const next = [...marks];
    // 처음 고칠 때 원래 문장을 "고친 문장"으로 기억
    if (!next[i].fixSentence && value !== texts[i]) next[i] = { ...next[i], fixSentence: texts[i] };
    onChange({ text, marks: next });
  }

  function setMark(i, patch) {
    onChange({ marks: marks.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  }

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
        <b>{index + 1}번</b>
        <span style={{ display: "flex", gap: 6 }}>
          {bodyText && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: "4px 12px", fontSize: 13 }}
              onClick={() => (!question.text.trim() || window.confirm("지금 글을 수업 본문으로 바꿀까요? 밑줄 설정이 지워져요.")) && onChange({ text: bodyText, marks: [] })}
            >
              수업 본문 넣기
            </button>
          )}
          <button type="button" className="btn btn-outline" style={{ padding: "4px 12px", fontSize: 13 }} onClick={onRemove}>
            삭제
          </button>
        </span>
      </div>

      {sentences.length === 0 ? (
        <p className="muted">&quot;수업 본문 넣기&quot;를 누르거나 아래 &quot;글 직접 고치기&quot;에 지문을 넣어 주세요.</p>
      ) : (
        <>
          <p className="muted" style={{ marginBottom: 6 }}>밑줄 칠 문장을 눌러 고르세요 (5개).</p>
          <div className="ul-pick">
            {sentences.map((x, i) => {
              const n = x.marked ? no++ : -1;
              return (
                <span key={i}>
                  <button type="button" className={`ul-sent${x.marked ? " on" : ""}`} onClick={() => toggleSentence(i)}>
                    {x.marked && <b className="ul-no">{CIRCLED[n]}</b>}
                    {x.text}
                  </button>
                  {x.sep.includes("\n") ? <br /> : " "}
                </span>
              );
            })}
          </div>
        </>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "8px 0 4px", flexWrap: "wrap" }}>
        <span className={marks.length === UNDERLINE_COUNT ? "muted" : "error-text"} style={{ margin: 0 }}>
          밑줄 {marks.length}/{UNDERLINE_COUNT}개
        </span>
        <span className={wrongCount === 1 || wrongCount === 2 ? "muted" : "error-text"} style={{ margin: 0 }}>
          틀린 문장 {wrongCount}개 (1~2개)
        </span>
        <button type="button" className="btn btn-outline" style={{ padding: "2px 10px", fontSize: 12 }} onClick={() => setRawOpen((o) => !o)}>
          {rawOpen ? "글 직접 고치기 닫기" : "글 직접 고치기"}
        </button>
      </div>
      {rawOpen && (
        <textarea rows={6} value={question.text} onChange={(e) => setText(e.target.value)} style={{ marginBottom: 8 }} />
      )}

      {marks.map((m, i) => (
        <div key={i} className="ul-edit-mark">
          <div className="ul-edit-mark-head">
            <b className="ul-no">{CIRCLED[i] || i + 1}</b>
            <label className="ul-edit-check">
              <input type="checkbox" checked={!!m.wrong} onChange={(e) => setMark(i, { wrong: e.target.checked })} style={{ width: "auto" }} />
              틀린 문장
            </label>
          </div>
          <label>학생에게 보이는 문장{m.wrong ? " (틀린 곳을 넣어 고치세요)" : ""}</label>
          <input type="text" value={texts[i] || ""} onChange={(e) => setMarkSentence(i, e.target.value)} />
          {m.wrong && (
            <div className="ul-edit-grid">
              <label>
                틀린 부분
                <input type="text" value={m.wrongPart} onChange={(e) => setMark(i, { wrongPart: e.target.value })} placeholder="예: are" />
              </label>
              <label>
                바른 표현
                <input type="text" value={m.fix} onChange={(e) => setMark(i, { fix: e.target.value })} placeholder="예: is" />
              </label>
              <label style={{ gridColumn: "1 / -1" }}>
                고친 문장 (채점 뒤 보임)
                <input
                  type="text"
                  value={m.fixSentence}
                  onChange={(e) => setMark(i, { fixSentence: e.target.value })}
                  placeholder={m.wrongPart && m.fix ? String(texts[i] || "").replace(m.wrongPart, m.fix) : "바르게 고친 문장 전체"}
                />
              </label>
            </div>
          )}
          <label style={{ marginTop: 6 }}>설명 (채점 뒤 보임)</label>
          <input type="text" value={m.note} onChange={(e) => setMark(i, { note: e.target.value })} placeholder="예: 주어 the house가 단수이므로 is" />
        </div>
      ))}
    </div>
  );
}
