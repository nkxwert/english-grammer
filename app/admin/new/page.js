"use client";

import { useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import LessonForm from "@/components/LessonForm";

export default function NewLesson() {
  const user = useAdminAuth();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [newLessonId, setNewLessonId] = useState(null);
  const [formResetKey, setFormResetKey] = useState(0);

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
          onSave={handleCreateLesson}
          saving={saving}
          saveError={saveError}
          saveLabel="수업 저장"
        />
      </div>
    </div>
  );
}
