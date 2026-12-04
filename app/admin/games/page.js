"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, deleteDoc, doc, getDocs, query, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import { useDragReorder } from "@/lib/useDragReorder";
import { sortLessons } from "@/lib/sortByOrder";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";
import { gameTypeLabel, levelLabel } from "@/lib/gameScoring";
import AdminTopbar from "@/components/AdminTopbar";
import LoadingDots from "@/components/LoadingDots";
import { backfillSummary, gameItemCount } from "@/lib/summary";

export default function AdminGames() {
  const user = useAdminAuth();
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const uid = user ? user.uid : null;

  useEffect(() => {
    if (uid) load();
  }, [uid]);

  async function load(silent = false) {
    if (!silent) setLoading(true);
    setError("");
    try {
      const snap = await readWithRecovery(() => getDocs(collection(db, "games")));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(sortLessons);
      setGames(list);
      // 게임 목록용 문제 수가 없거나 틀린 게임은 채워 둠
      backfillSummary("games", list, "itemCount", gameItemCount).catch((e) => console.warn("itemCount", e));
    } catch (err) {
      setError("게임 목록을 불러오지 못했습니다: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(g) {
    if (!window.confirm(`"${g.title}" 게임을 삭제할까요? 랭킹 기록도 함께 지워지며 되돌릴 수 없습니다.`)) return;
    try {
      const snap = await getDocs(query(collection(db, "gameScores"), where("gameId", "==", g.id)));
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, "games", g.id));
      setGames((prev) => prev.filter((x) => x.id !== g.id));
    } catch (err) {
      alert("삭제 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function patch(id, data) {
    try {
      await updateDoc(doc(db, "games", id), data);
      setGames((prev) => prev.map((g) => (g.id === id ? { ...g, ...data } : g)));
    } catch (err) {
      alert("변경 중 오류가 발생했습니다: " + err.message);
    }
  }

  async function handleReorder(newIds) {
    const orderMap = Object.fromEntries(newIds.map((id, i) => [id, i]));
    const changed = newIds.filter((id) => games.find((g) => g.id === id)?.order !== orderMap[id]);
    setGames((prev) => prev.map((g) => (g.id in orderMap ? { ...g, order: orderMap[g.id] } : g)).sort(sortLessons));
    try {
      const batch = writeBatch(db);
      changed.forEach((id) => batch.update(doc(db, "games", id), { order: orderMap[id] }));
      await batch.commit();
    } catch (err) {
      alert("순서 변경 중 오류가 발생했습니다: " + err.message);
      load(true);
    }
  }

  const { itemRef, handleProps, itemStyle } = useDragReorder(handleReorder);
  const [exam, setExam] = useExam(loading ? null : games);
  useExamColor(loading ? null : exam);

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  const other = exam === "final" ? "midterm" : "final";
  const shown = games.filter((g) => examOf(g) === exam);
  const ids = shown.map((g) => g.id);

  return (
    <div className="page">
      <AdminTopbar
        exam={exam}
        onExamChange={setExam}
        examCounts={{
          final: games.filter((g) => examOf(g) === "final").length,
          midterm: games.filter((g) => examOf(g) === "midterm").length,
        }}
      />
      <div className="section">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <h1 style={{ margin: 0 }}>
            <span className="hero-exam">{examLabel(exam)}</span> · 게임 <span className="game-beta">alpha</span>
          </h1>
          <Link href="/admin/games/new" className="btn btn-accent">
            + 새 게임 만들기
          </Link>
        </div>
        {error && <p className="error-text">{error}</p>}
        {loading ? (
          <LoadingDots />
        ) : shown.length === 0 ? (
          <p className="muted fade-in">{examLabel(exam)} 게임이 아직 없습니다.</p>
        ) : (
          <div className="card fade-in">
            {shown.map((g) => {
              const handle = handleProps(g.id, ids);
              return (
                <div key={g.id} ref={itemRef(g.id)} className="lesson-list-item" style={itemStyle(g.id)}>
                  <button
                    type="button"
                    {...handle}
                    style={{ ...handle.style, border: "none", background: "none", fontSize: 22, color: "var(--muted)", padding: "6px 12px", flexShrink: 0 }}
                  >
                    ≡
                  </button>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500, color: g.hidden ? "var(--muted)" : "inherit" }}>
                      {g.title} {g.hidden && <span className="muted">(숨김)</span>}
                    </div>
                    <div className="muted">
                      {gameTypeLabel(g.type)}
                      {g.type === "battle" ? "" : ` · 난이도 ${levelLabel(g.level)}`} · 문제 {g.items?.length ?? 0}개
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link href={`/admin/games/${g.id}`} className="btn btn-outline">
                      수정 · 랭킹
                    </Link>
                    <button type="button" className="btn btn-outline" onClick={() => patch(g.id, { exam: other })}>
                      {examLabel(other)}로 옮기기
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => patch(g.id, { hidden: !g.hidden })}>
                      {g.hidden ? "숨김 해제" : "숨기기"}
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => handleDelete(g)}>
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
