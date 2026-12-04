"use client";

import { useRef, useState } from "react";
import { collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { withTimeout, isTimeoutError } from "@/lib/withTimeout";
import { topOrder } from "@/lib/sortByOrder";
import { db } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import { loadSitePrefs } from "@/lib/sitePrefs";
import { DEFAULT_NEW_EXAM } from "@/lib/examTerm";
import { reportError } from "@/lib/reportError";
import LessonForm from "@/components/LessonForm";
import { lessonQuestionCount } from "@/lib/summary";

// 새 수업의 기본 시험: 맨 위 시험 스위치에서 마지막으로 고른 시험 (고른 적 없으면 기말고사)
function startExam() {
  const v = loadSitePrefs().exam;
  return v === "midterm" || v === "final" ? v : DEFAULT_NEW_EXAM;
}

export default function NewLesson() {
  const user = useAdminAuth();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [newLessonId, setNewLessonId] = useState(null);
  const [formResetKey, setFormResetKey] = useState(0);

  // 저장이 timeout 나도 Firestore가 뒤늦게 저장을 끝낼 수 있어서, 다시 저장을 눌렀을 때
  // 같은 수업이 두 개 생기지 않도록 문서 id를 미리 정해두고 같은 id로 덮어씁니다.
  const pendingIdRef = useRef(null);

  async function handleCreateLesson(data) {
    setSaveError("");
    setSaving(true);
    try {
      if (!pendingIdRef.current) pendingIdRef.current = doc(collection(db, "lessons")).id;
      const lessonId = pendingIdRef.current;
      const clean = JSON.parse(JSON.stringify(data)); // undefined 값 제거
      await withTimeout(
        setDoc(doc(db, "lessons", lessonId), {
          ...clean,
          questionCount: lessonQuestionCount(clean), // 홈 목록용 (문제 내용 없이 개수만 읽도록)
          order: topOrder(),
          createdAt: serverTimestamp(),
        }),
        20000
      );
      pendingIdRef.current = null;
      setNewLessonId(lessonId);
      setFormResetKey((k) => k + 1); // LessonForm을 다시 마운트해서 입력값 초기화
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      reportError({ kind: "save", message: err.message, question: "새 수업 저장" });
      setSaveError(
        isTimeoutError(err)
          ? "timeout — 20초 안에 저장되지 않았어요. 인터넷 연결을 확인하고 다시 저장해 주세요."
          : "저장 중 오류가 발생했습니다: " + err.message
      );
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
      <AdminTopbar />

      {newLessonId && (
        <div className="card" style={{ marginBottom: 24, borderColor: "var(--good)" }}>
          <p style={{ marginBottom: 8 }}>수업이 생성되었습니다. 학생에게 아래 링크를 공유하세요.</p>
          <p className="copy-link">{origin}/lesson/{newLessonId}</p>
        </div>
      )}

      <div className="section">
        <h1>새 수업 만들기</h1>
        <LessonForm
          key={formResetKey}
          initialExam={startExam()}
          onSave={handleCreateLesson}
          saving={saving}
          saveError={saveError}
          saveLabel="수업 저장"
        />
      </div>
    </div>
  );
}
