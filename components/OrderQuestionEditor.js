"use client";

export default function OrderQuestionEditor({ sentence, onChangeSentence, onRemove }) {
  const words = sentence.trim() ? sentence.trim().split(/\s+/) : [];

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>정답 문장 (그대로 입력하면 단어 단위로 섞여서 출제됩니다)</label>
        <textarea
          value={sentence}
          onChange={(e) => onChangeSentence(e.target.value)}
          rows={2}
          placeholder="예: I ate kimchi"
        />
      </div>
      {words.length > 0 && (
        <p className="muted">미리보기 단어: {words.join(" / ")}</p>
      )}
      <button type="button" className="btn btn-outline" onClick={onRemove} style={{ marginTop: 8 }}>
        이 문제 삭제
      </button>
    </div>
  );
}
