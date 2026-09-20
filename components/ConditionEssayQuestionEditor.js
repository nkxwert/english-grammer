"use client";

import ConditionsEditor from "@/components/ConditionsEditor";

export default function ConditionEssayQuestionEditor({
  before,
  korean,
  wordBank,
  answer,
  conditions,
  after,
  onChange,
  onRemove,
}) {
  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>앞부분 (영어, 선택)</label>
        <textarea
          value={before}
          onChange={(e) => onChange({ before: e.target.value })}
          rows={3}
          placeholder="빈칸 앞에 오는 본문 내용 (없으면 비워두세요)"
        />
      </div>
      <div className="field">
        <label>빈칸 자리에 보여줄 한국어</label>
        <textarea
          value={korean}
          onChange={(e) => onChange({ korean: e.target.value })}
          rows={2}
          placeholder="예: 그는 결과에 실망했지만 다시 시도하기로 했다."
        />
      </div>
      <div className="field">
        <label>조건</label>
        <ConditionsEditor conditions={conditions || []} onChange={(c) => onChange({ conditions: c })} />
      </div>
      <div className="field">
        <label>보기 단어 (선택 — 학생이 반드시 사용해야 할 단어/어구를 박스로 보여줍니다)</label>
        <ConditionsEditor
          conditions={wordBank || []}
          onChange={(w) => onChange({ wordBank: w })}
          placeholder={(i) => `보기 단어 ${i + 1} (예: have immunity to)`}
          addLabel="+ 보기 단어 추가"
        />
      </div>
      <div className="field">
        <label>모범 영어 답안</label>
        <textarea
          value={answer}
          onChange={(e) => onChange({ answer: e.target.value })}
          rows={2}
          placeholder="예: He was disappointed with the result, but decided to try again."
        />
      </div>
      <div className="field">
        <label>뒷부분 (영어, 선택)</label>
        <textarea
          value={after}
          onChange={(e) => onChange({ after: e.target.value })}
          rows={3}
          placeholder="빈칸 뒤에 오는 본문 내용 (없으면 비워두세요)"
        />
      </div>

      <button type="button" className="btn btn-outline" onClick={onRemove}>
        이 문제 삭제
      </button>
    </div>
  );
}
