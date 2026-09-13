"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import Link from "next/link";
import { auth, db } from "@/lib/firebase";
import { GRAMMAR_CATEGORIES, OTHER_CATEGORY } from "@/lib/grammarCategories";

const emptyPoint = () => ({
  id: crypto.randomUUID(),
  korean: "",
  modelAnswer: "",
  grammarCategory: "",
  customCategory: "",
  grammarDetail: "",
});

export default function AdminDashboard() {
  const router = useRouter();
  const [user, setUser] = useState(undefined); // undefined = 확인 중
  const [lessons, setLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);

  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [points, setPoints] = useState([emptyPoint()]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [newLessonId, setNewLessonId] = useState(null);

  const [genCount, setGenCount] = useState(5);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");

  const [aiSettings, setAiSettings] = useState(null); // null = 로딩 중
  const [savingAiSettings, setSavingAiSettings] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) router.push("/admin/login");
    });
    return unsub;
  }, [router]);

  useEffect(() => {
    if (!user) return;
    loadLessons();
    loadAiSettings();
  }, [user]);

  async function loadAiSettings() {
    try {
      const snap = await getDoc(doc(db, "settings", "ai"));
      setAiSettings(snap.exists() ? snap.data() : { enableThinking: false });
    } catch (err) {
      console.error(err);
      setAiSettings({ enableThinking: false });
    }
  }

  async function toggleThinking() {
    const next = { ...aiSettings, enableThinking: !aiSettings.enableThinking };
    setAiSettings(next); // 먼저 화면에 반영
    setSavingAiSettings(true);
    try {
      await setDoc(doc(db, "settings", "ai"), next, { merge: true });
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, enableThinking: !next.enableThinking })); // 실패 시 되돌리기
    } finally {
      setSavingAiSettings(false);
    }
  }

  async function loadLessons() {
    setLoadingLessons(true);
    const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    setLessons(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    setLoadingLessons(false);
  }

  function updatePoint(id, field, value) {
    setPoints((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
  }

  function addPoint() {
    setPoints((prev) => [...prev, emptyPoint()]);
  }

  function removePoint(id) {
    setPoints((prev) =>
      prev.length === 1 ? prev : prev.filter((p) => p.id !== id)
    );
  }

  const hasPointContent = points.some(
    (p) => p.korean.trim() || p.modelAnswer.trim()
  );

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

  async function handleCreateLesson(e) {
    e.preventDefault();
    setSaveError("");

    const cleanPoints = points
      .map((p) => {
        const resolvedCategory =
          p.grammarCategory === OTHER_CATEGORY
            ? p.customCategory.trim()
            : p.grammarCategory;
        return {
          korean: p.korean.trim(),
          modelAnswer: p.modelAnswer.trim(),
          grammarCategory: resolvedCategory,
          grammarDetail: p.grammarDetail.trim(),
        };
      })
      .filter((p) => p.korean && p.modelAnswer && p.grammarCategory);

    if (!title.trim() || !bodyText.trim() || cleanPoints.length === 0) {
      setSaveError(
        "제목, 본문, 그리고 최소 1개의 문법 문장(문법 카테고리 선택 포함)이 필요합니다."
      );
      return;
    }

    setSaving(true);
    try {
      const docRef = await addDoc(collection(db, "lessons"), {
        title: title.trim(),
        bodyText: bodyText.trim(),
        grammarPoints: cleanPoints.map((p, i) => ({ id: `gp${i}`, ...p })),
        createdAt: serverTimestamp(),
      });
      setNewLessonId(docRef.id);
      setTitle("");
      setBodyText("");
      setPoints([emptyPoint()]);
      loadLessons();
    } catch (err) {
      setSaveError("저장 중 오류가 발생했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand">영작 연습장 · 관리자</div>
        <div className="actions">
          <button onClick={() => signOut(auth)}>로그아웃</button>
        </div>
      </div>

      {newLessonId && (
        <div className="card" style={{ marginBottom: 24, borderColor: "var(--good)" }}>
          <p style={{ marginBottom: 8 }}>수업이 생성되었습니다. 학생에게 아래 링크를 공유하세요.</p>
          <p className="copy-link">{origin}/lesson/{newLessonId}</p>
        </div>
      )}

      {aiSettings && (
        <div className="section">
          <h1>AI 설정</h1>
          <div className="card">
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={!!aiSettings.enableThinking}
                onChange={toggleThinking}
                disabled={savingAiSettings}
                style={{ width: "auto" }}
              />
              Gemini 생각(thinking) 기능 사용
            </label>
            <p className="muted" style={{ marginTop: 8 }}>
              꺼두면(기본값) Gemini가 채점/문장 생성 전 내부 사고에 토큰을 쓰지 않고
              바로 답을 냅니다. 이 설정을 안 켜면 응답이 중간에 잘리는 문제를 피할 수
              있어요. 켜면 채점 품질이 조금 더 좋아질 수 있지만 토큰(비용)도 더 들고,
              토큰이 부족하면 다시 응답이 잘릴 수 있습니다. Anthropic을 쓰는 경우엔
              이 설정과 무관합니다. 저장은 즉시 반영되며 재배포가 필요 없습니다.
            </p>
          </div>
        </div>
      )}

      <div className="section">
        <h1>새 수업 만들기</h1>
        <form onSubmit={handleCreateLesson} className="card">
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
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => removePoint(p.id)}
                >
                  이 문장 삭제
                </button>
              )}
            </div>
          ))}

          <button type="button" className="btn btn-outline" onClick={addPoint}>
            + 문법 문장 추가
          </button>

          {saveError && <p className="error-text">{saveError}</p>}

          <div style={{ marginTop: 20 }}>
            <button type="submit" className="btn btn-accent" disabled={saving}>
              {saving ? "저장 중..." : "수업 저장"}
            </button>
          </div>
        </form>
      </div>

      <div className="section">
        <h1>수업 목록</h1>
        {loadingLessons ? (
          <p className="muted">불러오는 중...</p>
        ) : lessons.length === 0 ? (
          <p className="muted">아직 만든 수업이 없습니다.</p>
        ) : (
          <div className="card">
            {lessons.map((l) => (
              <div key={l.id} className="lesson-list-item">
                <div>
                  <div style={{ fontWeight: 500 }}>{l.title}</div>
                  <div className="muted">문법 문장 {l.grammarPoints?.length ?? 0}개</div>
                </div>
                <Link href={`/admin/lessons/${l.id}`} className="btn btn-outline">
                  제출 현황
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
