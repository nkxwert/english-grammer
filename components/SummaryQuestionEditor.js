"use client";

import ConditionsEditor from "@/components/ConditionsEditor";

// 요약문 텍스트에서 (A) (B) (C) 같은 표시를 찾아 순서대로 빈칸 목록을 뽑아냅니다.
export function extractMarkers(summaryTemplate) {
  const found = [];
  const regex = /\(([A-Za-z])\)/g;
  let m;
  while ((m = regex.exec(summaryTemplate))) {
    const marker = m[1].toUpperCase();
    if (!found.includes(marker)) found.push(marker);
  }
  return found;
}

// 저장용 parts 배열 생성: 텍스트/빈칸을 순서대로 섞어서 렌더링에 바로 쓸 수 있게 만듭니다.
export function buildSummaryParts(summaryTemplate, blanksMeta) {
  const parts = [];
  const regex = /\(([A-Za-z])\)/g;
  let lastIndex = 0;
  let m;
  while ((m = regex.exec(summaryTemplate))) {
    if (m.index > lastIndex) {
      parts.push({ type: "text", value: summaryTemplate.slice(lastIndex, m.index) });
    }
    const marker = m[1].toUpperCase();
    const meta = blanksMeta[marker] || { answer: "", conditions: [], wordBank: [] };
    parts.push({
      type: "blank",
      id: `s${marker}`,
      marker,
      answer: meta.answer.trim(),
      conditions: meta.conditions.map((c) => c.trim()).filter(Boolean),
      wordBank: (meta.wordBank || []).map((w) => w.trim()).filter(Boolean),
    });
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < summaryTemplate.length) {
    parts.push({ type: "text", value: summaryTemplate.slice(lastIndex) });
  }
  return parts;
}

// 저장된 parts를 다시 편집 가능한 {passage, summaryTemplate, blanksMeta} 형태로 되돌립니다.
export function summaryPartsToEditable(passage, parts) {
  let summaryTemplate = "";
  const blanksMeta = {};
  (parts || []).forEach((p) => {
    if (p.type === "text") {
      summaryTemplate += p.value;
    } else {
      summaryTemplate += `(${p.marker})`;
      blanksMeta[p.marker] = {
        answer: p.answer || "",
        conditions: p.conditions || [],
        wordBank: p.wordBank || [],
      };
    }
  });
  return { passage: passage || "", summaryTemplate, blanksMeta };
}

export default function SummaryQuestionEditor({
  passage,
  summaryTemplate,
  blanksMeta,
  onChangePassage,
  onChangeSummaryTemplate,
  onChangeBlanksMeta,
  onRemove,
}) {
  function handleSummaryChange(value) {
    onChangeSummaryTemplate(value);
    const markers = extractMarkers(value);
    const nextMeta = {};
    markers.forEach((mk) => {
      nextMeta[mk] = blanksMeta[mk] || { answer: "", conditions: [], wordBank: [] };
    });
    onChangeBlanksMeta(nextMeta);
  }

  function updateBlankField(marker, field, value) {
    onChangeBlanksMeta({ ...blanksMeta, [marker]: { ...blanksMeta[marker], [field]: value } });
  }

  const markers = extractMarkers(summaryTemplate);

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>글 전문</label>
        <textarea
          value={passage}
          onChange={(e) => onChangePassage(e.target.value)}
          rows={6}
          placeholder="요약문의 원문이 되는 글 전체를 입력하세요."
        />
      </div>
      <div className="field">
        <label>요약문 (빈칸 자리에 (A), (B), (C)처럼 표시하세요)</label>
        <textarea
          value={summaryTemplate}
          onChange={(e) => handleSummaryChange(e.target.value)}
          rows={4}
          placeholder="예: The author (A) about the trip, but later realized (B) than expected."
        />
      </div>

      {markers.length === 0 && (
        <p className="muted">요약문에 (A), (B)처럼 빈칸 표시를 넣으면 아래에 입력칸이 생깁니다.</p>
      )}

      {markers.map((marker) => {
        const meta = blanksMeta[marker] || { answer: "", conditions: [], wordBank: [] };
        return (
          <div key={marker} className="card" style={{ marginBottom: 12, background: "var(--paper-raised)" }}>
            <label style={{ marginBottom: 8 }}>빈칸 ({marker})</label>
            <div className="field">
              <label>모범 답안</label>
              <input
                type="text"
                value={meta.answer}
                onChange={(e) => updateBlankField(marker, "answer", e.target.value)}
                placeholder="예: felt excited"
              />
            </div>
            <div className="field">
              <label>조건</label>
              <ConditionsEditor
                conditions={meta.conditions}
                onChange={(c) => updateBlankField(marker, "conditions", c)}
              />
            </div>
            <div className="field">
              <label>보기 단어 (선택 — 이 빈칸에 반드시 써야 할 단어/어구가 있으면 박스로 보여줍니다)</label>
              <ConditionsEditor
                conditions={meta.wordBank || []}
                onChange={(w) => updateBlankField(marker, "wordBank", w)}
                placeholder={(i) => `보기 단어 ${i + 1} (예: 2200 times)`}
                addLabel="+ 보기 단어 추가"
              />
            </div>
          </div>
        );
      })}

      <button type="button" className="btn btn-outline" onClick={onRemove} style={{ marginTop: 8 }}>
        이 문제 삭제
      </button>
    </div>
  );
}
