"use client";

import { useState } from "react";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";

const makeEmptyPoint = () => ({
  id: crypto.randomUUID(),
  korean: "",
  modelAnswer: "",
  grammarCategory: "",
  customCategory: "",
  grammarDetail: "",
});

// 수업 생성(app/admin/page.js)과 수업 수정(app/admin/lessons/[id]/edit/page.js)이
// 공유하는 폼입니다. 저장 동작(Firestore addDoc/updateDoc)은 부모가 onSave로 받아
// 처리하고, 이 컴포넌트는 입력값 관리 + 검증 + AI 자동 생성만 담당합니다.
export default function LessonForm({
  initialTitle = "",
  initialBodyText = "",
  initialPoints = null,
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
  const [formError, setFormError] = useState("");

  const [genCount, setGenCount] = useState(5);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");

  function updatePoint(id, field, value) {
    setPoints((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  }

  function addPoint() {
    setPoints((prev) => [...prev, makeEmptyPoint()]);
  }

  function removePoint(id) {
    setPoints((prev) => (prev.length === 1 ? prev : prev.filter((p) => p.id !== id)));
  }

  const hasPointContent = points.some((p) => p.korean.trim() || p.modelAnswer.trim());

  async function handleGenerate() {
    setGenError("");

    if (!bodyText.trim()) {
      setGenError("본문을 먼저 입력해야 문장을 추천받을 수 있습니다.");
      return;
    }

    if (
      hasPointContent &&
      !window.confirm(
        "이미 입력된 문장이 있습니다. 자동 생성하면 아래 문장 목록이 전부 교체됩니다. 계속할까요?"
      )
    ) {
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch("/api/generate-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bodyText, count: genCount }),
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        setGenError(data.error || "생성 중 오류가 발생했습니다.");
        return;
      }

      if (!data.items || data.items.length === 0) {
        setGenError("본문에서 문장을 뽑아내지 못했습니다. 본문을 더 길게 입력해보세요.");
        return;
      }

      const knownCategories = GRAMMAR_CATEGORIES.filter((c) => c !== OTHER_CATEGORY);

      const newPoints = data.items.map((it) => {
        const isKnown = knownCategories.includes(it.grammarCategory);
        return {
          id: crypto.randomUUID(),
          korean: it.korean,
          modelAnswer: it.englishSentence,
          grammarCategory: isKnown ? it.grammarCategory : OTHER_CATEGORY,
          customCategory: isKnown ? "" : it.grammarCategory,
          grammarDetail: it.grammarDetail || "",
        };
      });

      setPoints(newPoints);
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
        "제목, 본문, 그리고 최소 1개의 문법 문장(문법 카테고리 선택 포함)이 필요합니다."
      );
      return;
    }

    onSave({
      title: title.trim(),
      bodyText: bodyText.trim(),
      grammarPoints: cleanPoints.map((p, i) => ({ id: `gp${i}`, ...p })),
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
        <label style={{ marginBottom: 8 }}>문장 자동 추천</label>
        <p className="muted" style={{ marginBottom: 12 }}>
          본문에서 AI가 문법 학습 가치가 높은 문장을 골라 문제를 자동으로 만들어줍니다.
          생성 후에도 자유롭게 수정·삭제할 수 있어요.
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label htmlFor="genCount" style={{ marginBottom: 0 }}>개수</label>
          <input
            id="genCount"
            type="text"
            inputMode="numeric"
            value={genCount}
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9]/g, "");
              setGenCount(v === "" ? "" : Math.min(20, Number(v)));
            }}
            style={{ width: 70 }}
          />
          <button
            type="button"
            className="btn btn-accent"
            onClick={handleGenerate}
            disabled={generating || !genCount}
          >
            {generating ? "생성 중..." : "AI로 문장 추천받기"}
          </button>
        </div>
        {genError && <p className="error-text">{genError}</p>}
      </div>

      <h3 style={{ marginTop: 24 }}>문법 문장</h3>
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
        + 문법 문장 추가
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
