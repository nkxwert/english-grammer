// 같이 하기 (멀티플레이). 서버 프로그램 없이 Firestore 실시간 기능으로 모든 화면을 맞춥니다.
// - 방: rooms/{게임id} 하나 (게임마다 방 1개)
// - 참가자: rooms/{게임id}/players/{기기번호_닉네임}
// - 다음 단계로 넘기는 일은 조건을 처음 본 학생 화면이 트랜잭션으로 함 (여럿이 동시에 해도 한 번만: seq 확인)
// - 이 점수는 혼자 하기 랭킹(gameScores)에 저장하지 않음
import { doc, increment, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { playableItems } from "@/lib/gameScoring";

export const MIN_AUTO_START = 3; // 이만큼 모이면 카운트다운 시작
export const MIN_READY_START = 2; // 모두 "바로 시작"을 누르면 이 인원부터 시작
export const COUNTDOWN_MS = 30000;
export const EXTEND_MS = 15000; // "더 기다리기" 한 번에 늘어나는 시간
export const COUNTDOWN_MAX_MS = 120000; // 카운트다운은 최대 2분까지
export const REVEAL_AUTO_MS = 20000; // 리더보드에서 20초 지나면 자동으로 넘어감
export const FINISHED_MS = 20000; // 끝난 뒤 20초 지나면 다음 판 자동 시작 (2명 이상일 때, 아니면 대기실로)
export const ALIVE_MS = 45000; // 이 시간 동안 소식이 없으면 나간 것으로 봄
export const HEARTBEAT_MS = 15000;
export const ALONE_MS = 90000; // 게임 중 최근 90초 안에 소식이 있는 사람이 1명 이하면 게임을 끝냄 (혼자서는 못 함, 잠깐 나갔다 오는 건 괜찮음)
export const IDLE_KICK_MS = 5 * 60 * 1000; // 5분 동안 화면을 떠나 있거나 아무것도 안 누르면 같이 하기에서 나감
export const MIN_PLAYERS = 2;
export const START_DELAY_MS = 4000; // 첫 문제 전 3·2·1·시작! (1초씩)
export const NEXT_DELAY_MS = 1500;
export const MAX_MEMBERS = 60;

export function roomRef(gameId) {
  return doc(db, "rooms", gameId);
}

// 문서 id에 못 쓰는 "/" 빼기
export function playerDocId(playerId, nickname) {
  return `${playerId}_${nickname}`.replace(/\//g, "_").slice(0, 80);
}

export function playerRef(gameId, pid) {
  return doc(db, "rooms", gameId, "players", pid);
}

// 문제 하나 = 라운드 키 (세션·라운드를 숫자 하나로)
export function roundKey(session, round) {
  return session * 1000 + round;
}

export function isAlive(p, now) {
  const t = p.lastSeen?.toMillis?.() ?? 0;
  return t > now - ALIVE_MS;
}

// 라운드 제한 시간(초): 스피드 영작·나머지 중 긴 쪽 (학생마다 문제 종류가 달라서)
export function roundLimitSeconds(game) {
  return Math.max(game.answerSeconds, game.speedSeconds);
}

// 글자로 정한 씨앗으로 섞기: 같은 씨앗이면 항상 같은 순서
// (같이 하기 도중 나갔다 들어와도 같은 문제가 나오도록)
function seededRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

// 내 레벨 문제를 섞어 rounds개 (모자라면 다시 섞어 이어 붙임).
// seed(게임·판·참가자)가 같으면 항상 같은 문제 순서
export function dealMulti(game, level, rounds, seed) {
  const pool = playableItems(game).filter((it) => it.level === level);
  if (!pool.length) return [];
  const rand = seededRandom(String(seed));
  let deck = [];
  while (deck.length < rounds) deck = deck.concat(seededShuffle(pool, rand));
  return deck.slice(0, rounds);
}

// 이 기기에 내 답 기록 (나갔다 들어와도 정답 공개 때 내 답·연속 정답이 그대로 보이도록)
function memoKey(gameId, pid) {
  return `multi:${gameId}:${pid}`;
}

export function loadMemo(gameId, pid, session) {
  try {
    const m = JSON.parse(localStorage.getItem(memoKey(gameId, pid)));
    if (m && m.session === session) return m;
  } catch {}
  return { session, results: {}, streak: 0 };
}

export function saveMemo(gameId, pid, memo) {
  try {
    localStorage.setItem(memoKey(gameId, pid), JSON.stringify(memo));
  } catch {}
}

export async function joinRoom(gameId, pid, data) {
  await setDoc(
    playerRef(gameId, pid),
    { ...data, lastSeen: serverTimestamp(), joinedAt: serverTimestamp() },
    { merge: true }
  );
}

export function heartbeat(gameId, pid) {
  return updateDoc(playerRef(gameId, pid), { lastSeen: serverTimestamp() }).catch(() => {});
}

// 나가기: 대기실·제출 인원에서는 바로 빠지지만(ALIVE_MS보다 오래전으로), 게임은 바로 끝나지 않게
// (ALONE_MS 안에 다시 들어오면 그대로 이어서 함)
export function leaveRoom(gameId, pid) {
  return updateDoc(playerRef(gameId, pid), { lastSeen: Timestamp.fromMillis(Date.now() - ALIVE_MS - 1000), startReady: -1 }).catch(() => {});
}

// 방 상태를 한 단계 바꾸기. expectSeq가 그대로일 때만 (다른 화면이 먼저 바꿨으면 아무것도 안 함)
// change(room) → { patch, players?: { pid: patch } } 또는 null
export async function transition(gameId, expectSeq, change) {
  try {
    await runTransaction(db, async (tx) => {
      const ref = roomRef(gameId);
      const snap = await tx.get(ref);
      const room = snap.exists() ? snap.data() : null;
      if ((room?.seq ?? 0) !== expectSeq) return;
      const res = change(room);
      if (!res) return;
      tx.set(ref, { ...emptyRoom(gameId), ...(room || {}), ...res.patch, seq: expectSeq + 1, updatedAt: serverTimestamp() });
      for (const [pid, p] of Object.entries(res.players || {})) tx.update(playerRef(gameId, pid), p);
    });
    return null;
  } catch (err) {
    console.warn("room transition", err?.message || err);
    return err;
  }
}

export function emptyRoom(gameId) {
  return {
    gameId,
    status: "waiting",
    seq: 0,
    session: 0,
    members: [],
    round: 0,
    rounds: 0,
    roundLimit: 0,
    countdownStart: 0,
    countdownEnd: 0,
    roundStart: 0,
    revealStart: 0,
    finishedAt: 0,
  };
}

// 지금 방 상태와 참가자들을 보고 다음 단계로 넘어갈지 정함 → transition에 넘길 change 함수 (없으면 null)
export function nextStep(room, players, game, now) {
  const r = room || emptyRoom(game.id);
  const alive = players.filter((p) => isAlive(p, now));

  const startGame = () => {
    const members = alive.slice(0, MAX_MEMBERS).map((p) => p.id);
    const session = (r.session || 0) + 1;
    // playLevel: 이번 판 레벨을 고정 (나갔다 들어오며 다른 레벨을 골라도 이번 판은 처음 레벨 그대로)
    const levelOf = Object.fromEntries(alive.map((p) => [p.id, p.level]));
    const playerPatches = Object.fromEntries(
      members.map((pid) => [
        pid,
        { session, playLevel: levelOf[pid] || "mid", score: 0, correct: 0, lastPoints: 0, lastCorrect: false, answeredKey: -1, readyKey: -1 },
      ])
    );
    return () => ({
      patch: {
        status: "question",
        session,
        members,
        round: 0,
        rounds: game.roundCount,
        roundLimit: roundLimitSeconds(game),
        roundStart: now + START_DELAY_MS,
        revealStart: 0,
        finishedAt: 0,
      },
      players: playerPatches,
    });
  };

  const allStartReady = alive.length >= MIN_READY_START && alive.every((p) => p.startReady === r.session);

  if (r.status === "waiting") {
    if (allStartReady) return startGame();
    if (alive.length >= MIN_AUTO_START) {
      return () => ({ patch: { status: "countdown", countdownStart: now, countdownEnd: now + COUNTDOWN_MS } });
    }
    return null;
  }

  if (r.status === "countdown") {
    if (alive.length < MIN_READY_START) return () => ({ patch: { status: "waiting", countdownStart: 0, countdownEnd: 0 } });
    if (now >= r.countdownEnd || allStartReady) return startGame();
    return null;
  }

  // 게임 중: 이번 판 참가자 중 아직 남아 있는 사람
  const members = players.filter((p) => r.members.includes(p.id) && p.session === r.session);
  const activeMembers = members.filter((p) => isAlive(p, now));
  const key = roundKey(r.session, r.round);

  // 혼자 남으면 게임 끝 (친구들이 나가서 1명 이하만 남은 상태가 1분 넘게 이어질 때)
  if (r.status === "question" || r.status === "reveal") {
    const recent = members.filter((p) => (p.lastSeen?.toMillis?.() ?? 0) > now - ALONE_MS);
    if (recent.length < MIN_PLAYERS) return () => ({ patch: { status: "finished", finishedAt: now } });
  }

  if (r.status === "question") {
    const roundEnd = r.roundStart + r.roundLimit * 1000 + 1500;
    const allAnswered = activeMembers.length > 0 && activeMembers.every((p) => p.answeredKey === key);
    if (now >= roundEnd || (now >= r.roundStart && allAnswered) || activeMembers.length === 0) {
      return () => ({ patch: { status: "reveal", revealStart: now } });
    }
    return null;
  }

  if (r.status === "reveal") {
    const allReady = activeMembers.length > 0 && activeMembers.every((p) => p.readyKey === key);
    if (now >= r.revealStart + REVEAL_AUTO_MS || allReady || activeMembers.length === 0) {
      if (r.round + 1 < r.rounds) {
        return () => ({ patch: { status: "question", round: r.round + 1, roundStart: now + NEXT_DELAY_MS, revealStart: 0 } });
      }
      return () => ({ patch: { status: "finished", finishedAt: now } });
    }
    return null;
  }

  if (r.status === "finished") {
    if (now >= r.finishedAt + FINISHED_MS) {
      // 2명 이상 남아 있으면 바로 다음 판 (대기실에서 기다리던 친구도 함께), 아니면 대기실로
      if (alive.length >= MIN_PLAYERS) return startGame();
      return () => ({ patch: { status: "waiting", members: [], countdownStart: 0, countdownEnd: 0, round: 0 } });
    }
    return null;
  }
  return null;
}

// 답 내기: 점수·맞힌 수를 더하고 이번 라운드에 냈다고 표시
export function submitAnswer(gameId, pid, { key, points, correct }) {
  return updateDoc(playerRef(gameId, pid), {
    score: increment(points),
    correct: increment(correct ? 1 : 0),
    lastPoints: points,
    lastCorrect: !!correct,
    answeredKey: key,
    lastSeen: serverTimestamp(),
  });
}

export function markReady(gameId, pid, key) {
  return updateDoc(playerRef(gameId, pid), { readyKey: key, lastSeen: serverTimestamp() });
}

export function markStartReady(gameId, pid, session) {
  return updateDoc(playerRef(gameId, pid), { startReady: session, lastSeen: serverTimestamp() });
}

// "더 기다리기": 카운트다운을 15초 늘림 (최대 2분)
export function extendCountdown(gameId, expectSeq) {
  return transition(gameId, expectSeq, (room) => {
    if (!room || room.status !== "countdown") return null;
    const end = Math.min(room.countdownEnd + EXTEND_MS, room.countdownStart + COUNTDOWN_MAX_MS);
    if (end <= room.countdownEnd) return null;
    return { patch: { countdownEnd: end } };
  });
}

// 이 탭(창)만의 번호: 같은 기기·같은 브라우저라도 탭마다 다른 참가자
// (새로고침하거나 나갔다 들어와도 같은 탭이면 그대로라서 하던 판을 이어서 함)
export function tabPlayerId() {
  try {
    let id = sessionStorage.getItem("multi:tab");
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).slice(0, 36);
      sessionStorage.setItem("multi:tab", id);
    }
    return id;
  } catch {
    return "tab-" + String(Math.random()).slice(2, 12);
  }
}
