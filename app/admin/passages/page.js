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
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import { withTimeout } from "@/lib/withTimeout";

export default function PassageLibrary() {
  const user = useAdminAuth();
  const [passages, setPassages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");

  const uid = user ? user.uid : null;
  useEffect(() => {
    if (!uid) return;
    load();
  }, [uid]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const snap = await withTimeout(getDocs(query(collection(db, "passages"), orderBy("title"))));
      setPassages(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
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
        createdAt: serverTimestamp(),
      });
      setNewTitle("");
      setNewContent("");
      load();
    } catch (err) {
      alert("저장 중 오류가 발생했습니다: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(p) {
    setEditingId(p.id);
    setEditTitle(p.title || "");
    setEditContent(p.content || "");
  }

  async function handleUpdate(id) {
    if (!editTitle.trim() || !editContent.trim()) return;
    try {
      await updateDoc(doc(db, "passages", id), {
        title: editTitle.trim(),
        content: editContent.trim(),
      });
      setEditingId(null);
      load();
    } catch (err) {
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
          <button type="submit" className="btn btn-accent" disabled={saving}>
            {saving ? "저장 중..." : "저장"}
          </button>
        </form>
      </div>

      <div className="section">
        <h3>저장된 지문 ({passages.length}개)</h3>
        {error && <p className="error-text">{error}</p>}
        {loading ? (
          <p className="muted">불러오는 중...</p>
        ) : passages.length === 0 ? (
          <p className="muted">아직 저장된 지문이 없습니다.</p>
        ) : (
          passages.map((p) => (
            <div key={p.id} className="card">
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
                  <div style={{ fontWeight: 500, marginBottom: 8 }}>{p.title}</div>
                  <p className="muted" style={{ whiteSpace: "pre-wrap", marginBottom: 12 }}>
                    {(p.content || "").slice(0, 120)}
                    {(p.content || "").length > 120 ? "..." : ""}
                  </p>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="btn btn-outline" onClick={() => startEdit(p)}>
                      수정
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
