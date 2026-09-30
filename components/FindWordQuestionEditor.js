"use client";

import { tokenizeForBlanks } from "@/components/BlankQuestionEditor";
import PassagePicker from "@/components/PassagePicker";
import SavePassageButton from "@/components/SavePassageButton";

export default function FindWordQuestionEditor({ passage, tokens, onChangePassage, onChangeTokens, onRemove }) {
  function handlePassageChange(value) {
    onChangePassage(value);
    onChangeTokens(tokenizeForBlanks(value));
  }

  function toggleBlank(key) {
    onChangeTokens(tokens.map((t) => (t.key === key ? { ...t, isBlank: !t.isBlank } : t)));
  }

  // 같은 단어(대소문자 무시)가 본문에 몇 번 나오는지 세서, 1번만 나오면
  // "본문 다른 곳에서 찾을 단어"가 없다는 뜻이므로 경고를 보여줍니다.
  function occurrenceCount(core) {
    return tokens.filter((t) => t.core.toLowerCase() === core.toLowerCase()).length;
  }

  const blankCount = tokens.filter((t) => t.isBlank).length;

  return (
    <div className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
      <div className="field">
        <label>본문</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <PassagePicker onSelect={(content) => handlePassageChange(content)} />
          <SavePassageButton content={passage} />
        </div>
        <textarea
          value={passage}
          onChange={(e) => handlePassageChange(e.target.value)}
          rows={6}
          placeholder="학생이 읽고 빈칸에 맞는 단어를 찾아 쓸 본문을 입력하세요."
        />
      </div>

      {tokens.length > 0 && (
        <div className="field">
          <label>빈칸으로 만들 단어를 누르세요 ({blankCount}개 선택됨)</label>
          <p className="muted" style={{ marginBottom: 8 }}>
            참고 단어 박스 없이, 학생이 본문 다른 곳에서 같은 단어를 찾아 써야 하므로
            본문에 최소 2번 이상 등장하는 단어를 고르세요.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {tokens.map((t) => {
              const count = occurrenceCount(t.core);
              return (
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
                  {t.isBlank && count < 2 && (
                    <p className="error-text" style={{ fontSize: 12, marginTop: 4, maxWidth: 120 }}>
                      본문에 한 번만 나와서 찾을 수 없어요
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <button type="button" className="btn btn-outline" onClick={onRemove} style={{ marginTop: 8 }}>
        이 문제 삭제
      </button>
    </div>
  );
}
