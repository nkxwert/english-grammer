"use client";

import { useEffect, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import { useDragReorder } from "@/lib/useDragReorder";
import { sortPassages, topOrder } from "@/lib/sortByOrder";
import AdminTopbar from "@/components/AdminTopbar";
import { reportError } from "@/lib/reportError";
import { withTimeout } from "@/lib/withTimeout";
import { PassageCardSkeleton } from "@/components/Skeleton";
import { DEFAULT_NEW_EXAM, EXAM_TERMS, examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";
import { backfillSummary, passagePreview } from "@/lib/summary";

export default function PassageLibrary() {
  const user = useAdminAuth();
  const [passages, setPassages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newExam, setNewExam] = useState(DEFAULT_NEW_EXAM);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editExam, setEditExam] = useState(DEFAULT_NEW_EXAM);

  const uid = user ? user.uid : null;
  useEffect(() => {
    if (!uid) return;
    load();
  }, [uid]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const snap = await readWithRecovery(() => getDocs(collection(db, "passages")));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(sortPassages);
      setPassages(list);
      // 홈 목록용 미리보기가 없거나 틀린 지문은 채워 둠
      backfillSummary("passages", list, "preview", (p) => passagePreview(p.content)).catch((e) => console.warn("preview", e));
    } catch (err) {
      setError("불러오지 못했습니다: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    setSaving(true);
    try {
      await addDoc(collection(db, "passages"), {
        title: newTitle.trim(),
        content: newContent.trim(),
        preview: passagePreview(newContent),
        exam: newExam,
        order: topOrder(),
        createdAt: serverTimestamp(),
      });
      setNewTitle("");
      setNewContent("");
      setExam(newExam); // 방금 넣은 지문이 보이는 시험으로
      load();
    } catch (err) {
      reportError({ kind: "save", message: err.message, question: "지문 추가" });
      alert("저장 중 오류가 발생했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(p) {
    setEditingId(p.id);
    setEditTitle(p.title || "");
    setEditContent(p.content || "");
    setEditExam(examOf(p));
  }

  async function handleUpdate(id) {
    if (!editTitle.trim() || !editContent.trim()) return;
    try {
      await updateDoc(doc(db, "passages", id), {
        title: editTitle.trim(),
        content: editContent.trim(),
        preview: passagePreview(editContent),
        exam: editExam,
      });
      setEditingId(null);
      load();
    } catch (err) {
      reportError({ kind: "save", message: err.message, question: "지문 수정" });
      alert("수정 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function handleDelete(id, title) {
    if (!window.confirm(`"${title}" 지문을 삭제할까요?`)) return;
    try {
      await deleteDoc(doc(db, "passages", id));
      load();
    } catch (err) {
      alert("삭제 중 오류가 발생했습니다: " + err.message);
    }
  }

  // 지문을 다른 시험 탭으로 옮기기
  async function handleMoveExam(id, to) {
    try {
      await updateDoc(doc(db, "passages", id), { exam: to });
      setPassages((prev) => prev.map((p) => (p.id === id ? { ...p, exam: to } : p)));
    } catch (err) {
      alert("변경 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function handleReorder(newIds) {
    const orderMap = Object.fromEntries(newIds.map((id, i) => [id, i]));
    const changedIds = newIds.filter((id) => passages.find((p) => p.id === id)?.order !== orderMap[id]);
    setPassages((prev) => prev.map((p) => ({ ...p, order: orderMap[p.id] ?? p.order })).sort(sortPassages));
    try {
      const batch = writeBatch(db);
      changedIds.forEach((id) => batch.update(doc(db, "passages", id), { order: orderMap[id] }));
      await batch.commit();
    } catch (err) {
      alert("순서 변경 중 오류가 발생했습니다: " + err.message);
      load();
    }
  }

  const { itemRef, handleProps, itemStyle } = useDragReorder(handleReorder);
  const [exam, setExam] = useExam(loading ? null : passages);
  useExamColor(loading ? null : exam);
  // 새 지문의 기본 시험은 지금 보고 있는 시험
  useEffect(() => {
    if (!loading) setNewExam(exam);
  }, [exam, loading]);
  const currentExam = exam;
  const otherExam = currentExam === "final" ? "midterm" : "final";
  const shown = passages.filter((p) => examOf(p) === currentExam);
  const passageIds = shown.map((p) => p.id);

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  return (
    <div className="page">
      <AdminTopbar
        exam={currentExam}
        onExamChange={setExam}
        examCounts={{
          final: passages.filter((p) => examOf(p) === "final").length,
          midterm: passages.filter((p) => examOf(p) === "midterm").length,
        }}
      />

      <h1 style={{ marginBottom: 8 }}>지문 즐겨찾기</h1>
      <p className="muted" style={{ marginBottom: 24 }}>
        자주 쓰는 지문을 저장해두면, 수업을 만들 때 "즐겨찾기에서 가져오기" 버튼으로
        제목만 눌러서 바로 채워 넣을 수 있어요. 수업 편집 화면의 지문 칸 옆
        "즐겨찾기에 저장" 버튼으로도 여기에 추가할 수 있어요.
      </p>

      <div className="section">
        <h3>새 지문 추가</h3>
        <form onSubmit={handleAdd} className="card">
          <div className="field">
            <label htmlFor="newPassageTitle">제목</label>
            <input
              id="newPassageTitle"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="예: mosquito passage"
            />
          </div>
          <div className="field">
            <label htmlFor="newPassageContent">내용</label>
            <textarea
              id="newPassageContent"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              rows={6}
              placeholder="지문 전체를 붙여넣으세요."
            />
          </div>
          <div className="field">
            <label htmlFor="newPassageExam">시험</label>
            <select id="newPassageExam" value={newExam} onChange={(e) => setNewExam(e.target.value)}>
              {EXAM_TERMS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-accent" disabled={saving}>
            {saving ? "저장 중..." : "저장"}
          </button>
        </form>
      </div>

      <div className="section">
        <h3>저장된 {examLabel(currentExam)} 지문 ({shown.length}개)</h3>
        {shown.length > 1 && (
          <p className="muted" style={{ marginBottom: 12 }}>왼쪽 ≡를 잡고 끌면 순서를 바꿀 수 있어요. 이 순서대로 "즐겨찾기에서 가져오기" 목록에도 나와요.</p>
        )}
        {error && <p className="error-text">{error}</p>}
        {loading ? (
          <PassageCardSkeleton />
        ) : shown.length === 0 ? (
          <p className="muted fade-in">{examLabel(currentExam)}에 저장된 지문이 없습니다.</p>
        ) : (
          shown.map((p) => (
            <div key={p.id} ref={itemRef(p.id)} className="card fade-in" style={itemStyle(p.id)}>
              {editingId === p.id ? (
                <>
                  <div className="field">
                    <label>제목</label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>내용</label>
                    <textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      rows={6}
                    />
                  </div>
                  <div className="field">
                    <label>시험</label>
                    <select value={editExam} onChange={(e) => setEditExam(e.target.value)}>
                      {EXAM_TERMS.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="btn btn-accent" onClick={() => handleUpdate(p.id)}>
                      저장
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => setEditingId(null)}>
                      취소
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 8 }}>
                    {editingId === null && (
                      <button
                        type="button"
                        {...handleProps(p.id, passageIds)}
                        style={{
                          ...handleProps(p.id, passageIds).style,
                          border: "none",
                          background: "none",
                          fontSize: 22,
                          color: "var(--muted)",
                          padding: "2px 10px 2px 0",
                          flexShrink: 0,
                        }}
                      >
                        ≡
                      </button>
                    )}
                    <div style={{ fontWeight: 500 }}>{p.title}</div>
                  </div>
                  <p className="muted" style={{ whiteSpace: "pre-wrap", marginBottom: 12 }}>
                    {(p.content || "").slice(0, 120)}
                    {(p.content || "").length > 120 ? "..." : ""}
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="btn btn-outline" onClick={() => startEdit(p)}>
                      수정
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => handleMoveExam(p.id, otherExam)}>
                      {examLabel(otherExam)}로 옮기기
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => handleDelete(p.id, p.title)}
                    >
                      삭제
                    </button>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
