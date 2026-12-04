"use client";

import { useContext, useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { topOrder } from "@/lib/sortByOrder";
import { ExamContext } from "@/lib/examTerm";
import { passagePreview } from "@/lib/summary";

export default function SavePassageButton({ content }) {
  const exam = useContext(ExamContext);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSave() {
    const text = (content || "").trim();
    if (!text) {
      alert("저장할 지문 내용이 없습니다. 먼저 지문을 입력해주세요.");
      return;
    }
    const title = window.prompt(
      "이 지문을 즐겨찾기에 어떤 제목으로 저장할까요?",
      text.slice(0, 30)
    );
    if (!title || !title.trim()) return;

    setSaving(true);
    try {
      await addDoc(collection(db, "passages"), {
        title: title.trim(),
        content: text,
        preview: passagePreview(text),
        exam,
        order: topOrder(),
        createdAt: serverTimestamp(),
      });
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch (err) {
      alert("저장하지 못했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <button type="button" className="btn btn-outline" onClick={handleSave} disabled={saving}>
      {done ? "저장됨!" : saving ? "저장 중..." : "즐겨찾기에 저장"}
    </button>
  );
}
