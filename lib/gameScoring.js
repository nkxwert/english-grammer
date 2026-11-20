// 게임 (beta) 점수 계산. AI 없이 화면에서 바로 계산합니다 (빠르고 요금이 들지 않음).

export const GAME_TYPES = [
  { key: "speed", label: "스피드 영작", desc: "한국어를 잠깐 보고 빠르게 영작" },
  { key: "grammar", label: "문법 카드", desc: "문장에 쓰인 문법 카드 고르기" },
  { key: "battle", label: "문법 배틀", desc: "내 레벨 골라 스피드 영작·문법 퀴즈 · 문제마다 랭킹이 올라가요" },
];

// 문법 배틀 문제 종류
export const QUIZ_KINDS = [
  { key: "speed", label: "스피드 영작", desc: "한국어를 잠깐 보고 영작" },
  { key: "card", label: "문법 카드", desc: "문장에 쓰인 문법 고르기" },
  { key: "error", label: "틀린 곳 고르기", desc: "밑줄 중 어법상 틀린 것" },
  { key: "blank", label: "빈칸 채우기", desc: "빈칸에 알맞은 말 쓰기" },
];

export function quizKindLabel(key) {
  return QUIZ_KINDS.find((k) => k.key === key)?.label || "문법 카드";
}

export function gameTypeLabel(key) {
  return GAME_TYPES.find((t) => t.key === key)?.label || "게임";
}

// multiplier: 문법 배틀 점수 배율 (어려운 레벨일수록 크게 → 한 랭킹에서 공정하게)
export const GAME_LEVELS = [
  { key: "easy", label: "하", multiplier: 1, self: "기초부터 차근차근", selfDesc: "to부정사·동명사·수동태 같은 기본 문법을 다지고 싶어요" },
  { key: "mid", label: "중", multiplier: 1.3, self: "교과서는 자신 있어요", selfDesc: "관계대명사·현재완료·분사는 대체로 알아요" },
  { key: "hard", label: "상", multiplier: 1.6, self: "어려운 것도 도전!", selfDesc: "분사구문·가정법·도치까지 자신 있어요" },
];

export function levelMultiplier(key) {
  return GAME_LEVELS.find((l) => l.key === key)?.multiplier || 1;
}

export function levelLabel(key) {
  return GAME_LEVELS.find((l) => l.key === key)?.label || "중";
}

export const GAME_DEFAULTS = {
  speed: { showSeconds: 4, answerSeconds: 25 },
  grammar: { showSeconds: 0, answerSeconds: 15 },
  battle: { showSeconds: 4, answerSeconds: 20, speedSeconds: 25 },
};

export const BATTLE_ROUNDS = 10; // 한 판 문제 수 기본값 (게임마다 관리자가 바꿀 수 있음)
export const BATTLE_ROUNDS_MIN = 3;
export const BATTLE_ROUNDS_MAX = 30;

export const MAX_GAME_ITEMS = 50;
export const MAX_BATTLE_ITEMS = 120; // 문법 배틀은 레벨 3개 × 종류 여러 개라 넉넉히

export function maxItems(type) {
  return type === "battle" ? MAX_BATTLE_ITEMS : MAX_GAME_ITEMS;
}

const CONTRACTIONS = [
  [/\bwon't\b/gi, "will not"],
  [/\bcan't\b/gi, "can not"],
  [/\bcannot\b/gi, "can not"],
  [/\bshan't\b/gi, "shall not"],
  [/n't\b/gi, " not"],
  [/'m\b/gi, " am"],
  [/'re\b/gi, " are"],
  [/'ll\b/gi, " will"],
  [/'ve\b/gi, " have"],
];

// 화면에 보여 줄 단어 목록 (대소문자 그대로): 줄임말 풀기, 문장부호 빼기
function displayWords(s) {
  let t = String(s || "")
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"');
  for (const [re, to] of CONTRACTIONS) t = t.replace(re, to);
  return t
    .replace(/[^A-Za-z0-9'\s-]/g, " ")
    .replace(/(^|\s)'+|'+(\s|$)/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// 비교용 단어 목록: 위 목록을 소문자로
export function words(s) {
  return displayWords(s).map((w) => w.toLowerCase());
}

function charDist(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// 단어 하나를 바꿀 때 드는 비용 (0~1). 철자 한두 글자 실수는 조금만 깎음
function subCost(a, b) {
  if (a === b) return 0;
  const d = charDist(a, b);
  const ratio = d / Math.max(a.length, b.length);
  return ratio <= 0.34 && Math.max(a.length, b.length) >= 3 ? ratio * 0.9 : 1;
}

// 학생 답과 정답을 단어 단위로 맞춰 보기 → { similarity 0~1, diff[] }
// diff 항목: { kind: "ok"|"typo"|"wrong"|"missing"|"extra", word, expected }
export function compareSentence(student, answer) {
  const sShow = displayWords(student);
  const aShow = displayWords(answer);
  const s = sShow.map((w) => w.toLowerCase());
  const a = aShow.map((w) => w.toLowerCase());
  const m = s.length;
  const n = a.length;
  if (!n) return { similarity: 0, diff: [] };
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + subCost(s[i - 1], a[j - 1]));
    }
  }
  const diff = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const c = subCost(s[i - 1], a[j - 1]);
      if (Math.abs(dp[i][j] - (dp[i - 1][j - 1] + c)) < 1e-9) {
        diff.push({ kind: c === 0 ? "ok" : c < 1 ? "typo" : "wrong", word: sShow[i - 1], expected: aShow[j - 1] });
        i--;
        j--;
        continue;
      }
    }
    if (j > 0 && (i === 0 || Math.abs(dp[i][j] - (dp[i][j - 1] + 1)) < 1e-9)) {
      diff.push({ kind: "missing", word: "", expected: aShow[j - 1] });
      j--;
    } else {
      diff.push({ kind: "extra", word: sShow[i - 1], expected: "" });
      i--;
    }
  }
  diff.reverse();
  const similarity = Math.max(0, 1 - dp[m][n] / Math.max(m, n));
  return { similarity, diff };
}

// 정답·다른 정답 중 가장 비슷한 것 기준
export function bestMatch(student, answers) {
  let best = { similarity: 0, diff: [], answer: answers[0] || "" };
  for (const ans of answers) {
    if (!String(ans || "").trim()) continue;
    const r = compareSentence(student, ans);
    if (r.similarity > best.similarity || !best.diff.length) best = { ...r, answer: ans };
  }
  return best;
}

export const CORRECT_SIMILARITY = 0.9;
const MIN_SIMILARITY = 0.4;

// 한 문제 점수: 정확도 × (기본 500 + 빠를수록 최대 500) + 연속 정답 보너스
export function roundPoints({ accuracy, remaining, limit, streak }) {
  if (accuracy < MIN_SIMILARITY) return 0;
  const speed = limit > 0 ? Math.max(0, Math.min(1, remaining / limit)) : 0;
  const base = Math.round(accuracy * (500 + 500 * speed));
  const bonus = streak >= 2 ? Math.min(300, 50 * (streak - 1)) : 0;
  return base + bonus;
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

// ---- 틀린 곳 고르기: 문장 속 [[밑줄]] ----
export function splitMarked(sentence) {
  const parts = [];
  const re = /\[\[(.+?)\]\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(sentence))) {
    if (m.index > last) parts.push({ text: sentence.slice(last, m.index), mark: -1 });
    parts.push({ text: m[1], mark: parts.filter((p) => p.mark >= 0).length });
    last = m.index + m[0].length;
  }
  if (last < sentence.length) parts.push({ text: sentence.slice(last), mark: -1 });
  return parts;
}

export function markCount(sentence) {
  return (String(sentence || "").match(/\[\[(.+?)\]\]/g) || []).length;
}

// ---- 빈칸 채우기: 문장 속 ___ 하나 ----
export const BLANK_RE = /_{2,}/;

// 빈칸 답 비교: 대소문자·문장부호·띄어쓰기 무시 (철자·형태는 정확히)
export function blankCorrect(typed, answers) {
  const t = words(typed).join(" ");
  return !!t && answers.some((a) => words(a).join(" ") === t);
}

// ---- 닉네임 · 랭킹 ----
export const NICKNAME_MAX = 12;

export function cleanNickname(s) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, NICKNAME_MAX);
}

// 이 기기의 플레이어 번호 (같은 닉네임이 여럿이어도 기기별로 최고 점수를 따로 셈)
export function newPlayerId() {
  return (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).slice(0, 36);
}

export function displayName(sc) {
  return sc.nickname || sc.name || "이름 없음";
}

// 랭킹에서 "한 사람": 같은 기기 + 같은 닉네임. 닉네임을 바꾸면 새 사람으로 처음부터 올라감
export function playerTag(playerId, nickname) {
  return playerId ? `${playerId}|${nickname || ""}` : "";
}

export function playerKey(sc) {
  return sc.playerId ? `p:${playerTag(sc.playerId, sc.nickname)}` : `n:${sc.name}|${sc.numberMasked}`;
}

// me: playerTag(기기 번호, 지금 닉네임)
export function isMine(sc, me) {
  return !!me && !!sc.playerId && playerTag(sc.playerId, sc.nickname) === me;
}

// 학생(기기 + 닉네임)별 최고 점수만 남겨 순위 매기기
export function bestPerStudent(scores) {
  const best = new Map();
  for (const sc of scores) {
    const key = playerKey(sc);
    const prev = best.get(key);
    const t = sc.createdAt?.toMillis?.() ?? 0;
    const pt = prev?.createdAt?.toMillis?.() ?? 0;
    if (!prev || sc.score > prev.score || (sc.score === prev.score && t < pt)) best.set(key, sc);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
}

// 이번 판 기록을 랭킹에 반영 (서버에 저장이 안 됐거나 늦게 보일 때도 화면에서는 바로 보이도록)
export function mergeMyScore(ranked, entry) {
  const i = ranked.findIndex((r) => isMine(r, playerTag(entry.playerId, entry.nickname)));
  if (i >= 0 && ranked[i].score >= entry.score) return ranked;
  const list = ranked.filter((_, k) => k !== i);
  const pos = list.findIndex((r) => r.score < entry.score);
  list.splice(pos < 0 ? list.length : pos, 0, entry);
  return list;
}

// 문제를 풀 때마다: 지금까지 모은 점수가 다른 친구들의 최고 기록 중 몇 위인지
// (같은 점수면 친구가 위) → 0부터 시작하는 자리
export function runningRank(others, score) {
  return others.filter((r) => r.score >= score).length;
}

// 랭킹 보기: "all"(전체, 레벨 배율 점수) 또는 레벨별
export function rankedFor(scores, tab = "all") {
  return bestPerStudent(tab === "all" ? scores : scores.filter((s) => s.level === tab));
}

// 메타인지 피드백: 고른 레벨과 실제 정답률 비교
export function levelAdvice(level, correct, total) {
  const rate = total ? correct / total : 0;
  const idx = GAME_LEVELS.findIndex((l) => l.key === level);
  if (rate >= 0.8) {
    return idx < GAME_LEVELS.length - 1
      ? { tone: "up", text: `정답률 ${Math.round(rate * 100)}% — 생각보다 실력이 좋아요! 다음엔 "${GAME_LEVELS[idx + 1].label}" 레벨에 도전해 보세요.`, suggest: GAME_LEVELS[idx + 1].key }
      : { tone: "top", text: `정답률 ${Math.round(rate * 100)}% — 최상위 레벨도 거뜬해요! 자신을 정확히 알고 있네요.`, suggest: level };
  }
  if (rate < 0.4) {
    return idx > 0
      ? { tone: "down", text: `정답률 ${Math.round(rate * 100)}% — 조금 어려웠나 봐요. "${GAME_LEVELS[idx - 1].label}" 레벨에서 기초를 다지고 다시 올라와요.`, suggest: GAME_LEVELS[idx - 1].key }
      : { tone: "down", text: `정답률 ${Math.round(rate * 100)}% — 해설을 꼭 읽어 보고 한 번 더 도전해요. 반복하면 금방 늘어요!`, suggest: level };
  }
  return { tone: "fit", text: `정답률 ${Math.round(rate * 100)}% — 지금 레벨이 딱 맞아요. 이 레벨에서 1등을 노려 보세요!`, suggest: level };
}

function normalizeQuizItem(it, i) {
  const kind = QUIZ_KINDS.some((k) => k.key === it?.kind) ? it.kind : "card";
  const base = {
    id: String(it?.id || `g${i}`),
    kind,
    level: GAME_LEVELS.some((l) => l.key === it?.level) ? it.level : "mid",
    sentence: String(it?.sentence || ""),
    korean: String(it?.korean || ""),
    explanation: String(it?.explanation || ""),
  };
  if (kind === "error") {
    const n = markCount(base.sentence);
    const w = Math.round(Number(it?.wrongIndex));
    return { ...base, wrongIndex: Number.isFinite(w) && w >= 0 && w < n ? w : 0, fix: String(it?.fix || "") };
  }
  if (kind === "speed") {
    return {
      ...base,
      answer: String(it?.answer || ""),
      alternatives: (Array.isArray(it?.alternatives) ? it.alternatives : []).map(String).filter((s) => s.trim()),
    };
  }
  if (kind === "blank") {
    return {
      ...base,
      answers: (Array.isArray(it?.answers) ? it.answers : []).map(String).filter((s) => s.trim()),
      hint: String(it?.hint || ""),
    };
  }
  return {
    ...base,
    highlight: String(it?.highlight || ""),
    answer: String(it?.answer || ""),
    wrongs: (Array.isArray(it?.wrongs) ? it.wrongs : []).map(String).slice(0, 3),
  };
}

// 저장된 게임 데이터 정리 (빠진 값 채우기)
export function normalizeGame(id, d) {
  const type = d?.type === "grammar" || d?.type === "battle" ? d.type : "speed";
  const def = GAME_DEFAULTS[type];
  const num = (v, fb, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb;
  };
  const items = (Array.isArray(d?.items) ? d.items : []).map((it, i) =>
    type === "battle"
      ? normalizeQuizItem(it, i)
      : type === "speed"
      ? {
          id: String(it?.id || `g${i}`),
          korean: String(it?.korean || ""),
          answer: String(it?.answer || ""),
          alternatives: (Array.isArray(it?.alternatives) ? it.alternatives : []).map(String).filter((s) => s.trim()),
        }
      : {
          id: String(it?.id || `g${i}`),
          sentence: String(it?.sentence || ""),
          korean: String(it?.korean || ""),
          highlight: String(it?.highlight || ""),
          answer: String(it?.answer || ""),
          wrongs: (Array.isArray(it?.wrongs) ? it.wrongs : []).map(String).slice(0, 3),
          explanation: String(it?.explanation || ""),
        }
  );
  return {
    id,
    title: String(d?.title || "제목 없는 게임"),
    type,
    exam: d?.exam === "final" ? "final" : "midterm",
    level: GAME_LEVELS.some((l) => l.key === d?.level) ? d.level : "mid",
    showSeconds: num(d?.showSeconds, def.showSeconds, 0, 60),
    answerSeconds: num(d?.answerSeconds, def.answerSeconds, 5, 120),
    roundCount: num(d?.roundCount, BATTLE_ROUNDS, BATTLE_ROUNDS_MIN, BATTLE_ROUNDS_MAX),
    speedSeconds: num(d?.speedSeconds, 25, 5, 120),
    items,
    hidden: d?.hidden === true,
    order: d?.order,
    createdAt: d?.createdAt,
  };
}

// 문법 배틀 문제 하나가 풀 수 있는 상태인지
export function quizPlayable(it) {
  if (it.kind === "speed") return it.korean.trim() !== "" && it.answer.trim() !== "";
  if (!it.sentence.trim()) return false;
  if (it.kind === "error") return markCount(it.sentence) >= 3 && it.fix.trim() !== "";
  if (it.kind === "blank") return BLANK_RE.test(it.sentence) && it.answers.length > 0;
  return it.answer.trim() && it.wrongs.filter((w) => w.trim()).length >= 1;
}

// 플레이할 수 있는 문제만 (비어 있는 칸이 있는 문제는 빼기)
export function playableItems(game) {
  return game.items.filter((it) =>
    game.type === "battle"
      ? quizPlayable(it)
      : game.type === "speed"
      ? it.korean.trim() && it.answer.trim()
      : it.sentence.trim() && it.answer.trim() && it.wrongs.filter((w) => w.trim()).length >= 1
  );
}

// 문법 배틀: 레벨별로 풀 수 있는 문제 수
export function battleLevelCounts(game) {
  const counts = { easy: 0, mid: 0, hard: 0 };
  for (const it of playableItems(game)) counts[it.level]++;
  return counts;
}
