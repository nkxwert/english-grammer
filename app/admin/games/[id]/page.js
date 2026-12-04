"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import { withTimeout, isTimeoutError } from "@/lib/withTimeout";
import { topOrder } from "@/lib/sortByOrder";
import { loadSitePrefs } from "@/lib/sitePrefs";
import { DEFAULT_NEW_EXAM } from "@/lib/examTerm";
import { useExamColor } from "@/lib/useExam";
import { reportError } from "@/lib/reportError";
import { GAME_DEFAULTS, bestPerStudent, displayName, levelLabel, normalizeGame } from "@/lib/gameScoring";
import AdminTopbar from "@/components/AdminTopbar";
import GameEditor from "@/components/GameEditor";
import LoadingDots from "@/components/LoadingDots";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import { gameItemCount } from "@/lib/summary";

function startExam() {
  const v = loadSitePrefs().exam;
  return v === "midterm" || v === "final" ? v : DEFAULT_NEW_EXAM;
}

// 관리자: 이 게임의 랭킹 보기·초기화
function AdminRanking({ gameId }) {
  const [scores, setScores] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setError("");
    try {
      const snap = await readWithRecovery(() => getDocs(query(collection(db, "gameScores"), where("gameId", "==", gameId))));
      setScores(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (err) {
      setError("랭킹을 불러오지 못했습니다: " + err.message);
    }
  }

  useEffect(() => {
    load();
  }, [gameId]);

  async function reset() {
    if (!window.confirm("이 게임의 랭킹 기록을 모두 지울까요? 되돌릴 수 없습니다.")) return;
    setBusy(true);
    try {
      await Promise.all(scores.map((s) => deleteDoc(doc(db, "gameScores", s.id))));
      setScores([]);
    } catch (err) {
      alert("초기화 중 오류가 발생했습니다: " + err.message);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function removeStudent(row) {
    if (!window.confirm(`"${displayName(row)}"의 기록을 모두 지울까요?`)) return;
    const mine = scores.filter((s) => (row.playerId ? s.playerId === row.playerId && (s.nickname || "") === (row.nickname || "") : !s.playerId && s.name === row.name && s.numberMasked === row.numberMasked));
    try {
      await Promise.all(mine.map((s) => deleteDoc(doc(db, "gameScores", s.id))));
      setScores((prev) => prev.filter((s) => !mine.includes(s)));
    } catch (err) {
      alert("삭제 중 오류가 발생했습니다: " + err.message);
    }
  }

  const ranked = scores ? bestPerStudent(scores) : [];
  return (
    <div className="card" style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>랭킹 (학생별 최고 점수)</h3>
        <button type="button" className="btn btn-outline" onClick={reset} disabled={busy || !scores?.length}>
          랭킹 초기화
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      {!scores ? (
        <LoadingDots />
      ) : ranked.length === 0 ? (
        <p className="muted" style={{ marginTop: 12 }}>아직 기록이 없어요.</p>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 8 }}>
            {ranked.length}명 · 전체 {scores.length}판
          </p>
          <ol className="game-rank-list">
            {ranked.map((r, i) => (
              <li key={r.id} className="game-rank-row">
                <span className="game-rank-no">{i + 1}</span>
                <span className="game-rank-name">
                  {displayName(r)} {r.numberMasked && <span className="muted">{r.numberMasked}</span>}
                </span>
                {r.level && <span className={`battle-level-tag lv-${r.level}`}>{levelLabel(r.level)}</span>}
                <span className="game-rank-meta">
                  {r.correct}/{r.total}
                </span>
                <span className="game-rank-score">{r.score.toLocaleString()}</span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => removeStudent(r)}>
                  지우기
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

// 같이 하기 방이 멈췄을 때: 방과 참가자 기록을 지워 처음(대기실)으로
function RoomReset({ gameId }) {
  const [state, setState] = useState("");
  async function reset() {
    if (!window.confirm("같이 하기 방을 초기화할까요? 지금 같이 하고 있는 학생들은 대기실로 돌아가요.")) return;
    setState("busy");
    try {
      const snap = await getDocs(collection(db, "rooms", gameId, "players"));
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, "rooms", gameId));
      setState("done");
    } catch (err) {
      setState("초기화하지 못했습니다: " + err.message);
    }
  }
  return (
    <div className="card" style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>같이 하기 방</h3>
          <p className="muted" style={{ margin: "4px 0 0" }}>방이 멈춘 것 같으면 초기화하세요. 같이 하기 점수는 랭킹에 저장되지 않아요.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={reset} disabled={state === "busy"}>
          {state === "busy" ? "초기화 중..." : "방 초기화"}
        </button>
      </div>
      {state === "done" && <p className="muted" style={{ marginTop: 8 }}>초기화했어요.</p>}
      {state && state !== "busy" && state !== "done" && <p className="error-text">{state}</p>}
    </div>
  );
}

export default function AdminGameEdit() {
  const { id } = useParams();
  const isNew = id === "new";
  const router = useRouter();
  const user = useAdminAuth();
  const [game, setGame] = useState(isNew ? null : undefined); // undefined = 로딩
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const pendingIdRef = useRef(null);
  const [initialNew] = useState(() => ({ type: "battle", exam: typeof window === "undefined" ? DEFAULT_NEW_EXAM : startExam(), level: "mid", ...GAME_DEFAULTS.battle, items: [] }));
  const uid = user ? user.uid : null;

  useEffect(() => {
    if (!uid || isNew) return;
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDoc(doc(db, "games", id)));
        setGame(snap.exists() ? normalizeGame(snap.id, snap.data()) : null);
      } catch (err) {
        setLoadError("게임을 불러오지 못했습니다: " + err.message);
      }
    })();
  }, [uid, id, isNew]);

  useExamColor(game?.exam || (isNew ? initialNew.exam : null));

  async function handleSave(data) {
    setSaveError("");
    setSaved(false);
    setSaving(true);
    try {
      const clean = JSON.parse(JSON.stringify(data));
      if (isNew) {
        if (!pendingIdRef.current) pendingIdRef.current = doc(collection(db, "games")).id;
        const newId = pendingIdRef.current;
        await withTimeout(setDoc(doc(db, "games", newId), { ...clean, itemCount: gameItemCount(clean), order: topOrder(), createdAt: serverTimestamp() }), 20000);
        pendingIdRef.current = null;
        router.replace(`/admin/games/${newId}?created=1`);
      } else {
        await withTimeout(updateDoc(doc(db, "games", id), { ...clean, itemCount: gameItemCount(clean), updatedAt: serverTimestamp() }), 20000);
        setGame((g) => ({ ...g, ...clean }));
        setSaved(true);
      }
    } catch (err) {
      reportError({ kind: "save", message: err.message, question: isNew ? "새 게임 저장" : "게임 수정 저장" });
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
  const justCreated = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("created") === "1";

  return (
    <div className="page">
      <AdminTopbar />
      <div className="section">
        <p style={{ marginBottom: 8 }}>
          <Link href="/admin/games" className="muted">
            ← 게임 목록
          </Link>
        </p>
        <h1>
          {isNew ? "새 게임 만들기" : "게임 수정"} <span className="game-beta">alpha</span>
        </h1>
        {loadError ? (
          <p className="error-text">{loadError}</p>
        ) : game === undefined ? (
          <LoadingDots />
        ) : !isNew && game === null ? (
          <NotFoundDisplay reason="이 게임은 존재하지 않아요." />
        ) : (
          <>
            {!isNew && (
              <>
                {(justCreated || saved) && (
                  <div className="card" style={{ marginBottom: 16, borderColor: "var(--good)" }}>
                    <p style={{ marginBottom: 8 }}>{justCreated && !saved ? "게임이 만들어졌어요." : "저장했어요."} 학생에게 아래 링크를 공유하세요.</p>
                    <p className="copy-link">
                      {origin}/games/{id}
                    </p>
                  </div>
                )}
                <AdminRanking gameId={id} />
                <RoomReset gameId={id} />
              </>
            )}
            <GameEditor
              key={game?.id || "new"}
              initial={isNew ? initialNew : game}
              onSave={handleSave}
              saving={saving}
              saveError={saveError}
              saveLabel={isNew ? "게임 저장" : "변경 사항 저장"}
            />
          </>
        )}
      </div>
    </div>
  );
}
