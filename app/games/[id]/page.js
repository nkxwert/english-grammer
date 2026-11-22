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
import {
  GAME_LEVELS,
  QUIZ_KINDS,
  NICKNAME_MAX,
  battleLevelCounts,
  cleanNickname,
  displayName,
  gameTypeLabel,
  isMine,
  rankedFor,
  playerTag,
  levelAdvice,
  levelLabel,
  newPlayerId,
  normalizeGame,
  playableItems,
  shuffle,
} from "@/lib/gameScoring";
import GamePlay, { Countdown } from "@/components/GamePlay";
import BattlePlay from "@/components/BattlePlay";
import MultiPlay from "@/components/MultiPlay";
import LoadingDots from "@/components/LoadingDots";
import { loadSiteSettings } from "@/lib/siteSettings";
import LiveLeaderboard, { Confetti, Podium, useCountUp } from "@/components/LiveLeaderboard";
import NotFoundDisplay from "@/components/NotFoundDisplay";

const PLAYER_KEY = "game:player";

// 이 기기의 닉네임과 플레이어 번호 (실명·학번은 저장하지 않음)
function loadPlayer() {
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem(PLAYER_KEY)) || {};
  } catch {}
  const player = { nickname: cleanNickname(p.nickname), playerId: typeof p.playerId === "string" && p.playerId ? p.playerId.slice(0, 40) : newPlayerId() };
  savePlayer(player);
  return player;
}

function savePlayer(p) {
  try {
    localStorage.setItem(PLAYER_KEY, JSON.stringify({ nickname: p.nickname, playerId: p.playerId }));
  } catch {}
}

// 이 게임의 모든 기록 (랭킹은 화면에서 레벨별·전체로 계산)
async function loadScores(gameId) {
  const snap = await readWithRecovery(() => getDocs(query(collection(db, "gameScores"), where("gameId", "==", gameId))));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function Ranking({ ranked, playerId, showLevel, limit = 10 }) {
  if (!ranked) return <LoadingDots />;
  if (!ranked.length) return <p className="home-empty">아직 기록이 없어요. 첫 번째 주인공이 되어 보세요!</p>;
  const myIndex = ranked.findIndex((r) => isMine(r, playerId));
  const row = (r, i) => (
    <li key={r.id} className={`game-rank-row${i === myIndex ? " me" : ""}${i < 3 ? ` top${i + 1}` : ""}`}>
      <span className="game-rank-no">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
      <span className="game-rank-name">
        {displayName(r)}
        {i === myIndex && <span className="muted"> (나)</span>}
      </span>
      {showLevel && r.level && <span className={`battle-level-tag lv-${r.level}`}>{levelLabel(r.level)}</span>}
      <span className="game-rank-meta">
        {r.correct}/{r.total}
      </span>
      <span className="game-rank-score">{r.score.toLocaleString()}</span>
    </li>
  );
  return (
    <ol className="game-rank-list">
      {ranked.slice(0, limit).map(row)}
      {myIndex >= limit && (
        <>
          <li className="game-rank-gap" aria-hidden="true">
            ⋯
          </li>
          {row(ranked[myIndex], myIndex)}
        </>
      )}
    </ol>
  );
}

// 문법 배틀: 시작 전 "나는 어느 정도일까?" (메타인지)
function LevelPicker({ counts, picked, onPick, onBack }) {
  return (
    <div className="fade-in">
      <header className="hero">
        <div className="hero-eyebrow">시작 전에 스스로 생각해 봐요</div>
        <h1 className="hero-title">나는 어느 정도일까?</h1>
        <p className="muted">
          지금 내 문법 실력에 맞는 레벨을 골라 보세요. 어려운 레벨일수록 점수 배율이 커요. 끝나면 고른 레벨이 나에게 맞았는지 알려 줄게요.
        </p>
      </header>
      <div className="battle-levels">
        {GAME_LEVELS.map((l) => {
          const n = counts[l.key];
          return (
            <button
              key={l.key}
              type="button"
              className={`battle-level lv-${l.key}${picked === l.key ? " picked" : ""}`}
              disabled={n < 1}
              onClick={() => onPick(l.key)}
            >
              <span className="battle-level-head">
                <span className="battle-level-label">{l.label}</span>
                <span className="battle-level-mult">점수 ×{l.multiplier}</span>
              </span>
              <span className="battle-level-self">{l.self}</span>
              <span className="battle-level-desc">{n < 1 ? "아직 문제가 없어요" : l.selfDesc}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="btn btn-outline" style={{ marginTop: 16 }} onClick={onBack}>
        ← 닉네임 다시 쓰기
      </button>
    </div>
  );
}

// 고른 레벨 문제 중에서 매 판 무작위로 뽑기 (같은 문제는 한 판에 한 번만, 모자라면 있는 만큼)
function dealBattle(game, level) {
  return shuffle(playableItems(game).filter((it) => it.level === level)).slice(0, game.roundCount);
}

// 이 게임에 들어 있는 문제 종류 안내 ("스피드 영작(25초) · 문법 카드 · 빈칸 채우기(20초)")
function kindsText(game) {
  const kinds = new Set(playableItems(game).map((it) => it.kind));
  const quiz = QUIZ_KINDS.filter((k) => k.key !== "speed" && kinds.has(k.key)).map((k) => k.label);
  const parts = [];
  if (kinds.has("speed")) parts.push(`스피드 영작(${game.speedSeconds}초)`);
  if (quiz.length) parts.push(`${quiz.join(" · ")}(${game.answerSeconds}초)`);
  return parts.join(" · ") || "문법 퀴즈";
}

// 결과 점수: 0부터 올라가는 숫자
function ResultScore({ score }) {
  const v = useCountUp(score, { duration: 1300 });
  return <p className="game-result-score">{v.toLocaleString()}점</p>;
}

export default function GamePage() {
  const { id } = useParams();
  const [game, setGame] = useState(undefined);
  const [loadError, setLoadError] = useState("");
  const [phase, setPhase] = useState("intro"); // intro → (level) → countdown → play → result / 같이 하기: intro → level → multi
  const [mode, setMode] = useState("solo");
  const [notice, setNotice] = useState(""); // 같이 하기에서 자동으로 나왔을 때 안내 // solo(혼자 하기) | multi(같이 하기)
  const [player, setPlayer] = useState({ nickname: "", playerId: "" });
  // 랭킹에서 "나" = 이 기기 + 지금 닉네임 (닉네임을 바꾸면 다른 사람으로 셈)
  const meTag = playerTag(player.playerId, cleanNickname(player.nickname));
  const [formError, setFormError] = useState("");
  const [items, setItems] = useState([]);
  const [battle, setBattle] = useState(null); // { level, items }
  const [gamesMode, setGamesMode] = useState(null); // 사이트 설정: "battle" = 문법 배틀만
  const [result, setResult] = useState(null);
  const [saveState, setSaveState] = useState(""); // saving | saved | error
  const [scores, setScores] = useState(null); // 이 게임의 모든 기록 (null = 불러오는 중)
  const [rankError, setRankError] = useState("");
  const [round, setRound] = useState(0);
  const [beforeRanked, setBeforeRanked] = useState([]); // 이번 판 전 랭킹 (리더보드 움직임 시작점)
  const [boardDone, setBoardDone] = useState(false);

  useEffect(() => {
    setPlayer(loadPlayer());
    loadSiteSettings().then((d) => setGamesMode(d.gamesMode));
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
      setScores(await loadScores(game.id));
    } catch (err) {
      console.error(err);
      setRankError("랭킹을 불러오지 못했어요.");
      setScores([]);
    }
  }

  function begin(level) {
    setResult(null);
    setSaveState("");
    setRound((r) => r + 1);
    if (game.type === "battle") {
      const lv = level || battle?.level || "mid";
      setBattle({ level: lv, items: dealBattle(game, lv) });
    } else {
      setItems(playableItems(game)); // 문제 순서는 선생님이 정한 대로 (모두 같은 조건으로 경쟁)
    }
    setPhase("countdown");
  }

  function submitNickname(e, how = "solo") {
    e?.preventDefault();
    setMode(how);
    setNotice("");
    const nickname = cleanNickname(player.nickname);
    if (nickname.length < 2) return setFormError("닉네임을 2글자 이상 써 주세요.");
    setFormError("");
    const p = { ...player, nickname };
    savePlayer(p);
    setPlayer(p);
    if (game.type === "battle") setPhase("level");
    else begin();
  }

  async function finish(r) {
    const prevScores = scores || [];
    setBeforeRanked(rankedFor(prevScores, "all"));
    setBoardDone(false);
    setResult(r);
    setPhase("result");
    setScores(null);
    setSaveState("saving");
    const entry = {
      gameId: game.id,
      nickname: cleanNickname(player.nickname),
      playerId: player.playerId,
      score: Math.max(0, Math.min(100000, Math.round(r.score))),
      correct: r.correct,
      total: r.total,
      createdAt: serverTimestamp(),
      ...(game.type === "battle" ? { level: battle.level } : {}),
    };
    const local = { ...entry, id: "me-now", createdAt: { toMillis: () => Date.now() } };
    try {
      await withTimeout(addDoc(collection(db, "gameScores"), entry), 15000);
      setSaveState("saved");
    } catch (err) {
      console.error(err);
      setSaveState("error");
    }
    // 서버에 저장이 안 됐거나 늦게 보이면 이번 판 기록을 화면에만 더함
    const withMine = (list) =>
      list.some((x) => isMine(x, meTag) && x.score === local.score && (x.level || "") === (local.level || "")) ? list : [...list, local];
    try {
      setScores(withMine(await loadScores(game.id)));
    } catch (err) {
      console.error(err);
      setScores(withMine(prevScores));
    }
  }

  if (game === undefined || gamesMode === null) return <LoadingDots full label="게임을 불러오는 중" />;

  // "문법 배틀만" 설정이면 다른 게임은 학생에게 안 보임
  const blocked = game && gamesMode === "battle" && game.type !== "battle";
  const backHref = "/games?list=1"; // 목록으로 (게임이 하나뿐이어도 바로 다시 들어가지 않도록)
  const backLabel = "← 게임 목록";

  if (game === null || blocked) {
    return (
      <div className="page">
        <div className="topbar">
          <div className="brand">게임</div>
          <div className="actions">
            <Link href={backHref}>{backLabel}</Link>
          </div>
        </div>
        <NotFoundDisplay reason={loadError || "이 게임을 찾을 수 없어요. 게임 목록에서 다시 골라 주세요."} />
      </div>
    );
  }

  const isBattle = game.type === "battle";
  // 결과 화면은 내가 고른 레벨의 랭킹, 시작 화면은 고른 탭
  // 랭킹은 하나 (모든 레벨, 레벨 배율이 곱해진 점수)
  const ranked = scores ? rankedFor(scores, "all") : null;
  const playOthers = ranked ? ranked.filter((r) => !isMine(r, meTag)) : [];
  const counts = isBattle ? battleLevelCounts(game) : null;
  const myRank = ranked ? ranked.findIndex((x) => isMine(x, meTag)) : -1;
  const myBeforeRank = beforeRanked.findIndex((x) => isMine(x, meTag));
  const newBest = !!result && myRank >= 0 && (myBeforeRank < 0 || ranked[myRank].score > beforeRanked[myBeforeRank].score);
  const celebrate = newBest; // 첫 기록·최고 기록 경신이면 색종이
  const advice = result && isBattle ? levelAdvice(battle.level, result.correct, result.total) : null;
  const canPlay = (lv) => counts && counts[lv] >= 1;

  return (
    <div className="page game-page fade-in">
      <div className="topbar">
        <div className="brand">
          {gameTypeLabel(game.type)} <span className="game-beta">alpha</span>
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
            <Link href={backHref}>{backLabel}</Link>
          )}
        </div>
      </div>

      {phase === "intro" && (
        <>
          <header className="hero">
            <div className="hero-eyebrow">
              {gameTypeLabel(game.type)}
              {!isBattle && <> · 난이도 {levelLabel(game.level)} · 문제 {playableItems(game).length}개</>}
            </div>
            <h1 className="hero-title">{game.title}</h1>
            <p className="muted">
              {isBattle
                ? `먼저 내 레벨(하/중/상)을 골라요. 그 레벨에서 ${game.roundCount}문제가 무작위로 나와요. 문제는 ${kindsText(game)}. 빨리 맞힐수록, 어려운 레벨일수록 점수가 커요. 문제를 풀 때마다 랭킹에서 몇 위까지 올라갔는지 보여 줘요.`
                : game.type === "speed"
                ? `한국어 문장이 ${game.showSeconds}초 동안 보였다가 사라져요. 기억해서 영어로 쓰세요. 정답과 비슷할수록, 빠를수록 점수가 커요. (문제당 ${game.answerSeconds}초)`
                : `영어 문장에 쓰인 문법을 카드 4장 중에서 고르세요. 빨리 맞힐수록 점수가 커요. (문제당 ${game.answerSeconds}초)`}{" "}
              연속으로 맞히면 보너스!
            </p>
          </header>
          {notice && (
            <p className="multi-notice pop-in" role="status">
              {notice}
            </p>
          )}
          <form className="card game-intro" onSubmit={submitNickname}>
            <div className="field">
              <label htmlFor="gp-nick">닉네임</label>
              <input
                id="gp-nick"
                type="text"
                value={player.nickname}
                maxLength={NICKNAME_MAX}
                placeholder="랭킹에 보일 이름 (2~12글자)"
                autoComplete="off"
                onChange={(e) => setPlayer((p) => ({ ...p, nickname: e.target.value }))}
              />
            </div>
            {formError && <p className="error-text">{formError}</p>}
            <p className="muted" style={{ marginBottom: 12 }}>
              랭킹에는 닉네임만 보여요. 실명은 쓰지 않아도 돼요. 친구가 불쾌할 수 있는 닉네임은 선생님이 지울 수 있어요.
            </p>
            {isBattle ? (
              <div className="multi-mode">
                <button type="submit" className="btn btn-accent game-start">
                  🙋 혼자 하기
                  <small>랭킹에 올라가요</small>
                </button>
                <button type="button" className="btn game-start" onClick={() => submitNickname(null, "multi")}>
                  👥 같이 하기
                  <small>친구들과 동시에 · 방 안에서만 순위</small>
                </button>
              </div>
            ) : (
              <button type="submit" className="btn btn-accent game-start">
                게임 시작
              </button>
            )}
          </form>
          <section className="section" style={{ marginTop: 28 }}>
            <h2 className="game-type-title">
              🏆 랭킹
              {isBattle && (
                <span className="muted game-type-desc">레벨 배율(하 ×1 · 중 ×1.3 · 상 ×1.6)이 곱해진 점수</span>
              )}
            </h2>
            {rankError && <p className="error-text">{rankError}</p>}
            <Ranking ranked={ranked} playerId={meTag} showLevel={isBattle} />
          </section>
        </>
      )}

      {phase === "level" && (
        <LevelPicker
          counts={counts}
          picked={battle?.level}
          onPick={(lv) => {
            if (mode === "multi") {
              setBattle({ level: lv, items: [] });
              setPhase("multi");
            } else begin(lv);
          }}
          onBack={() => setPhase("intro")}
        />
      )}

      {phase === "multi" && battle && (
        <MultiPlay game={game} level={battle.level} nickname={cleanNickname(player.nickname)} onExit={(why) => {
            setNotice(why || "");
            setPhase("intro");
          }}
        />
      )}

      {phase === "countdown" && (
        <>
          {isBattle && (
            <p className="battle-vs">
              {player.nickname} <span>·</span> {levelLabel(battle.level)} 레벨 <span>·</span> {battle.items.length}문제
            </p>
          )}
          <Countdown onDone={() => setPhase("play")} />
        </>
      )}

      {phase === "play" &&
        (isBattle ? (
          <BattlePlay
            key={round}
            game={game}
            level={battle.level}
            nickname={player.nickname}
            items={battle.items}
            others={playOthers}
            onFinish={finish}
          />
        ) : (
          <GamePlay key={round} game={game} items={items} onFinish={finish} />
        ))}

      {phase === "result" && result && (
        <div className="fade-in">
          <div className="card game-result pop-in">
            <p className="muted">{game.title}</p>
            <ResultScore score={result.score} />
            {isBattle && (
              <p className="muted">
                {levelLabel(battle.level)} 레벨 (점수 ×{GAME_LEVELS.find((l) => l.key === battle.level)?.multiplier})
              </p>
            )}
            <p>
              {result.total}문제 중 <strong>{result.correct}개</strong> 정답
              {myRank >= 0 && (
                <>
                  {" "}
                  · 내 최고 기록 <strong>{myRank + 1}위</strong>
                </>
              )}
            </p>
            {saveState === "saving" && <p className="muted">점수 저장 중...</p>}
            {saveState === "error" && <p className="error-text">점수를 저장하지 못했어요. 인터넷 연결을 확인해 주세요.</p>}
            {advice && (
              <div className={`battle-advice ${advice.tone}`}>
                <strong>내가 고른 레벨: {levelLabel(battle.level)}</strong>
                <p>{advice.text}</p>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
              {advice && advice.suggest !== battle.level && canPlay(advice.suggest) && (
                <button type="button" className="btn btn-accent" onClick={() => begin(advice.suggest)}>
                  {levelLabel(advice.suggest)} 레벨 도전
                </button>
              )}
              <button type="button" className={advice && advice.suggest !== battle.level ? "btn btn-outline" : "btn btn-accent"} onClick={() => begin()}>
                {isBattle ? "같은 레벨 다시" : "다시 도전"}
              </button>
              {isBattle && (
                <button type="button" className="btn btn-outline" onClick={() => setPhase("level")}>
                  레벨 다시 고르기
                </button>
              )}
              <Link href="/games?list=1" className="btn btn-outline">
                게임 목록
              </Link>
            </div>
          </div>
          <section className="section" style={{ marginTop: 28 }}>
            <h2 className="game-type-title">🏆 랭킹</h2>
            {!ranked ? (
              <LoadingDots label="랭킹을 불러오는 중" />
            ) : (
              <>
                <p className={`live-newbest${newBest ? "" : " muted"}${boardDone ? " pop-in" : ""}`} aria-live="polite">
                  {!boardDone || myRank < 0
                    ? "\u00a0"
                    : !newBest
                    ? `최고 기록(${ranked[myRank].score.toLocaleString()}점)은 그대로예요. 다시 도전해 보세요!`
                    : myBeforeRank >= 0 && myRank < myBeforeRank
                    ? `🚀 ${myBeforeRank + 1}위 → ${myRank + 1}위로 올라갔어요!`
                    : myBeforeRank < 0
                    ? `✨ 첫 기록! ${myRank + 1}위로 들어왔어요`
                    : "✨ 내 최고 기록 경신!"}
                </p>
                <LiveLeaderboard
                  key={`board-${round}`}
                  before={beforeRanked}
                  after={ranked}
                  playerId={meTag}
                  showLevel={isBattle}
                  onSettled={() => setBoardDone(true)}
                />
                {boardDone && (
                  <div className="fade-in" style={{ marginTop: 28 }}>
                    <h2 className="game-type-title">🎖️ 시상대</h2>
                    <Podium ranked={ranked} playerId={meTag} />
                  </div>
                )}
                {celebrate && boardDone && <Confetti />}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
