"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  COUNTDOWN_MAX_MS,
  HEARTBEAT_MS,
  MIN_AUTO_START,
  MIN_READY_START,
  REVEAL_AUTO_MS,
  FINISHED_MS,
  dealMulti,
  extendCountdown,
  heartbeat,
  isAlive,
  joinRoom,
  leaveRoom,
  markReady,
  markStartReady,
  nextStep,
  playerDocId,
  playerRef,
  loadMemo,
  saveMemo,
  roomRef,
  roundKey,
  submitAnswer,
  transition,
} from "@/lib/multiplayer";
import { levelAdvice, levelLabel, levelMultiplier, playerTag, roundPoints } from "@/lib/gameScoring";
import { Feedback, QuizTurn, gradeSpeed, isCorrect } from "@/components/BattlePlay";
import { SpeedRound, TimeBar } from "@/components/GamePlay";
import LiveLeaderboard, { Confetti, Podium } from "@/components/LiveLeaderboard";
import LoadingDots from "@/components/LoadingDots";

function secs(ms) {
  return Math.max(0, Math.ceil(ms / 1000));
}

// 방 리더보드용 줄 (이번 판 참가자)
function boardRows(members, round, minusThisRound) {
  return members
    .map((p) => ({
      id: p.id,
      playerId: p.playerId,
      nickname: p.nickname,
      level: p.playLevel || p.level,
      score: (p.score || 0) - (minusThisRound(p) ? p.lastPoints || 0 : 0),
      correct: (p.correct || 0) - (minusThisRound(p) && p.lastCorrect ? 1 : 0),
      total: round + 1,
    }))
    .sort((a, b) => b.score - a.score || String(a.nickname).localeCompare(String(b.nickname), "ko"));
}

// 같이 하기 한 판 전체: 대기실 → 문제(점수 비공개) → 정답·방 리더보드 → … → 최종 순위
export default function MultiPlay({ game, level, nickname, playerId, onExit }) {
  const pid = playerDocId(playerId, nickname);
  const meTag = playerTag(playerId, nickname);
  const [room, setRoom] = useState(undefined); // undefined = 불러오는 중, null = 아직 방 없음
  const [players, setPlayers] = useState([]);
  const [offset, setOffset] = useState(0); // 서버 시계 - 내 시계
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  // 이번 판 내 답 기록 { session, results: {라운드 키: 결과}, streak } — 기기에 저장해서 다시 들어와도 유지
  const memo = useRef({ session: -1, results: {}, streak: 0 });
  const busy = useRef(false);
  const startLeftMemo = useRef({}); // 라운드 키 → 그 문제를 처음 볼 때 남은 시간 (한 번 정하면 그대로)
  const lastTry = useRef(0);

  // 방·참가자 실시간 구독, 입장·하트비트·퇴장
  useEffect(() => {
    let alive = true;
    const unsubRoom = onSnapshot(
      roomRef(game.id),
      (snap) => alive && setRoom(snap.exists() ? snap.data() : null),
      (err) => setError("방에 연결하지 못했어요: " + err.message)
    );
    const unsubPlayers = onSnapshot(
      collection(db, "rooms", game.id, "players"),
      // 방금 쓴 서버 시각은 확정 전까지 비어 있어서 "나간 사람"으로 보이므로 예상 시각으로 채움
      (snap) => alive && setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))),
      (err) => setError("참가자 목록을 불러오지 못했어요: " + err.message)
    );
    // 내 문서에 서버 시각이 찍히면 내 시계와의 차이를 계산 (모든 화면의 타이머를 맞추기 위해)
    // 내 문서가 다른 이유(게임 시작 등)로 바뀔 때는 예전 시각이 그대로 와서 시계가 크게 어긋나므로,
    // 서버 시각이 "새로 찍혔을 때"만 계산 (그 차이는 통신 시간만큼만 남음)
    let lastStamp = 0;
    const unsubMe = onSnapshot(playerRef(game.id, pid), { includeMetadataChanges: true }, (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
      const t = snap.data().lastSeen?.toMillis?.();
      if (!t || t <= 1 || t === lastStamp) return;
      lastStamp = t;
      setOffset(t - Date.now());
    });
    joinRoom(game.id, pid, { playerId, nickname, level, startReady: -1 }).catch((err) =>
      setError("방에 들어가지 못했어요: " + err.message)
    );
    const hb = setInterval(() => heartbeat(game.id, pid), HEARTBEAT_MS);
    const bye = () => leaveRoom(game.id, pid);
    window.addEventListener("pagehide", bye);
    return () => {
      alive = false;
      unsubRoom();
      unsubPlayers();
      unsubMe();
      clearInterval(hb);
      window.removeEventListener("pagehide", bye);
      bye();
    };
  }, [game.id, pid]);

  // 0.25초마다 시계를 움직이고, 다음 단계로 넘어갈 때가 됐으면 넘김
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), 250);
    return () => clearInterval(t);
  }, [offset]);

  useEffect(() => {
    if (room === undefined || busy.current) return;
    if (now - lastTry.current < 700 + Math.random() * 500) return; // 여러 화면이 한꺼번에 시도하지 않도록
    const change = nextStep(room, players, game, now);
    if (!change) return;
    lastTry.current = now;
    busy.current = true;
    transition(game.id, room?.seq ?? 0, change).finally(() => {
      busy.current = false;
    });
  }, [now, room, players, game]);

  const me = players.find((p) => p.id === pid);
  const r = room || { status: "waiting", session: 0, members: [], round: 0, rounds: 0 };
  const amMember = !!me && r.members?.includes(pid) && me.session === r.session && r.status !== "waiting" && r.status !== "countdown";
  const key = roundKey(r.session, r.round);
  // 이번 판 레벨: 시작할 때 고정된 것 (나갔다 들어와서 다른 레벨을 골라도 그대로)
  const playLevel = amMember && me.playLevel ? me.playLevel : level;
  // 문제 순서는 (게임·판·나)로 정해져서 나갔다 들어와도 같음
  const deck = useMemo(
    () => (amMember ? dealMulti(game, playLevel, r.rounds, `${game.id}|${r.session}|${pid}`) : []),
    [amMember, r.session, r.rounds, playLevel, game, pid]
  );
  if (amMember && memo.current.session !== r.session) memo.current = loadMemo(game.id, pid, r.session);
  const results = { current: memo.current.results };
  const item = deck[r.round];

  if (error) {
    return (
      <div className="card">
        <p className="error-text">{error}</p>
        <button type="button" className="btn btn-outline" onClick={onExit}>
          나가기
        </button>
      </div>
    );
  }
  if (room === undefined || !me) return <LoadingDots label="방에 들어가는 중" />;

  const alive = players.filter((p) => isAlive(p, now));

  // ---- 대기실 ----
  if (r.status === "waiting" || r.status === "countdown") {
    const ready = alive.filter((p) => p.startReady === r.session);
    const iReady = me.startReady === r.session;
    const counting = r.status === "countdown";
    const left = counting ? r.countdownEnd - now : 0;
    const canExtend = counting && r.countdownEnd < r.countdownStart + COUNTDOWN_MAX_MS;
    return (
      <div className="fade-in">
        <div className="card multi-lobby">
          <p className="muted">같이 하기 · {game.title}</p>
          {counting ? (
            <p className="multi-count">
              <span key={secs(left)} className="pop-in">
                {secs(left)}
              </span>
              초 뒤 시작!
            </p>
          ) : (
            <p className="multi-count small">친구를 기다리는 중…</p>
          )}
          <p className="muted">
            {MIN_AUTO_START}명 이상 모이면 30초 뒤 시작해요. 모두 &quot;바로 시작&quot;을 누르면 바로 시작해요 ({MIN_READY_START}명부터).
          </p>
          <div className="multi-actions">
            <button
              type="button"
              className={iReady ? "btn btn-outline" : "btn btn-accent"}
              onClick={() => markStartReady(game.id, pid, iReady ? -1 : r.session)}
            >
              {iReady ? "바로 시작 취소" : "바로 시작"} ({ready.length}/{alive.length})
            </button>
            {counting && (
              <button type="button" className="btn btn-outline" disabled={!canExtend} onClick={() => extendCountdown(game.id, r.seq ?? 0)}>
                +15초 기다리기
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={onExit}>
              나가기
            </button>
          </div>
        </div>
        <h2 className="game-type-title" style={{ marginTop: 20 }}>
          👥 들어온 친구 {alive.length}명
        </h2>
        <div className="multi-players">
          {alive.map((p) => (
            <span key={p.id} className={`multi-player${p.id === pid ? " me" : ""}${p.startReady === r.session ? " ready" : ""}`}>
              <span className={`battle-level-tag lv-${p.level}`}>{levelLabel(p.level)}</span>
              {p.nickname}
              {p.startReady === r.session && " ✓"}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // ---- 게임 중인데 이번 판 참가자가 아님 ----
  if (!amMember) {
    return (
      <div className="card multi-lobby fade-in">
        <p className="multi-count small">지금 다른 친구들이 게임 중이에요</p>
        <p className="muted">
          {r.status === "finished" ? "곧 끝나요." : `${r.round + 1} / ${r.rounds} 문제 진행 중`} 다음 판에 같이 할 수 있어요. 이 화면에서 기다려 주세요.
        </p>
        <button type="button" className="btn btn-outline" onClick={onExit}>
          나가기
        </button>
      </div>
    );
  }

  const mult = levelMultiplier(playLevel);
  const members = players.filter((p) => r.members.includes(p.id) && p.session === r.session);
  const activeMembers = members.filter((p) => isAlive(p, now));
  const answeredThis = (p) => p.answeredKey === key;
  const myVisibleScore = (me.score || 0) - (r.status === "question" && answeredThis(me) ? me.lastPoints || 0 : 0);

  const header = (
    <div className="battle-board solo">
      <div className="battle-player active">
        <span className="battle-player-name">
          {nickname} <span className={`battle-level-tag lv-${playLevel}`}>{levelLabel(playLevel)}</span>
        </span>
        <span className="battle-player-score">{myVisibleScore.toLocaleString()}</span>
      </div>
      <div className="battle-round">
        <span>
          {Math.min(r.round + 1, r.rounds)}/{r.rounds}
        </span>
        <small>문제</small>
      </div>
      <div className="battle-player rank">
        <span className="battle-player-name">같이 하는 친구</span>
        <span className="battle-player-score">
          {activeMembers.length}
          <small>명</small>
        </span>
      </div>
    </div>
  );

  // ---- 문제 ----
  if (r.status === "question") {
    if (now < r.roundStart) {
      const n = Math.min(3, secs(r.roundStart - now)); // 3·2·1
      return (
        <div className="game-play">
          {header}
          <div className="game-countdown">
            {/* 첫 문제는 3·2·1 (숫자마다 애니메이션), 그 뒤로는 "다음 문제!"를 한 번만 */}
            {r.round === 0 ? (
              <span key={`n${n}`} className="game-countdown-num">
                {n}
              </span>
            ) : (
              <span key={`next${r.round}`} className="game-countdown-num next">
                다음 문제!
              </span>
            )}
          </div>
        </div>
      );
    }
    const limit = item?.kind === "speed" ? game.speedSeconds : game.answerSeconds;
    // 문제 중간에 들어왔으면 남은 시간만 (타이머 막대가 처음부터 꽉 차 보이지 않도록)
    if (startLeftMemo.current[key] === undefined) {
      startLeftMemo.current[key] = Math.max(1, Math.min(limit, Math.round(limit - (now - r.roundStart) / 1000)));
    }
    const startLeft = startLeftMemo.current[key];
    const roundLeft = r.roundStart + r.roundLimit * 1000 - now;
    const answered = answeredThis(me) || !!results.current[key];

    function answer(picked) {
      if (results.current[key] || !item) return;
      const remaining = Math.max(0, limit - (Date.now() + offset - r.roundStart) / 1000);
      const graded = item.kind === "speed" ? gradeSpeed(item, picked) : { correct: isCorrect(item, picked) };
      const accuracy = item.kind === "speed" ? graded.similarity : graded.correct ? 1 : 0;
      const streak = graded.correct ? memo.current.streak + 1 : 0;
      memo.current.streak = streak;
      const points = Math.round(roundPoints({ accuracy, remaining, limit, streak }) * mult);
      results.current[key] = { picked, points, ...graded };
      saveMemo(game.id, pid, memo.current);
      submitAnswer(game.id, pid, { key, points, correct: graded.correct }).catch(() => {});
      setNow(Date.now() + offset);
    }

    return (
      <div className="game-play">
        {header}
        {!item ? (
          <p className="muted">이 레벨에 문제가 없어요.</p>
        ) : answered ? (
          <div className="card multi-wait pop-in">
            <p className="multi-count small">제출했어요!</p>
            <p className="muted">
              다른 친구들 기다리는 중… ({members.filter(answeredThis).length}/{activeMembers.length}명 제출) · 점수는 모두 낸 뒤에 공개돼요
            </p>
            <TimeBar left={Math.max(0, roundLeft / 1000)} total={r.roundLimit} />
          </div>
        ) : item.kind === "speed" ? (
          <SpeedRound key={key} item={item} showSeconds={Math.min(game.showSeconds, startLeft)} answerSeconds={startLeft} onAnswer={(typed) => answer(typed)} />
        ) : (
          <QuizTurn key={key} item={item} limit={startLeft} hideAnswer onAnswer={(picked) => answer(picked)} picked={undefined} />
        )}
      </div>
    );
  }

  // ---- 정답 공개 + 방 리더보드 ----
  if (r.status === "reveal") {
    // 이 기기에 내 답이 없으면(다른 기기·기록 지움) 서버에 남은 점수로 보여 줌
    const fromServer = answeredThis(me);
    const mine = results.current[key] || {
      picked: fromServer ? "" : null,
      points: fromServer ? me.lastPoints || 0 : 0,
      correct: fromServer ? !!me.lastCorrect : false,
      similarity: fromServer && me.lastCorrect ? 1 : 0,
      diff: [],
      matched: item?.answer || "",
    };
    const readyCount = activeMembers.filter((p) => p.readyKey === key).length;
    const iReady = me.readyKey === key;
    const before = boardRows(members, r.round, answeredThis);
    const after = boardRows(members, r.round, () => false);
    const autoLeft = r.revealStart + REVEAL_AUTO_MS - now;
    return (
      <div className="game-play">
        {header}
        {item && (
          <Feedback
            key={`fb-${key}`}
            item={item}
            result={mine}
            onNext={() => markReady(game.id, pid, key)}
            nextDisabled={iReady}
            nextLabel={iReady ? `친구들 기다리는 중 (${readyCount}/${activeMembers.length} 준비)` : `넘어가기 (${readyCount}/${activeMembers.length} 준비)`}
          >
            <div className="mini-board">
              <div className="mini-board-head">
                <span>🏆 같이 하는 친구들 순위</span>
                <span className="muted">{secs(autoLeft)}초 뒤 자동으로 넘어가요</span>
              </div>
              <LiveLeaderboard key={`lb-${key}`} before={before} after={after} playerId={meTag} showLevel limit={8} />
            </div>
          </Feedback>
        )}
      </div>
    );
  }

  // ---- 끝: 최종 순위 ----
  const final = boardRows(members, r.rounds - 1, () => false);
  const myRank = final.findIndex((x) => x.id === pid);
  const advice = levelAdvice(playLevel, me.correct || 0, r.rounds);
  return (
    <div className="fade-in">
      <div className="card game-result pop-in">
        <p className="muted">같이 하기 · {game.title}</p>
        <p className={`battle-outcome${myRank === 0 ? " win" : ""}`}>{myRank === 0 ? "🏆 1등!" : `${myRank + 1}등`}</p>
        <p className="game-result-score">{(me.score || 0).toLocaleString()}점</p>
        <p>
          {r.rounds}문제 중 <strong>{me.correct || 0}개</strong> 정답 · {final.length}명 중 {myRank + 1}등
        </p>
        <div className={`battle-advice ${advice.tone}`}>
          <strong>내가 고른 레벨: {levelLabel(playLevel)}</strong>
          <p>{advice.text}</p>
        </div>
        <p className="muted" style={{ marginTop: 12 }}>
          {secs(r.finishedAt + FINISHED_MS - now)}초 뒤 대기실로 돌아가요. 같이 하기 점수는 랭킹에 올라가지 않아요.
        </p>
        <button type="button" className="btn btn-outline" style={{ marginTop: 8 }} onClick={onExit}>
          나가기
        </button>
      </div>
      <h2 className="game-type-title" style={{ marginTop: 24 }}>
        🎖️ 시상대
      </h2>
      <Podium ranked={final} playerId={meTag} />
      <LiveLeaderboard before={final} after={final} playerId={meTag} showLevel limit={10} />
      {(myRank === 0 || (myRank >= 0 && myRank < 3 && final.length >= 5)) && <Confetti />}
    </div>
  );
}
