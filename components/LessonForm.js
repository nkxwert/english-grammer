"use client";

import { useState } from "react";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";
import BlankQuestionEditor, { tokenizeForBlanks } from "@/components/BlankQuestionEditor";
import OrderQuestionEditor, { tokenizeForOrder } from "@/components/OrderQuestionEditor";

const makeEmptyPoint = () => ({
  id: crypto.randomUUID(),
  korean: "",
  modelAnswer: "",
  grammarCategory: "",
  customCategory: "",
  grammarDetail: "",
});

const makeEmptyBlankQuestion = () => ({
  id: crypto.randomUUID(),
  sentence: "",
  tokens: [],
});

const makeEmptyOrderQuestion = () => ({
  id: crypto.randomUUID(),
  sentence: "",
  tokens: [],
});

// 저장된 blank 문제(parts)를 다시 편집 가능한 {sentence, tokens} 형태로 되돌립니다.
// (app/admin/lessons/[id]/edit/page.js에서 기존 수업을 불러올 때 사용)
export function partsToEditable(parts) {
  const sentence = parts
    .map((p) => (p.type === "text" ? p.value : p.answer + (p.trailing || "")))
    .join(" ");
  const tokens = tokenizeForBlanks(sentence).map((t, i) => {
    const part = parts[i];
    if (part && part.type === "blank") {
      return { ...t, isBlank: true, transform: part.boxWord !== part.answer, boxWord: part.boxWord };
    }
    return t;
  });
  return { sentence, tokens };
}

function buildBlankParts(tokens) {
  let blankIdx = 0;
  return tokens.map((t) => {
    if (t.isBlank) {
      const part = {
        type: "blank",
        id: `b${blankIdx}`,
        answer: t.core,
        boxWord: (t.boxWord || t.core).trim() || t.core,
        trailing: t.trailing,
      };
      blankIdx += 1;
      return part;
    }
    return { type: "text", value: t.core + t.trailing };
  });
}

// AI가 알려준 {word, transform, boxWord} 목록을 문장을 토큰화한 뒤 매칭해서
// isBlank/transform/boxWord를 채웁니다. 같은 단어가 여러 번 나오면 앞에서부터 매칭.
function applyAiBlanks(sentence, blanksSpec) {
  const tokens = tokenizeForBlanks(sentence);
  const claimed = new Set();
  (blanksSpec || []).forEach((b) => {
    const wordLower = String(b.word || "").toLowerCase();
    const match = tokens.find((t) => !claimed.has(t.key) && t.core.toLowerCase() === wordLower);
    if (match) {
      claimed.add(match.key);
      match.isBlank = true;
      match.transform = !!b.transform;
      match.boxWord = String(b.boxWord || match.core).trim() || match.core;
    }
  });
  return tokens;
}

// 수업 생성(app/admin/page.js)과 수업 수정(app/admin/lessons/[id]/edit/page.js)이
// 공유하는 폼입니다. 저장 동작(Firestore addDoc/updateDoc)은 부모가 onSave로 받아
// 처리하고, 이 컴포넌트는 입력값 관리 + 검증 + AI 자동 생성만 담당합니다.
export default function LessonForm({
  initialTitle = "",
  initialBodyText = "",
  initialPoints = null,
  initialBlankQuestions = null,
  initialOrderQuestions = null,
  initialShowTransformHint = false,
  onSave,
  saving = false,
  saveError = "",
  saveLabel = "저장",
}) {
  const [title, setTitle] = useState(initialTitle);
  const [bodyText, setBodyText] = useState(initialBodyText);
  const [points, setPoints] = useState(
    initialPoints && initialPoints.length ? initialPoints : [makeEmptyPoint()]
  );
  const [blankQuestions, setBlankQuestions] = useState(initialBlankQuestions || []);
  const [orderQuestions, setOrderQuestions] = useState(initialOrderQuestions || []);
  const [showTransformHint, setShowTransformHint] = useState(initialShowTransformHint);
  const [formError, setFormError] = useState("");

  const [translationCount, setTranslationCount] = useState(5);
  const [orderCount, setOrderCount] = useState(3);
  const [blankCount, setBlankCount] = useState(3);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");

  // ---- 영작 문제 ----
  function updatePoint(id, field, value) {
    setPoints((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  }
  function addPoint() {
    setPoints((prev) => [...prev, makeEmptyPoint()]);
  }
  function removePoint(id) {
    setPoints((prev) => (prev.length === 1 ? prev : prev.filter((p) => p.id !== id)));
  }

  // ---- 단어 넣기 문제 ----
  function addBlankQuestion() {
    setBlankQuestions((prev) => [...prev, makeEmptyBlankQuestion()]);
  }
  function removeBlankQuestion(id) {
    setBlankQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateBlankSentence(id, sentence) {
    setBlankQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, sentence } : q)));
  }
  function updateBlankTokens(id, tokensOrUpdater) {
    setBlankQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const newTokens =
          typeof tokensOrUpdater === "function" ? tokensOrUpdater(q.tokens) : tokensOrUpdater;
        return { ...q, tokens: newTokens };
      })
    );
  }

  // ---- 순서 맞추기 문제 ----
  function addOrderQuestion() {
    setOrderQuestions((prev) => [...prev, makeEmptyOrderQuestion()]);
  }
  function removeOrderQuestion(id) {
    setOrderQuestions((prev) => prev.filter((q) => q.id !== id));
  }
  function updateOrderSentence(id, sentence) {
    setOrderQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, sentence } : q)));
  }
  function updateOrderTokens(id, tokensOrUpdater) {
    setOrderQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const newTokens =
          typeof tokensOrUpdater === "function" ? tokensOrUpdater(q.tokens) : tokensOrUpdater;
        return { ...q, tokens: newTokens };
      })
    );
  }

  const hasAnyExistingContent =
    points.some((p) => p.korean.trim() || p.modelAnswer.trim()) ||
    blankQuestions.some((q) => q.sentence.trim()) ||
    orderQuestions.some((q) => q.sentence.trim());

  async function handleGenerateAll() {
    setGenError("");

    if (!bodyText.trim()) {
      setGenError("본문을 먼저 입력해야 문제를 만들 수 있습니다.");
      return;
    }

    const tCount = Number(translationCount) || 0;
    const oCount = Number(orderCount) || 0;
    const bCount = Number(blankCount) || 0;

    if (tCount + oCount + bCount === 0) {
      setGenError("최소 한 유형은 1개 이상이어야 합니다.");
      return;
    }

    if (
      hasAnyExistingContent &&
      !window.confirm(
        "이미 입력된 문제가 있습니다. 자동 생성하면 개수를 지정한 유형의 목록이 전부 교체됩니다. 계속할까요?"
      )
    ) {
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch("/api/generate-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bodyText,
          translationCount: tCount,
          orderCount: oCount,
          blankCount: bCount,
        }),
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        setGenError(data.detail ? `${data.error} (${data.detail})` : data.error || "생성 중 오류가 발생했습니다.");
        return;
      }

      const knownCategories = GRAMMAR_CATEGORIES.filter((c) => c !== OTHER_CATEGORY);

      if (tCount > 0 && data.translation && data.translation.length > 0) {
        setPoints(
          data.translation.map((it) => {
            const isKnown = knownCategories.includes(it.grammarCategory);
            return {
              id: crypto.randomUUID(),
              korean: it.korean,
              modelAnswer: it.englishSentence,
              grammarCategory: isKnown ? it.grammarCategory : OTHER_CATEGORY,
              customCategory: isKnown ? "" : it.grammarCategory,
              grammarDetail: it.grammarDetail || "",
            };
          })
        );
      }

      if (oCount > 0 && data.order && data.order.length > 0) {
        setOrderQuestions(
          data.order.map((it) => ({
            id: crypto.randomUUID(),
            sentence: it.sentence,
            tokens: tokenizeForOrder(it.sentence),
          }))
        );
      }

      if (bCount > 0 && data.blank && data.blank.length > 0) {
        setBlankQuestions(
          data.blank.map((it) => ({
            id: crypto.randomUUID(),
            sentence: it.sentence,
            tokens: applyAiBlanks(it.sentence, it.blanks),
          }))
        );
      }

      const requestedResults = [];
      if (tCount > 0) requestedResults.push((data.translation || []).length > 0);
      if (oCount > 0) requestedResults.push((data.order || []).length > 0);
      if (bCount > 0) requestedResults.push((data.blank || []).length > 0);

      if (requestedResults.length > 0 && !requestedResults.some(Boolean)) {
        setGenError("본문에서 문제를 뽑아내지 못했습니다. 본문을 더 길게 입력해보세요.");
      }
    } catch (err) {
      setGenError("생성 중 오류가 발생했습니다: " + err.message);
    } finally {
      setGenerating(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError("");

    const cleanPoints = points
      .map((p) => {
        const resolvedCategory =
          p.grammarCategory === OTHER_CATEGORY ? p.customCategory.trim() : p.grammarCategory;
        return {
          korean: p.korean.trim(),
          modelAnswer: p.modelAnswer.trim(),
          grammarCategory: resolvedCategory,
          grammarDetail: p.grammarDetail.trim(),
        };
      })
      .filter((p) => p.korean && p.modelAnswer && p.grammarCategory);

    if (!title.trim() || !bodyText.trim() || cleanPoints.length === 0) {
      setFormError(
        "제목, 본문, 그리고 최소 1개의 영작 문장(문법 카테고리 선택 포함)이 필요합니다."
      );
      return;
    }

    const cleanBlankQuestions = blankQuestions
      .filter((q) => q.sentence.trim() && q.tokens.some((t) => t.isBlank))
      .map((q, i) => ({ id: `bq${i}`, parts: buildBlankParts(q.tokens) }));

    const cleanOrderQuestions = orderQuestions
      .filter((q) => q.tokens && q.tokens.length >= 2)
      .map((q, i) => ({
        id: `oq${i}`,
        words: q.tokens.map((t) => ({
          answer: t.word,
          boxWord: (t.boxWord || t.word).trim() || t.word,
        })),
      }));

    onSave({
      title: title.trim(),
      bodyText: bodyText.trim(),
      grammarPoints: cleanPoints.map((p, i) => ({ id: `gp${i}`, ...p })),
      blankQuestions: cleanBlankQuestions,
      orderQuestions: cleanOrderQuestions,
      showTransformHint,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="card">
      <div className="field">
        <label htmlFor="title">수업 제목</label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: Lesson 4 - 현재완료"
        />
      </div>
      <div className="field">
        <label htmlFor="bodyText">수업 본문 (영어)</label>
        <textarea
          id="bodyText"
          value={bodyText}
          onChange={(e) => setBodyText(e.target.value)}
          rows={6}
          placeholder="교과서 본문을 붙여넣으세요."
        />
      </div>

      <div className="card" style={{ background: "var(--paper)", marginBottom: 20 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", marginBottom: 0 }}>
          <input
            type="checkbox"
            checked={showTransformHint}
            onChange={(e) => setShowTransformHint(e.target.checked)}
            style={{ width: "auto" }}
          />
          변형 포함 안내 문구 표시
        </label>
        <p className="muted" style={{ marginTop: 8 }}>
          켜면, 순서 맞추기나 단어 넣기 문제 중 "변형"이 걸린 단어가 하나라도 있는
          문제마다 "단, 변형이 포함되어 있음"이라는 문구가 학생 화면에 함께
          나타납니다. 문제 하나하나 따로 설정하는 게 아니라 이 스위치 하나로 수업
          전체에 적용돼요.
        </p>
      </div>

      <div className="card" style={{ background: "var(--paper)", marginBottom: 20 }}>
        <label style={{ marginBottom: 8 }}>AI로 문제 만들기</label>
        <p className="muted" style={{ marginBottom: 12 }}>
          본문에서 유형별로 지정한 개수만큼 문제를 자동으로 만들어줍니다. 개수를 0으로
          두면 그 유형은 생성하지 않고 기존 목록을 그대로 둡니다. 생성 후에도 자유롭게
          수정·삭제할 수 있어요.
        </p>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <label htmlFor="translationCount" style={{ marginBottom: 4 }}>영작 개수</label>
            <input
              id="translationCount"
              type="text"
              inputMode="numeric"
              value={translationCount}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9]/g, "");
                setTranslationCount(v === "" ? "" : Math.min(20, Number(v)));
              }}
              style={{ width: 70 }}
            />
          </div>
          <div>
            <label htmlFor="orderCount" style={{ marginBottom: 4 }}>순서 맞추기 개수</label>
            <input
              id="orderCount"
              type="text"
              inputMode="numeric"
              value={orderCount}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9]/g, "");
                setOrderCount(v === "" ? "" : Math.min(20, Number(v)));
              }}
              style={{ width: 70 }}
            />
          </div>
          <div>
            <label htmlFor="blankCount" style={{ marginBottom: 4 }}>단어 넣기 개수</label>
            <input
              id="blankCount"
              type="text"
              inputMode="numeric"
              value={blankCount}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9]/g, "");
                setBlankCount(v === "" ? "" : Math.min(20, Number(v)));
              }}
              style={{ width: 70 }}
            />
          </div>
        </div>
        <button type="button" className="btn btn-accent" onClick={handleGenerateAll} disabled={generating}>
          {generating ? "생성 중..." : "AI로 문제 만들기"}
        </button>
        {genError && <p className="error-text">{genError}</p>}
      </div>

      <h3 style={{ marginTop: 24 }}>영작 문제</h3>
      {points.map((p, idx) => (
        <div key={p.id} className="card" style={{ marginBottom: 12, background: "var(--paper)" }}>
          <div className="field">
            <label>한국어 문장 (문제로 제시됨) #{idx + 1}</label>
            <textarea
              value={p.korean}
              onChange={(e) => updatePoint(p.id, "korean", e.target.value)}
              rows={2}
              placeholder="예: 그녀는 지난주부터 계속 아팠다."
            />
          </div>
          <div className="field">
            <label>모범 영어 답안</label>
            <textarea
              value={p.modelAnswer}
              onChange={(e) => updatePoint(p.id, "modelAnswer", e.target.value)}
              rows={2}
              placeholder="예: She has been sick since last week."
            />
          </div>
          <div className="field">
            <label>문법 카테고리 (고등학교 문법 기준)</label>
            <select
              value={p.grammarCategory}
              onChange={(e) => updatePoint(p.id, "grammarCategory", e.target.value)}
            >
              <option value="">선택하세요</option>
              {GRAMMAR_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          {p.grammarCategory === OTHER_CATEGORY && (
            <div className="field">
              <label>카테고리 직접 입력</label>
              <input
                type="text"
                value={p.customCategory}
                onChange={(e) => updatePoint(p.id, "customCategory", e.target.value)}
                placeholder="예: 원인/결과 접속사 (so that)"
              />
            </div>
          )}
          <div className="field">
            <label>세부 설명 (선택)</label>
            <input
              type="text"
              value={p.grammarDetail}
              onChange={(e) => updatePoint(p.id, "grammarDetail", e.target.value)}
              placeholder="예: have/has + p.p. + since (계속 용법)"
            />
          </div>
          {points.length > 1 && (
            <button type="button" className="btn btn-outline" onClick={() => removePoint(p.id)}>
              이 문장 삭제
            </button>
          )}
        </div>
      ))}
      <button type="button" className="btn btn-outline" onClick={addPoint}>
        + 영작 문제 추가
      </button>

      <h3 style={{ marginTop: 24 }}>순서 맞추기 문제 (선택)</h3>
      {orderQuestions.length === 0 && (
        <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
      )}
      {orderQuestions.map((q) => (
        <OrderQuestionEditor
          key={q.id}
          sentence={q.sentence}
          tokens={q.tokens}
          onChangeSentence={(v) => updateOrderSentence(q.id, v)}
          onChangeTokens={(t) => updateOrderTokens(q.id, t)}
          onRemove={() => removeOrderQuestion(q.id)}
        />
      ))}
      <button type="button" className="btn btn-outline" onClick={addOrderQuestion}>
        + 순서 맞추기 문제 추가
      </button>

      <h3 style={{ marginTop: 24 }}>단어 넣기 문제 (선택)</h3>
      {blankQuestions.length === 0 && (
        <p className="muted" style={{ marginBottom: 12 }}>아직 추가된 문제가 없습니다.</p>
      )}
      {blankQuestions.map((q) => (
        <BlankQuestionEditor
          key={q.id}
          sentence={q.sentence}
          tokens={q.tokens}
          onChangeSentence={(v) => updateBlankSentence(q.id, v)}
          onChangeTokens={(t) => updateBlankTokens(q.id, t)}
          onRemove={() => removeBlankQuestion(q.id)}
        />
      ))}
      <button type="button" className="btn btn-outline" onClick={addBlankQuestion}>
        + 단어 넣기 문제 추가
      </button>

      {formError && <p className="error-text">{formError}</p>}
      {saveError && <p className="error-text">{saveError}</p>}

      <div style={{ marginTop: 20 }}>
        <button type="submit" className="btn btn-accent" disabled={saving}>
          {saving ? "저장 중..." : saveLabel}
        </button>
      </div>
    </form>
  );
}
