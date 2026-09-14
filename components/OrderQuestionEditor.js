"use client";

// 순서 맞추기 문제도 단어 넣기처럼 단어별 "변형" 설정을 가질 수 있습니다.
// (수능 "주어진 단어를 배열하되 필요시 형태를 변형하시오" 문제 형식)
export function tokenizeForOrder(sentence) {
  return sentence
    .split(/\s+/)
    .filter(Boolean)
    .map((raw, i) => ({ key: i, word: raw, transform: false, boxWord: raw }));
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
  }));
  return { sentence, tokens };
}

export default function OrderQuestionEditor({ sentence, tokens, onChangeSentence, onChangeTokens, onRemove }) {
  function handleSentenceChange(value) {
    onChangeSentence(value);
    onChangeTokens(tokenizeForOrder(value));
  }

  async function toggleTransform(key) {
    const target = tokens.find((t) => t.key === key);
    const turningOn = !target.transform;

    onChangeTokens(
      tokens.map((t) =>
        t.key === key ? { ...t, transform: turningOn, boxWord: t.word, suggesting: turningOn } : t
      )
    );

    if (!turningOn) return;

    try {
      const res = await fetch("/api/suggest-base-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: target.word, sentence }),
      });
      const data = await res.json();
      onChangeTokens((prev) =>
        prev.map((t) => (t.key === key ? { ...t, boxWord: data.baseForm || t.word, suggesting: false } : t))
      );
    } catch (err) {
      onChangeTokens((prev) => prev.map((t) => (t.key === key ? { ...t, suggesting: false } : t)));
    }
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
          <label>단어별 설정 (형태를 바꿔서 제시하고 싶은 단어만 "변형" 체크)</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {tokens.map((t) => (
              <div key={t.key}>
                <div
                  className="btn btn-outline"
                  style={{ cursor: "default", borderColor: t.transform ? "var(--accent)" : "var(--line)" }}
                >
                  {t.word}
                </div>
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
