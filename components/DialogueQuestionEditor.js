"use client";

import PassagePicker from "@/components/PassagePicker";
import { dialogueMarkers } from "@/lib/markedText";

// 빈칸 표시(대화문·지문의 (A)(B)…)에 맞춰 빈칸 설정 목록을 맞춤 (id는 유지)
export function syncDialogueBlanks(dialogue, passage, blanks) {
  return dialogueMarkers(dialogue, passage).map(({ marker, where }) => {
    const old = (blanks || []).find((b) => b.marker === marker);
    return (
      old || {
        id: crypto.randomUUID(),
        marker,
        answer: "",
        source: where === "dialogue" ? "dialogue" : "none",
        allowInflection: true,
        minWords: "",
        maxWords: "",
        startsWith: "",
        wordBank: [],
        wordBankRequireAll: false,
        conditions: [],
      }
    );
  });
}

export default function DialogueQuestionEditor({ question, index, onChange, onRemove }) {
  const blanks = syncDialogueBlanks(question.dialogue, question.passage, question.blanks);
  const where = Object.fromEntries(dialogueMarkers(question.dialogue, question.passage).map((m) => [m.marker, m.where]));

  function setText(patch) {
    const next = { ...question, ...patch };
    onChange({ ...patch, blanks: syncDialogueBlanks(next.dialogue, next.passage, question.blanks) });
  }
  function setBlank(id, patch) {
    onChange({ blanks: blanks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  }

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <b>{index + 1}번</b>
        <button type="button" className="btn btn-outline" style={{ padding: "4px 12px", fontSize: 13 }} onClick={onRemove}>
          삭제
        </button>
      </div>
      <div className="field">
        <label>글 (지문) — 빈칸을 넣으려면 그 자리에 (A)처럼 쓰기</label>
        <div style={{ marginBottom: 8 }}>
          <PassagePicker onSelect={(content) => setText({ passage: content })} />
        </div>
        <textarea rows={6} value={question.passage} onChange={(e) => setText({ passage: e.target.value })} />
      </div>
      <div className="field">
        <label>대화문 — 한 줄에 한 사람씩 &quot;W: …&quot; / &quot;M: …&quot;, 빈칸은 (A)(B)…</label>
        <textarea
          rows={6}
          value={question.dialogue}
          onChange={(e) => setText({ dialogue: e.target.value })}
          placeholder={"W: Did you read the article about sleep?\nM: Yes. It said teenagers (A) at least eight hours.\nW: Right, because ..."}
        />
      </div>
      {blanks.length === 0 ? (
        <p className="muted">대화문이나 글에 (A)처럼 빈칸을 넣으면 여기에서 빈칸마다 정답과 조건을 정할 수 있어요.</p>
      ) : (
        blanks.map((b) => (
          <div key={b.id} className="card dl-edit-blank">
            <b>
              ({b.marker}) <span className="muted">— {where[b.marker] === "dialogue" ? "대화문" : "글"}에 있는 빈칸</span>
            </b>
            <div className="dl-edit-grid">
              <label>
                모범 답안
                <input type="text" value={b.answer} onChange={(e) => setBlank(b.id, { answer: e.target.value })} />
              </label>
              <label>
                쓸 수 있는 단어
                <select value={b.source} onChange={(e) => setBlank(b.id, { source: e.target.value })}>
                  <option value="dialogue">대화문에 있는 단어만</option>
                  <option value="passage">글(지문)에 있는 단어만</option>
                  <option value="none">제한 없음</option>
                </select>
              </label>
              {(b.source !== "none" || (b.wordBank || []).length > 0) && (
                <label className="dl-edit-check" title="대화문·지문 단어와 <보기> 단어 모두에 적용">
                  <input
                    type="checkbox"
                    checked={!!b.allowInflection}
                    onChange={(e) => setBlank(b.id, { allowInflection: e.target.checked })}
                    style={{ width: "auto" }}
                  />
                  어형 변화 허용
                </label>
              )}
              <label>
                최소 단어 수
                <input type="number" min={1} value={b.minWords ?? ""} onChange={(e) => setBlank(b.id, { minWords: e.target.value })} />
              </label>
              <label>
                최대 단어 수
                <input type="number" min={1} value={b.maxWords ?? ""} onChange={(e) => setBlank(b.id, { maxWords: e.target.value })} />
              </label>
              <label>
                첫 단어
                <input type="text" value={b.startsWith} onChange={(e) => setBlank(b.id, { startsWith: e.target.value })} />
              </label>
              <label style={{ gridColumn: "1 / -1" }}>
                &lt;보기&gt; 단어 (쉼표로 구분)
                <input
                  type="text"
                  value={b.wordBankText ?? (b.wordBank || []).join(", ")}
                  onChange={(e) =>
                    // 입력한 글자는 그대로 두고(쉼표·띄어쓰기가 바로 지워지지 않게) 목록은 따로 정리
                    setBlank(b.id, {
                      wordBankText: e.target.value,
                      wordBank: e.target.value.split(",").map((w) => w.trim()).filter(Boolean),
                    })
                  }
                />
              </label>
              {(b.wordBank || []).length > 0 && (
                <label className="dl-edit-check" style={{ gridColumn: "1 / -1" }}>
                  <input
                    type="checkbox"
                    checked={!!b.wordBankRequireAll}
                    onChange={(e) => setBlank(b.id, { wordBankRequireAll: e.target.checked })}
                    style={{ width: "auto" }}
                  />
                  &lt;보기&gt; 단어를 모두 한 번씩 사용
                </label>
              )}
              <label style={{ gridColumn: "1 / -1" }}>
                그 밖의 조건 (한 줄에 하나, 예: 관계대명사를 쓸 것)
                <textarea
                  rows={2}
                  value={(b.conditions || []).join("\n")}
                  onChange={(e) => setBlank(b.id, { conditions: e.target.value.split("\n") })}
                />
              </label>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
