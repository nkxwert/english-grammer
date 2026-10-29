"use client";

import { adminFetch } from "@/lib/adminFetch";

// 순서 맞추기 문제도 단어 넣기처럼 단어별 "변형" 설정을 가질 수 있습니다.
// (수능 "주어진 단어를 배열하되 필요시 형태를 변형하시오" 문제 형식)
export function tokenizeForOrder(sentence) {
  return sentence
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, i) => ({ key: i, word: raw, transform: false, boxWord: raw, expanded: false }));
}

// 저장된 순서 맞추기 문제(words: [{answer, boxWord}])를 다시 편집 가능한
// {sentence, tokens} 형태로 되돌립니다.
export function orderWordsToEditable(words) {
  const sentence = (words || []).map((w) => w.answer).join(" ");
  const tokens = (words || []).map((w, i) => ({
    key: i,
    word: w.answer,
    transform: w.boxWord !== w.answer,
    boxWord: w.boxWord,
    expanded: false,
  }));
  return { sentence, tokens };
}

export default function OrderQuestionEditor({ sentence, tokens, onChangeSentence, onChangeTokens, onRemove }) {
  function handleSentenceChange(value) {
    onChangeSentence(value);
    onChangeTokens(tokenizeForOrder(value));
  }

  function toggleExpanded(key) {
    onChangeTokens(tokens.map((t) => (t.key === key ? { ...t, expanded: !t.expanded } : t)));
  }

  async function requestTransform(key) {
    const target = tokens.find((t) => t.key === key);
    onChangeTokens(tokens.map((t) => (t.key === key ? { ...t, suggesting: true } : t)));

    try {
      const res = await adminFetch("/api/suggest-base-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: target.word, sentence }),
      });
      const data = await res.json();
      onChangeTokens((prev) =>
        prev.map((t) =>
          t.key === key
            ? { ...t, transform: true, boxWord: data.baseForm || t.word, suggesting: false }
            : t
        )
      );
    } catch (err) {
      onChangeTokens((prev) => prev.map((t) => (t.key === key ? { ...t, suggesting: false } : t)));
    }
  }

  function cancelTransform(key) {
    onChangeTokens(
      tokens.map((t) => (t.key === key ? { ...t, transform: false, boxWord: t.word } : t))
    );
  }

  function updateBoxWord(key, value) {
    onChangeTokens(tokens.map((t) => (t.key === key ? { ...t, boxWord: value } : t)));
  }

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>정답 문장 (그대로 입력하면 단어 단위로 섞여서 출제됩니다)</label>
        <textarea
          value={sentence}
          onChange={(e) => handleSentenceChange(e.target.value)}
          rows={2}
          placeholder="예: I bought some cakes"
        />
      </div>

      {tokens.length > 0 && (
        <div className="field">
          <label>단어를 눌러서 변형이 필요한 단어를 지정하세요</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {tokens.map((t) => (
              <div key={t.key}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => toggleExpanded(t.key)}
                  style={{
                    borderColor: t.transform ? "var(--accent)" : "var(--line)",
                    color: t.transform ? "var(--accent)" : "inherit",
                  }}
                >
                  {t.transform ? `${t.word} → ${t.boxWord}` : t.word}
                </button>

                {t.expanded && (
                  <div style={{ marginTop: 6, fontSize: 13 }}>
                    {!t.transform ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => requestTransform(t.key)}
                        disabled={t.suggesting}
                        style={{ fontSize: 12, padding: "4px 8px" }}
                      >
                        {t.suggesting ? "AI 제안 받는 중..." : "AI로 변형하기"}
                      </button>
                    ) : (
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <input
                          type="text"
                          value={t.boxWord}
                          onChange={(e) => updateBoxWord(t.key, e.target.value)}
                          placeholder="박스에 보여줄 단어"
                          style={{ fontSize: 13, padding: "4px 6px", width: 110 }}
                        />
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => cancelTransform(t.key)}
                          style={{ fontSize: 12, padding: "4px 8px" }}
                        >
                          변형 취소
                        </button>
                      </div>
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
