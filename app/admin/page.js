"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import Link from "next/link";
import { auth, db } from "@/lib/firebase";
import LessonForm from "@/components/LessonForm";

// 정렬 우선순위: 숨긴 수업은 맨 아래 → 관리자가 지정한 순서(order) → 최신순(생성일)
// order가 없는 수업은 무한대로 취급해서 순서 지정된 수업들보다 뒤로 밀립니다.
function sortLessons(a, b) {
  const ah = a.hidden ? 1 : 0;
  const bh = b.hidden ? 1 : 0;
  if (ah !== bh) return ah - bh;

  const ao = a.order ?? Number.MAX_SAFE_INTEGER;
  const bo = b.order ?? Number.MAX_SAFE_INTEGER;
  if (ao !== bo) return ao - bo;

  const at = a.createdAt?.toMillis?.() ?? 0;
  const bt = b.createdAt?.toMillis?.() ?? 0;
  return bt - at;
}

export default function AdminDashboard() {
  const router = useRouter();
  const [user, setUser] = useState(undefined); // undefined = 확인 중
  const [lessons, setLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [lessonsError, setLessonsError] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [newLessonId, setNewLessonId] = useState(null);
  const [formResetKey, setFormResetKey] = useState(0);

  const [aiSettings, setAiSettings] = useState(null); // null = 로딩 중
  const [savingAiSettings, setSavingAiSettings] = useState(false);
  const [aiSettingsError, setAiSettingsError] = useState("");
  const [lessonTab, setLessonTab] = useState("general");
  const [draggingId, setDraggingId] = useState(null);
  const [dragOrderIds, setDragOrderIds] = useState(null); // 드래그 중에만 사용하는 임시 순서
  const dragOrderRef = useRef(null);
  const rowRefs = useRef({});

  // 로그아웃 버튼으로 스스로 로그아웃한 경우엔 홈으로, 세션 만료 등 다른 이유로
  // 로그인이 풀린 경우엔 그대로 로그인 화면으로 보내기 위한 구분용 플래그.
  const loggingOutRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) {
        router.push(loggingOutRef.current ? "/" : "/admin/login");
        loggingOutRef.current = false;
      }
    });
    return unsub;
  }, [router]);

  useEffect(() => {
    if (!user) return;
    loadLessons();
    loadAiSettings();
  }, [user]);

  async function loadLessons() {
    setLoadingLessons(true);
    setLessonsError("");
    try {
      const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort(sortLessons);
      setLessons(list);
    } catch (err) {
      console.error(err);
      setLessonsError("수업 목록을 불러오지 못했습니다: " + err.message);
    } finally {
      setLoadingLessons(false);
    }
  }

  async function loadAiSettings() {
    try {
      const snap = await getDoc(doc(db, "settings", "ai"));
      setAiSettings(snap.exists() ? snap.data() : { enableThinking: false, provider: null });
    } catch (err) {
      console.error(err);
      setAiSettings({ enableThinking: false, provider: null });
    }
  }

  async function toggleThinking() {
    const next = { ...aiSettings, enableThinking: !aiSettings.enableThinking };
    setAiSettings(next);
    setSavingAiSettings(true);
    setAiSettingsError("");
    try {
      await setDoc(doc(db, "settings", "ai"), next, { merge: true });
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, enableThinking: !next.enableThinking }));
      setAiSettingsError(
        "저장하지 못했습니다 (되돌려짐): " + err.message + " — Firestore 규칙에 settings 컬렉션이 등록되어 있는지 확인해주세요."
      );
    } finally {
      setSavingAiSettings(false);
    }
  }

  async function updateProvider(value) {
    const prevProvider = aiSettings.provider;
    const next = { ...aiSettings, provider: value || null };
    setAiSettings(next);
    setSavingAiSettings(true);
    setAiSettingsError("");
    try {
      await setDoc(doc(db, "settings", "ai"), next, { merge: true });
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, provider: prevProvider }));
      setAiSettingsError(
        "저장하지 못했습니다 (되돌려짐): " + err.message + " — Firestore 규칙에 settings 컬렉션이 등록되어 있는지 확인해주세요."
      );
    } finally {
      setSavingAiSettings(false);
    }
  }

  async function updateGradingMode(value) {
    const prevMode = aiSettings.gradingMode;
    const next = { ...aiSettings, gradingMode: value };
    setAiSettings(next);
    setSavingAiSettings(true);
    setAiSettingsError("");
    try {
      await setDoc(doc(db, "settings", "ai"), next, { merge: true });
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, gradingMode: prevMode }));
      setAiSettingsError(
        "저장하지 못했습니다 (되돌려짐): " + err.message + " — Firestore 규칙에 settings 컬렉션이 등록되어 있는지 확인해주세요."
      );
    } finally {
      setSavingAiSettings(false);
    }
  }

  async function handleCreateLesson(data) {
    setSaveError("");
    setSaving(true);
    try {
      const docRef = await addDoc(collection(db, "lessons"), {
        ...data,
        createdAt: serverTimestamp(),
      });
      setNewLessonId(docRef.id);
      setFormResetKey((k) => k + 1); // LessonForm을 다시 마운트해서 입력값 초기화
      loadLessons();
    } catch (err) {
      setSaveError("저장 중 오류가 발생했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteLesson(lessonId, title) {
    if (
      !window.confirm(
        `"${title}" 수업을 삭제할까요? 학생 제출 기록도 함께 삭제되며 되돌릴 수 없습니다.`
      )
    ) {
      return;
    }
    try {
      const subQ = query(collection(db, "submissions"), where("lessonId", "==", lessonId));
      const subSnap = await getDocs(subQ);
      await Promise.all(subSnap.docs.map((d) => deleteDoc(doc(db, "submissions", d.id))));
      await deleteDoc(doc(db, "lessons", lessonId));
      loadLessons();
    } catch (err) {
      alert("삭제 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function handleToggleHidden(lessonId, currentlyHidden) {
    try {
      await updateDoc(doc(db, "lessons", lessonId), { hidden: !currentlyHidden });
      loadLessons();
    } catch (err) {
      alert("변경 중 오류가 발생했습니다: " + err.message);
    }
  }

  // "≡" 손잡이를 누른 시점부터 손을 뗄 때까지 포인터를 추적해서, 다른 항목의
  // 세로 중간선을 넘으면 그 항목과 자리를 바꿉니다. 손을 떼면 그 순서 그대로
  // Firestore에 저장합니다. (HTML5 drag API는 모바일 터치에서 거의 동작하지
  // 않아서, 마우스/터치를 함께 지원하는 Pointer Events로 직접 구현했습니다.)
  function handleDragStart(e, lessonId, category) {
    e.preventDefault();
    const startIds = lessons
      .filter((l) => (l.category || "general") === category)
      .map((l) => l.id);

    dragOrderRef.current = startIds;
    setDraggingId(lessonId);
    setDragOrderIds(startIds);

    function onMove(ev) {
      const y = ev.touches ? ev.touches[0].clientY : ev.clientY;
      const prev = dragOrderRef.current;
      const idx = prev.indexOf(lessonId);
      if (idx === -1) return;

      let next = null;

      if (idx > 0) {
        const aboveRect = rowRefs.current[prev[idx - 1]]?.getBoundingClientRect();
        if (aboveRect && y < aboveRect.top + aboveRect.height / 2) {
          next = [...prev];
          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
        }
      }
      if (!next && idx < prev.length - 1) {
        const belowRect = rowRefs.current[prev[idx + 1]]?.getBoundingClientRect();
        if (belowRect && y > belowRect.top + belowRect.height / 2) {
          next = [...prev];
          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
        }
      }

      if (next) {
        dragOrderRef.current = next;
        setDragOrderIds(next);
      }
    }

    async function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);

      const finalIds = dragOrderRef.current;
      setDraggingId(null);
      setDragOrderIds(null);
      dragOrderRef.current = null;

      try {
        await Promise.all(
          finalIds.map((lid, i) => updateDoc(doc(db, "lessons", lid), { order: i }))
        );
        loadLessons();
      } catch (err) {
        alert("순서 변경 중 오류가 발생했습니다: " + err.message);
        loadLessons();
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  async function handleLogout() {
    loggingOutRef.current = true;
    await signOut(auth);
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
          <button onClick={handleLogout}>로그아웃</button>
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
            {aiSettingsError && <p className="error-text" style={{ marginBottom: 12 }}>{aiSettingsError}</p>}
            <label htmlFor="providerSelect">AI 제공자</label>
            <select
              id="providerSelect"
              value={aiSettings.provider || ""}
              onChange={(e) => updateProvider(e.target.value)}
              disabled={savingAiSettings}
            >
              <option value="">Vercel 환경변수 기본값 사용 (AI_PROVIDER)</option>
              <option value="anthropic">Claude (Anthropic)</option>
              <option value="gemini">Gemini</option>
            </select>
            <p className="muted" style={{ marginTop: 8, marginBottom: 16 }}>
              여기서 고르면 Vercel의 AI_PROVIDER 환경변수보다 우선 적용되고,
              재배포 없이 바로 반영됩니다. "환경변수 기본값 사용"을 선택하면
              다시 AI_PROVIDER 값을 따릅니다.
            </p>

            <label htmlFor="gradingModeSelect">영작 채점 방식</label>
            <select
              id="gradingModeSelect"
              value={aiSettings.gradingMode || "strict"}
              onChange={(e) => updateGradingMode(e.target.value)}
              disabled={savingAiSettings}
            >
              <option value="strict">엄격하게 (기존 방식 - 문장 전체 문법 확인)</option>
              <option value="lenient">관대하게 (뜻과 목표 문법만 맞으면 정답 처리)</option>
            </select>
            <p className="muted" style={{ marginTop: 8, marginBottom: 16 }}>
              "관대하게"를 고르면, 목표 문법을 올바르게 쓰고 뜻이 통하면 그 외
              사소한 실수(전치사, 관사, 철자 등)가 있어도 정답으로 인정합니다.
              "엄격하게"는 지금까지처럼 문장 전체의 문법도 함께 확인해서 채점합니다.
              이 설정도 재배포 없이 바로 적용됩니다.
            </p>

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
              바로 답을 냅니다. 켜면 채점 품질이 조금 더 좋아질 수 있지만 토큰(비용)도
              더 들고, 토큰이 부족하면 응답이 잘릴 수 있습니다. Claude를 쓰는
              경우엔 이 설정과 무관합니다. 저장은 즉시 반영되며 재배포가 필요 없습니다.
            </p>
          </div>
        </div>
      )}

      <div className="section">
        <h1>새 수업 만들기</h1>
        <LessonForm
          key={formResetKey}
          onSave={handleCreateLesson}
          saving={saving}
          saveError={saveError}
          saveLabel="수업 저장"
        />
      </div>

      <div className="section">
        <h1>수업 목록</h1>
        <p style={{ marginBottom: 12 }}>
          <Link href="/admin/submissions">여러 수업 제출 현황 한번에 보기 →</Link>
        </p>
        {lessonsError && <p className="error-text">{lessonsError}</p>}
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={lessonTab === "general" ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => setLessonTab("general")}
          >
            일반
          </button>
          <button
            type="button"
            className={lessonTab === "essay" ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => setLessonTab("essay")}
          >
            학교 논술형 ver
          </button>
        </div>
        {loadingLessons ? (
          <p className="muted">불러오는 중...</p>
        ) : (
          (() => {
            const filteredLessons = lessons.filter(
              (l) => (l.category || "general") === lessonTab
            );
            // 드래그 중이면 임시 순서(dragOrderIds)를, 아니면 평소 정렬 순서를 사용
            const displayLessons =
              dragOrderIds && filteredLessons.every((l) => dragOrderIds.includes(l.id))
                ? dragOrderIds.map((lid) => filteredLessons.find((l) => l.id === lid)).filter(Boolean)
                : filteredLessons;

            if (displayLessons.length === 0) {
              return <p className="muted">이 카테고리에는 아직 만든 수업이 없습니다.</p>;
            }
            return (
              <div className="card">
                {displayLessons.map((l) => (
                  <div
                    key={l.id}
                    ref={(el) => {
                      rowRefs.current[l.id] = el;
                    }}
                    className="lesson-list-item"
                    style={{ opacity: draggingId === l.id ? 0.5 : 1 }}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => handleDragStart(e, l.id, lessonTab)}
                      style={{
                        touchAction: "none",
                        cursor: "grab",
                        border: "none",
                        background: "none",
                        fontSize: 20,
                        color: "var(--muted)",
                        padding: "4px 10px",
                        flexShrink: 0,
                      }}
                      aria-label="드래그해서 순서 변경"
                    >
                      ≡
                    </button>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 500, color: l.hidden ? "var(--muted)" : "inherit" }}>
                        {l.title} {l.hidden && <span className="muted">(숨김)</span>}
                      </div>
                      <div className="muted">
                        문제{" "}
                        {(l.category === "essay"
                          ? (l.summaryQuestions?.length ?? 0) +
                            (l.findWordQuestions?.length ?? 0) +
                            (l.conditionQuestions?.length ?? 0)
                          : (l.grammarPoints?.length ?? 0) +
                            (l.blankQuestions?.length ?? 0) +
                            (l.orderQuestions?.length ?? 0))}
                        개
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <Link href={`/admin/lessons/${l.id}`} className="btn btn-outline">
                        제출 현황
                      </Link>
                      <Link href={`/admin/lessons/${l.id}/edit`} className="btn btn-outline">
                        수정
                      </Link>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleToggleHidden(l.id, l.hidden)}
                      >
                        {l.hidden ? "숨김 해제" : "숨기기"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleDeleteLesson(l.id, l.title)}
                      >
                        삭제
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()
        )}
      </div>
    </div>
  );
}
