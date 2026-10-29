"use client";

import { useRef } from "react";
import { CIRCLED, splitUnderline } from "@/lib/markedText";

export const UNDERLINE_COUNT = 5;

// 밑줄 개수에 맞춰 marks 길이를 맞춤
export function syncMarks(text, marks) {
  const n = splitUnderline(text).filter((p) => p.type === "mark").length;
  return Array.from({ length: n }, (_, i) => marks?.[i] || { wrong: false, fix: "", note: "" });
}

// 밑줄 5곳 중 틀린 것 고르기 문제 편집 (밑줄은 [[ ]]로 감싸서 표시)
export default function UnderlineQuestionEditor({ question, index, onChange, onRemove }) {
  const ref = useRef(null);
  const marks = syncMarks(question.text, question.marks);
  const texts = splitUnderline(question.text).filter((p) => p.type === "mark").map((p) => p.value);
  const wrongCount = marks.filter((m) => m.wrong).length;

  function setText(text) {
    onChange({ text, marks: syncMarks(text, question.marks) });
  }

  // 글에서 드래그해 고른 부분을 [[ ]]로 감쌈
  function wrapSelection() {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    if (a === b) return;
    const sel = value.slice(a, b);
    const lead = sel.match(/^\s*/)[0].length;
    const trail = sel.match(/\s*$/)[0].length;
    const s = a + lead;
    const e = b - trail;
    if (s >= e) return;
    setText(value.slice(0, s) + "[[" + value.slice(s, e) + "]]" + value.slice(e));
  }

  function setMark(i, patch) {
    onChange({ marks: marks.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  }

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <b>{index + 1}번</b>
        <button type="button" className="btn btn-outline" style={{ padding: "4px 12px", fontSize: 13 }} onClick={onRemove}>
          삭제
        </button>
      </div>
      <label>문장 / 글 (밑줄 칠 부분은 [[ ]]로 감싸기)</label>
      <textarea
        ref={ref}
        rows={4}
        value={question.text}
        onChange={(e) => setText(e.target.value)}
        placeholder="예: She [[has lived]] here since 2010, and the house [[which]] she bought ..."
      />
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "6px 0 12px", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-outline" style={{ padding: "4px 12px", fontSize: 13 }} onClick={wrapSelection}>
          고른 부분에 밑줄
        </button>
        <span className={marks.length === UNDERLINE_COUNT ? "muted" : "error-text"} style={{ margin: 0 }}>
          밑줄 {marks.length}/{UNDERLINE_COUNT}개
        </span>
        <span className={wrongCount === 1 || wrongCount === 2 ? "muted" : "error-text"} style={{ margin: 0 }}>
          틀린 곳 {wrongCount}개 (1~2개)
        </span>
      </div>
      {marks.map((m, i) => (
        <div key={i} className="ul-edit-row">
          <span className="ul-edit-no">{CIRCLED[i] || i + 1}</span>
          <span className="ul-edit-text">{texts[i]}</span>
          <label className="ul-edit-check">
            <input type="checkbox" checked={!!m.wrong} onChange={(e) => setMark(i, { wrong: e.target.checked })} style={{ width: "auto" }} />
            틀림
          </label>
          {m.wrong && (
            <input type="text" value={m.fix} onChange={(e) => setMark(i, { fix: e.target.value })} placeholder="바른 표현" className="ul-edit-fix" />
          )}
          <input type="text" value={m.note} onChange={(e) => setMark(i, { note: e.target.value })} placeholder="짧은 설명 (채점 뒤 보임)" className="ul-edit-note" />
        </div>
      ))}
    </div>
  );
}
