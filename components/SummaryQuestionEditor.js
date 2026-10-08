"use client";

import ConditionsEditor from "@/components/ConditionsEditor";
import SummaryTemplateView from "@/components/SummaryTemplateView";
import PassagePicker from "@/components/PassagePicker";
import SavePassageButton from "@/components/SavePassageButton";
import { normalizeLimit } from "@/lib/blankRules";

// 요약문 텍스트에서 (A) (B) (C) 같은 표시를 찾아 순서대로 빈칸 목록을 뽑아냅니다.
// 대문자 한 글자만 표시로 인정합니다. (예전엔 소문자도 인정했는데, 본문에 흔한
// "a(n)" 같은 표기의 (n)까지 빈칸으로 잘못 읽어서 대문자로 제한했습니다.)
export function extractMarkers(summaryTemplate) {
  const found = [];
  const regex = /\(([A-Z])\)/g;
  let m;
  while ((m = regex.exec(summaryTemplate))) {
    const marker = m[1];
    if (!found.includes(marker)) found.push(marker);
  }
  return found;
}

export function emptyBlankMeta() {
  return {
    answer: "",
    conditions: [],
    wordBank: [],
    wordBankRequireAll: false,
    korean: "",
    minWords: "",
    maxWords: "",
    startsWith: "",
    answerLine: false,
  };
}

function fullMeta(meta) {
  return { ...emptyBlankMeta(), ...(meta || {}) };
}

// 저장용 parts 배열 생성: 텍스트/빈칸을 순서대로 섞어서 렌더링에 바로 쓸 수 있게 만듭니다.
export function buildSummaryParts(summaryTemplate, blanksMeta) {
  const parts = [];
  const regex = /\(([A-Z])\)/g;
  const used = new Set();
  let lastIndex = 0;
  let m;
  while ((m = regex.exec(summaryTemplate))) {
    if (m.index > lastIndex) {
      parts.push({ type: "text", value: summaryTemplate.slice(lastIndex, m.index) });
    }
    const marker = m[1];
    // 같은 표시가 두 번 나오면(예: (A)를 두 번 씀) 빈칸 id가 겹쳐서 답이 섞이고
    // 채점이 두 번 되는 문제가 있어서, 두 번째부터는 그냥 글자로 둡니다.
    if (used.has(marker)) {
      parts.push({ type: "text", value: m[0] });
      lastIndex = m.index + m[0].length;
      continue;
    }
    used.add(marker);
    const meta = fullMeta((blanksMeta || {})[marker]);
    parts.push({
      type: "blank",
      id: `s${marker}`,
      marker,
      answer: String(meta.answer || "").trim(),
      conditions: (meta.conditions || []).map((c) => String(c).trim()).filter(Boolean),
      wordBank: (meta.wordBank || []).map((w) => String(w).trim()).filter(Boolean),
      wordBankRequireAll: !!meta.wordBankRequireAll,
      korean: String(meta.korean || "").trim(),
      minWords: normalizeLimit(meta.minWords),
      maxWords: normalizeLimit(meta.maxWords),
      startsWith: String(meta.startsWith || "").trim(),
      answerLine: !!meta.answerLine,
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
        wordBankRequireAll: !!p.wordBankRequireAll,
        korean: p.korean || "",
        minWords: p.minWords ?? "",
        maxWords: p.maxWords ?? "",
        startsWith: p.startsWith || "",
        answerLine: !!p.answerLine,
      };
    }
  });
  return { passage: passage || "", summaryTemplate, blanksMeta };
}

const TABLE_PLACEHOLDER = `Banksy's New Work
장소 | Port Talbot
> ↳ 주요 산업: Its industry is largely based on a(n) (A).
제작 동기 | at the request of a resident
묘사 | It depicts a child whose (B) is open to snowflakes.
전하려는 메시지 | It highlights (C) and calls for greater awareness.`;

export default function SummaryQuestionEditor({
  passage,
  passage2,
  layout,
  summaryTemplate,
  blanksMeta,
  onChangePassage,
  onChangePassage2,
  onChangeLayout,
  onChangeSummaryTemplate,
  onChangeBlanksMeta,
  onRemove,
}) {
  const isTable = layout === "table";

  function handleSummaryChange(value) {
    onChangeSummaryTemplate(value);
    const markers = extractMarkers(value);
    const nextMeta = {};
    markers.forEach((mk) => {
      nextMeta[mk] = fullMeta(blanksMeta[mk]);
    });
    onChangeBlanksMeta(nextMeta);
  }

  function updateBlankField(marker, field, value) {
    onChangeBlanksMeta({
      ...blanksMeta,
      [marker]: { ...fullMeta(blanksMeta[marker]), [field]: value },
    });
  }

  // "모든 빈칸이 1단어로" 같은 공통 조건을 한 번에 적용하는 버튼용
  function applyLimitsToAll(marker) {
    const src = fullMeta(blanksMeta[marker]);
    const next = {};
    Object.keys(blanksMeta).forEach((mk) => {
      next[mk] = { ...fullMeta(blanksMeta[mk]), minWords: src.minWords, maxWords: src.maxWords };
    });
    onChangeBlanksMeta(next);
  }

  const markers = extractMarkers(summaryTemplate);

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>글 전문{passage2 ? " (<가>)" : ""}</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <PassagePicker onSelect={(content) => onChangePassage(content)} />
          <SavePassageButton content={passage} />
        </div>
        <textarea
          value={passage}
          onChange={(e) => onChangePassage(e.target.value)}
          rows={6}
          placeholder="요약문의 원문이 되는 글 전체를 입력하세요."
        />
      </div>
      <div className="field">
        <label>두 번째 글 (선택 — 있으면 학생 화면에 &lt;가&gt;, &lt;나&gt;로 나눠서 보여줘요)</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <PassagePicker onSelect={(content) => onChangePassage2(content)} />
          <SavePassageButton content={passage2} />
        </div>
        <textarea
          value={passage2 || ""}
          onChange={(e) => onChangePassage2(e.target.value)}
          rows={4}
          placeholder="두 글을 함께 읽고 푸는 문제일 때만 입력하세요. (예: 대화문)"
        />
      </div>

      <div className="field">
        <label>빈칸이 들어갈 형식</label>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={!isTable ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => onChangeLayout("paragraph")}
          >
            문단형 (요약문/대화문)
          </button>
          <button
            type="button"
            className={isTable ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => onChangeLayout("table")}
          >
            표형
          </button>
        </div>
      </div>

      <div className="field">
        <label>
          {isTable ? "표 내용" : "요약문"} (빈칸 자리에 (A), (B), (C)처럼 대문자 한 글자를 괄호로 표시하세요)
        </label>
        <textarea
          value={summaryTemplate}
          onChange={(e) => handleSummaryChange(e.target.value)}
          rows={isTable ? 8 : 4}
          placeholder={
            isTable
              ? TABLE_PLACEHOLDER
              : "예: The author (A) about the trip, but later realized (B) than expected."
          }
        />
        {isTable && (
          <p className="muted" style={{ marginTop: 6 }}>
            한 줄이 한 행이에요. "항목명 | 내용"으로 쓰고, '|' 없이 쓴 줄은 표 제목이 돼요.
            같은 칸 안에서 줄을 바꾸려면 다음 줄을 &gt;로 시작하세요.
          </p>
        )}
      </div>

      {isTable && markers.length > 0 && (
        <div className="field">
          <label>표 미리보기</label>
          <SummaryTemplateView
            parts={buildSummaryParts(summaryTemplate, blanksMeta)}
            layout="table"
            renderBlank={(p) => (
              <span style={{ borderBottom: "1px solid var(--ink)", padding: "0 10px" }}>({p.marker})</span>
            )}
          />
        </div>
      )}

      {markers.length === 0 && (
        <p className="muted">
          요약문에 (A), (B)처럼 빈칸 표시를 넣으면 아래에 입력칸이 생깁니다.
        </p>
      )}

      {markers.map((marker) => {
        const meta = fullMeta(blanksMeta[marker]);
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
              <label>조건 (직접 쓰는 문장 조건)</label>
              <ConditionsEditor
                conditions={meta.conditions}
                onChange={(c) => updateBlankField(marker, "conditions", c)}
              />
            </div>

            <div className="field">
              <label>단어 수 제한 (선택 — 채점할 때 코드가 정확히 세고, 조건 박스에도 자동으로 표시돼요)</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="number"
                  min="1"
                  value={meta.minWords}
                  onChange={(e) => updateBlankField(marker, "minWords", e.target.value)}
                  placeholder="최소"
                  style={{ width: 90 }}
                />
                <span className="muted">~</span>
                <input
                  type="number"
                  min="1"
                  value={meta.maxWords}
                  onChange={(e) => updateBlankField(marker, "maxWords", e.target.value)}
                  placeholder="최대"
                  style={{ width: 90 }}
                />
                {markers.length > 1 && (
                  <button type="button" className="btn btn-outline" onClick={() => applyLimitsToAll(marker)}>
                    모든 빈칸에 적용
                  </button>
                )}
              </div>
              <p className="muted" style={{ marginTop: 4 }}>
                정확히 1단어면 최소·최대 둘 다 1로 넣으세요.
              </p>
            </div>

            <div className="field">
              <label>첫 단어 지정 (선택 — 예: they)</label>
              <input
                type="text"
                value={meta.startsWith}
                onChange={(e) => updateBlankField(marker, "startsWith", e.target.value)}
                placeholder="반드시 이 단어로 시작해야 할 때만"
              />
            </div>

            <div className="field">
              <label>보기 단어 (선택 — 이 빈칸에 쓸 단어/어구를 박스로 보여줍니다)</label>
              <ConditionsEditor
                conditions={meta.wordBank || []}
                onChange={(w) => updateBlankField(marker, "wordBank", w)}
                placeholder={(i) => `보기 단어 ${i + 1} (예: 2200 times)`}
                addLabel="+ 보기 단어 추가"
              />
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={meta.wordBankRequireAll}
                  onChange={(e) => updateBlankField(marker, "wordBankRequireAll", e.target.checked)}
                  style={{ width: "auto" }}
                />
                보기를 모두, 있는 그대로 한 번씩 써야 함 (코드로 검사)
              </label>
            </div>

            <div className="field">
              <label>밑줄 친 우리말 영작 (선택 — 이 빈칸이 영작할 우리말 구절)</label>
              <input
                type="text"
                value={meta.korean}
                onChange={(e) => updateBlankField(marker, "korean", e.target.value)}
                placeholder="예: 오염 문제는 소비자들의 잘못이었다"
              />
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={meta.answerLine}
                onChange={(e) => updateBlankField(marker, "answerLine", e.target.checked)}
                style={{ width: "auto" }}
              />
              답안을 아래 별도 줄에 쓰게 하기 (긴 문장 답안일 때 편해요)
            </label>
          </div>
        );
      })}

      <button type="button" className="btn btn-outline" onClick={onRemove} style={{ marginTop: 8 }}>
        이 문제 삭제
      </button>
    </div>
  );
}
