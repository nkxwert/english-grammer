"use client";

import { GAME_LEVELS, QUIZ_KINDS, markCount, splitMarked } from "@/lib/gameScoring";

const CIRCLED = ["①", "②", "③", "④", "⑤"];

export function emptyQuizItem(kind = "card", level = "mid") {
  const base = { id: crypto.randomUUID(), kind, level, sentence: "", korean: "", explanation: "" };
  if (kind === "error") return { ...base, wrongIndex: 0, fix: "" };
  if (kind === "blank") return { ...base, answers: [], hint: "" };
  if (kind === "speed") return { ...base, answer: "", alternatives: [] };
  return { ...base, highlight: "", answer: "", wrongs: ["", "", ""] };
}

// 문법 배틀 문제 하나 편집 (레벨 · 종류 · 내용)
export default function BattleItemEditor({ item, onChange }) {
  function changeKind(kind) {
    if (kind === item.kind) return;
    const fresh = emptyQuizItem(kind, item.level);
    onChange({ ...fresh, id: item.id, sentence: item.sentence, korean: item.korean, explanation: item.explanation });
  }

  const marks = item.kind === "error" ? markCount(item.sentence) : 0;

  return (
    <>
      <div className="game-form-row" style={{ marginBottom: 10 }}>
        <div className="game-seg">
          {GAME_LEVELS.map((l) => (
            <button
              key={l.key}
              type="button"
              className={item.level === l.key ? "btn btn-accent btn-sm" : "btn btn-outline btn-sm"}
              onClick={() => onChange({ level: l.key })}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="game-seg">
          {QUIZ_KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              className={item.kind === k.key ? "btn btn-accent btn-sm" : "btn btn-outline btn-sm"}
              onClick={() => changeKind(k.key)}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>

      {item.kind === "speed" && (
        <>
          <div className="field">
            <label>한국어 (학생에게 잠깐 보여 줌)</label>
            <input type="text" value={item.korean} onChange={(e) => onChange({ korean: e.target.value })} maxLength={300} />
          </div>
          <div className="field">
            <label>정답 영어</label>
            <input type="text" value={item.answer} onChange={(e) => onChange({ answer: e.target.value })} maxLength={300} />
          </div>
          <div className="field">
            <label>다른 정답 (한 줄에 하나, 선택)</label>
            <textarea rows={2} value={item.alternatives.join("\n")} onChange={(e) => onChange({ alternatives: e.target.value.split("\n") })} style={{ minHeight: 56 }} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>해설 (선택)</label>
            <input type="text" value={item.explanation} onChange={(e) => onChange({ explanation: e.target.value })} maxLength={400} />
          </div>
        </>
      )}

      {item.kind !== "speed" && (
      <div className="field">
        <label>
          영어 문장
          {item.kind === "error" && <span className="muted"> — 밑줄 부분을 [[ ]]로 감싸기 (3~5개)</span>}
          {item.kind === "blank" && <span className="muted"> — 빈칸은 ___ (밑줄 3개)</span>}
        </label>
        <input type="text" value={item.sentence} onChange={(e) => onChange({ sentence: e.target.value })} maxLength={300} />
      </div>
      )}

      {item.kind === "error" && (
        <>
          <div className="field">
            <label>틀린 밑줄 (눌러서 고르기)</label>
            {marks < 3 ? (
              <p className="muted">문장에 [[ ]] 밑줄을 3개 이상 넣어 주세요. (지금 {marks}개)</p>
            ) : (
              <p className="battle-marked">
                {splitMarked(item.sentence).map((p, i) =>
                  p.mark < 0 ? (
                    <span key={i}>{p.text}</span>
                  ) : (
                    <button
                      key={i}
                      type="button"
                      className={`battle-mark${item.wrongIndex === p.mark ? " wrong" : ""}`}
                      onClick={() => onChange({ wrongIndex: p.mark })}
                    >
                      <small>{CIRCLED[p.mark] || p.mark + 1}</small>
                      {p.text}
                    </button>
                  )
                )}
              </p>
            )}
          </div>
          <div className="field">
            <label>바른 표현 (틀린 밑줄을 고치면)</label>
            <input type="text" value={item.fix} onChange={(e) => onChange({ fix: e.target.value })} maxLength={100} />
          </div>
        </>
      )}

      {item.kind === "blank" && (
        <div className="game-form-row">
          <div className="field">
            <label>정답 (여러 개면 쉼표로)</label>
            <input
              type="text"
              defaultValue={item.answers.join(", ")}
              onChange={(e) => onChange({ answers: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
              maxLength={200}
            />
          </div>
          <div className="field">
            <label>힌트 (선택)</label>
            <input type="text" value={item.hint} onChange={(e) => onChange({ hint: e.target.value })} maxLength={100} placeholder="예: live를 알맞은 형태로" />
          </div>
        </div>
      )}

      {item.kind === "card" && (
        <>
          <div className="game-form-row">
            <div className="field">
              <label>정답 카드 (문장에 쓰인 문법)</label>
              <input type="text" value={item.answer} onChange={(e) => onChange({ answer: e.target.value })} maxLength={60} />
            </div>
            <div className="field">
              <label>강조할 부분 (선택)</label>
              <input type="text" value={item.highlight} onChange={(e) => onChange({ highlight: e.target.value })} maxLength={100} />
            </div>
          </div>
          <div className="field">
            <label>오답 카드 3개</label>
            <div className="game-form-row">
              {[0, 1, 2].map((k) => (
                <input
                  key={k}
                  type="text"
                  value={item.wrongs[k] || ""}
                  maxLength={60}
                  onChange={(e) => {
                    const w = [...item.wrongs];
                    w[k] = e.target.value;
                    onChange({ wrongs: w });
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {item.kind !== "speed" && (
      <div className="game-form-row">
        <div className="field" style={{ marginBottom: 0 }}>
          <label>해석 (선택)</label>
          <input type="text" value={item.korean} onChange={(e) => onChange({ korean: e.target.value })} maxLength={300} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>해설 (선택)</label>
          <input type="text" value={item.explanation} onChange={(e) => onChange({ explanation: e.target.value })} maxLength={400} />
        </div>
      </div>
      )}
    </>
  );
}
