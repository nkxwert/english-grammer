"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { withTimeout } from "@/lib/withTimeout";
import { useExamColor } from "@/lib/useExam";
import { trackUsage } from "@/lib/usage";
import { bestPerStudent, gameTypeLabel, levelLabel, maskNumber, normalizeGame, playableItems } from "@/lib/gameScoring";
import GamePlay, { Countdown } from "@/components/GamePlay";
import LoadingDots from "@/components/LoadingDots";
import NotFoundDisplay from "@/components/NotFoundDisplay";

const PLAYER_KEY = "game:player";

function loadPlayer() {
  try {
    const p = JSON.parse(localStorage.getItem(PLAYER_KEY)) || {};
    return { name: String(p.name || ""), number: String(p.number || "") };
  } catch {
    return { name: "", number: "" };
  }
}

function savePlayer(p) {
  try {
    localStorage.setItem(PLAYER_KEY, JSON.stringify(p));
  } catch {}
}

async function loadRanking(gameId) {
  const snap = await readWithRecovery(() => getDocs(query(collection(db, "gameScores"), where("gameId", "==", gameId))));
  return bestPerStudent(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

function Ranking({ ranked, me, limit = 10 }) {
  if (!ranked) return <LoadingDots />;
  if (!ranked.length) return <p className="home-empty">아직 기록이 없어요. 첫 번째 주인공이 되어 보세요!</p>;
  const myIndex = me ? ranked.findIndex((r) => r.name === me.name && r.numberMasked === me.numberMasked) : -1;
  const top = ranked.slice(0, limit);
  const row = (r, i) => (
    <li key={r.id} className={`game-rank-row${i === myIndex ? " me" : ""}${i < 3 ? ` top${i + 1}` : ""}`}>
      <span className="game-rank-no">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
      <span className="game-rank-name">
        {r.name} <span className="muted">{r.numberMasked}</span>
      </span>
      <span className="game-rank-meta">
        {r.correct}/{r.total}
      </span>
      <span className="game-rank-score">{r.score.toLocaleString()}</span>
    </li>
  );
  return (
    <ol className="game-rank-list">
      {top.map(row)}
      {myIndex >= limit && (
        <>
          <li className="game-rank-gap" aria-hidden="true">⋯</li>
          {row(ranked[myIndex], myIndex)}
        </>
      )}
    </ol>
  );
}

export default function GamePage() {
  const { id } = useParams();
  const [game, setGame] = useState(undefined);
  const [loadError, setLoadError] = useState("");
  const [phase, setPhase] = useState("intro"); // intro → countdown → play → result
  const [player, setPlayer] = useState({ name: "", number: "" });
  const [formError, setFormError] = useState("");
  const [items, setItems] = useState([]);
  const [result, setResult] = useState(null);
  const [saveState, setSaveState] = useState(""); // saving | saved | error
  const [ranked, setRanked] = useState(null);
  const [rankError, setRankError] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    setPlayer(loadPlayer());
  }, []);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDoc(doc(db, "games", id)));
        const g = snap.exists() ? normalizeGame(snap.id, snap.data()) : null;
        setGame(g && !g.hidden && playableItems(g).length ? g : null);
        if (g) trackUsage("visit");
      } catch (err) {
        console.error(err);
        setLoadError("게임을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setGame(null);
      }
    })();
  }, [id]);

  useEffect(() => {
    if (!game || phase !== "intro") return;
    refreshRanking();
  }, [game, phase]);

  useExamColor(game ? game.exam : null);

  async function refreshRanking() {
    setRankError("");
    try {
      setRanked(await loadRanking(game.id));
    } catch (err) {
      console.error(err);
      setRankError("랭킹을 불러오지 못했어요.");
      setRanked([]);
    }
  }

  function start(e) {
    e.preventDefault();
    const name = player.name.trim();
    const number = player.number.trim();
    if (!name) return setFormError("이름을 입력해 주세요.");
    if (!/^\d{1,10}$/.test(number)) return setFormError("학번은 숫자로 입력해 주세요.");
    setFormError("");
    savePlayer({ name, number });
    setPlayer({ name, number });
    setItems(playableItems(game)); // 문제 순서는 선생님이 정한 대로 (모두 같은 조건으로 경쟁)
    setResult(null);
    setSaveState("");
    setRound((r) => r + 1);
    setPhase("countdown");
  }

  async function finish(r) {
    setResult(r);
    setPhase("result");
    setRanked(null);
    setSaveState("saving");
    const entry = {
      gameId: game.id,
      name: player.name.trim().slice(0, 20),
      numberMasked: maskNumber(player.number),
      score: Math.max(0, Math.min(100000, Math.round(r.score))),
      correct: r.correct,
      total: r.total,
      createdAt: serverTimestamp(),
    };
    try {
      await withTimeout(addDoc(collection(db, "gameScores"), entry), 15000);
      setSaveState("saved");
    } catch (err) {
      console.error(err);
      setSaveState("error");
    }
    await refreshRanking();
  }

  if (game === undefined) return <LoadingDots full label="게임을 불러오는 중" />;

  if (game === null) {
    return (
      <div className="page">
        <div className="topbar">
          <div className="brand">게임</div>
          <div className="actions">
            <Link href="/games">← 게임 목록</Link>
          </div>
        </div>
        <NotFoundDisplay reason={loadError || "이 게임을 찾을 수 없어요. 게임 목록에서 다시 골라 주세요."} />
      </div>
    );
  }

  const me = { name: player.name.trim(), numberMasked: maskNumber(player.number) };
  const myRank = ranked ? ranked.findIndex((x) => x.name === me.name && x.numberMasked === me.numberMasked) : -1;

  return (
    <div className="page game-page fade-in">
      <div className="topbar">
        <div className="brand">
          {gameTypeLabel(game.type)} <span className="game-beta">beta</span>
        </div>
        <div className="actions">
          {phase === "play" || phase === "countdown" ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("게임을 그만둘까요? 점수는 저장되지 않아요.")) setPhase("intro");
              }}
            >
              그만하기
            </button>
          ) : (
            <Link href="/games">← 게임 목록</Link>
          )}
        </div>
      </div>

      {phase === "intro" && (
        <>
          <header className="hero">
            <div className="hero-eyebrow">
              {gameTypeLabel(game.type)} · 난이도 {levelLabel(game.level)} · 문제 {playableItems(game).length}개
            </div>
            <h1 className="hero-title">{game.title}</h1>
            <p className="muted">
              {game.type === "speed"
                ? `한국어 문장이 ${game.showSeconds}초 동안 보였다가 사라져요. 기억해서 영어로 쓰세요. 정답과 비슷할수록, 빠를수록 점수가 커요. (문제당 ${game.answerSeconds}초)`
                : `영어 문장에 쓰인 문법을 카드 4장 중에서 고르세요. 빨리 맞힐수록 점수가 커요. (문제당 ${game.answerSeconds}초)`}
              {" "}연속으로 맞히면 보너스!
            </p>
          </header>
          <form className="card game-intro" onSubmit={start}>
            <div className="game-form-row">
              <div className="field">
                <label htmlFor="gp-name">이름</label>
                <input id="gp-name" type="text" value={player.name} maxLength={20} onChange={(e) => setPlayer((p) => ({ ...p, name: e.target.value }))} />
              </div>
              <div className="field">
                <label htmlFor="gp-num">학번</label>
                <input
                  id="gp-num"
                  type="text"
                  inputMode="numeric"
                  value={player.number}
                  maxLength={10}
                  onChange={(e) => setPlayer((p) => ({ ...p, number: e.target.value }))}
                />
              </div>
            </div>
            {formError && <p className="error-text">{formError}</p>}
            <p className="muted" style={{ marginBottom: 12 }}>랭킹에는 이름과 학번 앞자리만 보여요 (예: 103**).</p>
            <button type="submit" className="btn btn-accent game-start">
              게임 시작
            </button>
          </form>
          <section className="section" style={{ marginTop: 28 }}>
            <h2 className="game-type-title">🏆 랭킹</h2>
            {rankError && <p className="error-text">{rankError}</p>}
            <Ranking ranked={ranked} me={me.name ? me : null} />
          </section>
        </>
      )}

      {phase === "countdown" && <Countdown onDone={() => setPhase("play")} />}

      {phase === "play" && <GamePlay key={round} game={game} items={items} onFinish={finish} />}

      {phase === "result" && result && (
        <div className="fade-in">
          <div className="card game-result pop-in">
            <p className="muted">{game.title}</p>
            <p className="game-result-score">{result.score.toLocaleString()}점</p>
            <p>
              {result.total}문제 중 <strong>{result.correct}개</strong> 정답
              {myRank >= 0 && (
                <>
                  {" "}· 내 최고 기록 <strong>{myRank + 1}위</strong>
                </>
              )}
            </p>
            {saveState === "saving" && <p className="muted">점수 저장 중...</p>}
            {saveState === "error" && <p className="error-text">점수를 저장하지 못했어요. 인터넷 연결을 확인해 주세요.</p>}
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
              <button type="button" className="btn btn-accent" onClick={start}>
                다시 도전
              </button>
              <Link href="/games" className="btn btn-outline">
                다른 게임
              </Link>
            </div>
          </div>
          <section className="section" style={{ marginTop: 28 }}>
            <h2 className="game-type-title">🏆 랭킹</h2>
            {rankError && <p className="error-text">{rankError}</p>}
            <Ranking ranked={ranked} me={me} />
          </section>
        </div>
      )}
    </div>
  );
}
