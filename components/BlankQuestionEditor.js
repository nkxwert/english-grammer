"use client";

import { adminFetch } from "@/lib/adminFetch";

// 문장을 공백 기준으로 토큰화하고, 각 토큰의 뒤에 붙은 문장부호(.,!?;:)는
// 분리해서 따로 보관합니다 (정답 비교 시 문장부호가 방해되지 않도록).
export function tokenizeForBlanks(sentence) {
  return sentence
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, i) => {
      const m = raw.match(/^([^.,!?;:]*)([.,!?;:]*)$/);
      // "..." 처럼 문장부호만 있는 토큰은 core가 비어서 문장부호가 두 번 붙는
      // 문제가 있었으므로, 그때는 토큰 전체를 core로 보고 trailing은 비웁니다.
      const hasCore = !!(m && m[1]);
      const core = hasCore ? m[1] : raw;
      const trailing = hasCore ? m[2] : "";
      return { key: i, core, trailing, isBlank: false, transform: false, boxWord: core };
    });
}

export default function BlankQuestionEditor({ sentence, tokens, onChangeSentence, onChangeTokens, onRemove }) {
  function handleSentenceChange(value) {
    onChangeSentence(value);
    onChangeTokens(tokenizeForBlanks(value));
  }

  function toggleBlank(key) {
    onChangeTokens(
      tokens.map((t) =>
        t.key === key ? { ...t, isBlank: !t.isBlank, transform: false, boxWord: t.core } : t
      )
    );
  }

  async function toggleTransform(key) {
    const target = tokens.find((t) => t.key === key);
    const turningOn = !target.transform;

    onChangeTokens(
      tokens.map((t) =>
        t.key === key ? { ...t, transform: turningOn, boxWord: t.core, suggesting: turningOn } : t
      )
    );

    if (!turningOn) return;

    try {
      const res = await adminFetch("/api/suggest-base-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: target.core, sentence }),
      });
      const data = await res.json();
      onChangeTokens((prevTokens) =>
        prevTokens.map((t) =>
          t.key === key ? { ...t, boxWord: data.baseForm || t.core, suggesting: false } : t
        )
      );
    } catch (err) {
      onChangeTokens((prevTokens) =>
        prevTokens.map((t) => (t.key === key ? { ...t, suggesting: false } : t))
      );
    }
  }

  function updateBoxWord(key, value) {
    onChangeTokens(tokens.map((t) => (t.key === key ? { ...t, boxWord: value } : t)));
  }

  const blankCount = tokens.filter((t) => t.isBlank).length;

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>문장</label>
        <textarea
          value={sentence}
          onChange={(e) => handleSentenceChange(e.target.value)}
          rows={2}
          placeholder="예: I love some flowers."
        />
        {/_{2,}/.test(sentence) && (
          <p className="error-text">
            밑줄(___)은 직접 입력하지 마세요. 문장은 빈칸 없이 그대로 쓰고, 아래
            단어 목록에서 빈칸으로 만들 단어를 눌러 지정해주세요.
          </p>
        )}
      </div>

      {tokens.length > 0 && (
        <div className="field">
          <label>빈칸으로 만들 단어를 누르세요 ({blankCount}개 선택됨)</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {tokens.map((t) => (
              <div key={t.key}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => toggleBlank(t.key)}
                  style={{
                    borderColor: t.isBlank ? "var(--accent)" : "var(--line)",
                    color: t.isBlank ? "var(--accent)" : "inherit",
                  }}
                >
                  {t.core}
                  {t.trailing}
                </button>
                {t.isBlank && (
                  <div style={{ marginTop: 6, fontSize: 13 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 0 }}>
                      <input
                        type="checkbox"
                        checked={t.transform}
                        onChange={() => toggleTransform(t.key)}
                        style={{ width: "auto" }}
                      />
                      변형 (AI가 원형 제안)
                    </label>
                    {t.transform && (
                      <input
                        type="text"
                        value={t.suggesting ? "" : t.boxWord}
                        onChange={(e) => updateBoxWord(t.key, e.target.value)}
                        placeholder={t.suggesting ? "AI가 원형을 제안 받는 중..." : "박스에 보여줄 단어"}
                        disabled={t.suggesting}
                        style={{ marginTop: 4, fontSize: 13, padding: "4px 6px" }}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <button type="button" className="btn btn-outline" onClick={onRemove} style={{ marginTop: 8 }}>
        이 문제 삭제
      </button>
    </div>
  );
}
