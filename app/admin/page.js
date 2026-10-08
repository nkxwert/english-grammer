"use client";

import { useEffect, useRef, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import { withTimeout } from "@/lib/withTimeout";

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
  const user = useAdminAuth();
  const [lessons, setLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [lessonsError, setLessonsError] = useState("");
  const [lessonTab, setLessonTab] = useState("general");
  const [draggingId, setDraggingId] = useState(null);
  const [dragOrderIds, setDragOrderIds] = useState(null); // 드래그 중에만 사용하는 임시 순서
  const dragOrderRef = useRef(null);
  const rowRefs = useRef({});

  const adminUid = user ? user.uid : null;
  useEffect(() => {
    if (!adminUid) return;
    loadLessons();
  }, [adminUid]);

  // silent=true면 목록을 그대로 둔 채 뒤에서 새로고침합니다 (숨기기/순서 변경 후
  // 화면 전체가 "불러오는 중..."으로 깜빡이지 않도록).
  async function loadLessons(silent = false) {
    if (!silent) setLoadingLessons(true);
    setLessonsError("");
    try {
      const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
      const snap = await withTimeout(getDocs(q));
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
      setLessons((prev) => prev.filter((l) => l.id !== lessonId));
    } catch (err) {
      alert("삭제 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function handleToggleHidden(lessonId, currentlyHidden) {
    try {
      await updateDoc(doc(db, "lessons", lessonId), { hidden: !currentlyHidden });
      setLessons((prev) =>
        prev.map((l) => (l.id === lessonId ? { ...l, hidden: !currentlyHidden } : l)).sort(sortLessons)
      );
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

      const finalIds = dragOrderRef.current || startIds;
      setDraggingId(null);
      setDragOrderIds(null);
      dragOrderRef.current = null;

      // 손잡이를 눌렀다 떼기만 하고 순서가 안 바뀌었으면 저장하지 않습니다.
      const changed = finalIds.some((lid, i) => lid !== startIds[i]);
      if (!changed) return;

      // 화면에 먼저 반영하고(깜빡임 방지), 바뀐 수업만 저장합니다.
      const orderMap = Object.fromEntries(finalIds.map((lid, i) => [lid, i]));
      setLessons((prev) =>
        prev
          .map((l) => (l.id in orderMap ? { ...l, order: orderMap[l.id] } : l))
          .sort(sortLessons)
      );

      try {
        const current = Object.fromEntries(lessons.map((l) => [l.id, l.order]));
        await Promise.all(
          finalIds
            .filter((lid, i) => current[lid] !== i)
            .map((lid, i) => updateDoc(doc(db, "lessons", lid), { order: orderMap[lid] }))
        );
      } catch (err) {
        alert("순서 변경 중 오류가 발생했습니다: " + err.message);
        loadLessons(true);
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  return (
    <div className="page">
      <AdminTopbar />

      <div className="section">
        <h1>수업 목록</h1>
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
                            (l.orderQuestions?.length ?? 0) +
                            (l.grammarErrorQuestions?.length ?? 0))}
                        개
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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
