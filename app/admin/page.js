"use client";

import { useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  where,
  writeBatch,
  updateDoc,
} from "firebase/firestore";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import { useDragReorder } from "@/lib/useDragReorder";
import { sortLessons } from "@/lib/sortByOrder";
import AdminTopbar from "@/components/AdminTopbar";
import LoadingDots from "@/components/LoadingDots";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";
import { backfillSummary, lessonQuestionCount } from "@/lib/summary";

function questionCount(l) {
  if (l.category === "translate") return l.translateSentences?.length ?? 0;
  if (l.category === "essay") {
    return (
      (l.summaryQuestions?.length ?? 0) +
      (l.findWordQuestions?.length ?? 0) +
      (l.conditionQuestions?.length ?? 0) +
      (l.dialogueQuestions?.length ?? 0)
    );
  }
  return (
    (l.grammarPoints?.length ?? 0) +
    (l.blankQuestions?.length ?? 0) +
    (l.orderQuestions?.length ?? 0) +
    (l.grammarErrorQuestions?.length ?? 0) +
    (l.underlineQuestions?.length ?? 0)
  );
}

export default function AdminDashboard() {
  const user = useAdminAuth();
  const [lessons, setLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [lessonsError, setLessonsError] = useState("");
  const [lessonTab, setLessonTab] = useState("general");

  const adminUid = user ? user.uid : null;
  useEffect(() => {
    if (!adminUid) return;
    loadLessons();
  }, [adminUid]);

  // silent=true면 목록을 그대로 둔 채 뒤에서 새로고침합니다.
  async function loadLessons(silent = false) {
    if (!silent) setLoadingLessons(true);
    setLessonsError("");
    try {
      const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
      const snap = await readWithRecovery(() => getDocs(q));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort(sortLessons);
      setLessons(list);
      // 홈 목록용 문제 수가 없거나 틀린 수업은 채워 둠 (실패해도 목록에는 영향 없음)
      backfillSummary("lessons", list, "questionCount", lessonQuestionCount).catch((e) => console.warn("questionCount", e));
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

  // 수업을 다른 시험 탭으로 옮기기
  async function handleMoveExam(lessonId, to) {
    try {
      await updateDoc(doc(db, "lessons", lessonId), { exam: to });
      setLessons((prev) => prev.map((l) => (l.id === lessonId ? { ...l, exam: to } : l)));
    } catch (err) {
      alert("변경 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function handleToggleHidden(lessonId, currentlyHidden) {
    try {
      await updateDoc(doc(db, "lessons", lessonId), { hidden: !currentlyHidden });
      setLessons((prev) =>
        prev.map((l) => (l.id === lessonId ? { ...l, hidden: !currentlyHidden } : l))
      );
    } catch (err) {
      alert("변경 중 오류가 발생했습니다: " + err.message);
    }
  }

  // 드래그가 끝나면 화면에 먼저 반영하고, 순서가 바뀐 수업만 한 번에 저장합니다.
  async function handleReorder(newIds) {
    const orderMap = Object.fromEntries(newIds.map((id, i) => [id, i]));
    const changedIds = newIds.filter((id) => lessons.find((l) => l.id === id)?.order !== orderMap[id]);
    setLessons((prev) =>
      prev.map((l) => (l.id in orderMap ? { ...l, order: orderMap[l.id] } : l)).sort(sortLessons)
    );
    try {
      const batch = writeBatch(db);
      changedIds.forEach((id) => batch.update(doc(db, "lessons", id), { order: orderMap[id] }));
      await batch.commit();
    } catch (err) {
      alert("순서 변경 중 오류가 발생했습니다: " + err.message);
      loadLessons(true);
    }
  }

  const { itemRef, handleProps, itemStyle } = useDragReorder(handleReorder);
  const [exam, setExam] = useExam(loadingLessons ? null : lessons);
  useExamColor(loadingLessons ? null : exam);

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  const currentExam = exam;
  const otherExam = currentExam === "final" ? "midterm" : "final";
  const displayLessons = lessons.filter(
    (l) => examOf(l) === currentExam && (l.category || "general") === lessonTab
  );
  const displayIds = displayLessons.map((l) => l.id);

  return (
    <div className="page">
      <AdminTopbar
        exam={currentExam}
        onExamChange={setExam}
        examCounts={{
          final: lessons.filter((l) => examOf(l) === "final").length,
          midterm: lessons.filter((l) => examOf(l) === "midterm").length,
        }}
      />

      <div className="section">
        <h1>
          <span className="hero-exam">{examLabel(currentExam)}</span> · 수업 목록
        </h1>
        {lessonsError && (
          <div style={{ marginBottom: 12 }}>
            <p className="error-text">{lessonsError}</p>
            <button type="button" className="btn btn-outline" onClick={() => loadLessons()}>
              다시 불러오기
            </button>
          </div>
        )}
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
          <button
            type="button"
            className={lessonTab === "translate" ? "btn btn-accent" : "btn btn-outline"}
            onClick={() => setLessonTab("translate")}
          >
            전 지문 영작
          </button>
        </div>
        {loadingLessons ? (
          <LoadingDots />
        ) : displayLessons.length === 0 ? (
          <p className="muted fade-in">{examLabel(currentExam)}의 이 카테고리에는 아직 만든 수업이 없습니다.</p>
        ) : (
          <div className="card fade-in">
            {displayLessons.map((l) => {
              const handle = handleProps(l.id, displayIds);
              return (
                <div key={l.id} ref={itemRef(l.id)} className="lesson-list-item" style={itemStyle(l.id)}>
                  <button
                    type="button"
                    {...handle}
                    style={{
                      ...handle.style,
                      border: "none",
                      background: "none",
                      fontSize: 22,
                      color: "var(--muted)",
                      padding: "6px 12px",
                      flexShrink: 0,
                    }}
                  >
                    ≡
                  </button>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500, color: l.hidden ? "var(--muted)" : "inherit" }}>
                      {l.title} {l.hidden && <span className="muted">(숨김)</span>}
                    </div>
                    <div className="muted">문제 {questionCount(l)}개</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link href={`/admin/lessons/${l.id}/edit`} className="btn btn-outline">
                      수정
                    </Link>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => handleMoveExam(l.id, otherExam)}
                    >
                      {examLabel(otherExam)}로 옮기기
                    </button>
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
