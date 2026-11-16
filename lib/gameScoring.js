// 게임 (beta) 점수 계산. AI 없이 화면에서 바로 계산합니다 (빠르고 요금이 들지 않음).

export const GAME_TYPES = [
  { key: "speed", label: "스피드 영작", desc: "한국어를 잠깐 보고 빠르게 영작" },
  { key: "grammar", label: "문법 카드", desc: "문장에 쓰인 문법 카드 고르기" },
];

export function gameTypeLabel(key) {
  return GAME_TYPES.find((t) => t.key === key)?.label || "게임";
}

export const GAME_LEVELS = [
  { key: "easy", label: "하" },
  { key: "mid", label: "중" },
  { key: "hard", label: "상" },
];

export function levelLabel(key) {
  return GAME_LEVELS.find((l) => l.key === key)?.label || "중";
}

export const GAME_DEFAULTS = {
  speed: { showSeconds: 4, answerSeconds: 25 },
  grammar: { showSeconds: 0, answerSeconds: 15 },
};

export const MAX_GAME_ITEMS = 50;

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

// 랭킹에 보일 학번: 뒤 두 자리 가림 (10312 → 103**)
export function maskNumber(num) {
  const s = String(num || "").trim();
  if (s.length <= 2) return "*".repeat(s.length);
  return s.slice(0, -2) + "**";
}

// 학생별 최고 점수만 남겨 순위 매기기
export function bestPerStudent(scores) {
  const best = new Map();
  for (const sc of scores) {
    const key = `${sc.name}|${sc.numberMasked}`;
    const prev = best.get(key);
    const t = sc.createdAt?.toMillis?.() ?? 0;
    const pt = prev?.createdAt?.toMillis?.() ?? 0;
    if (!prev || sc.score > prev.score || (sc.score === prev.score && t < pt)) best.set(key, sc);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
}

// 저장된 게임 데이터 정리 (빠진 값 채우기)
export function normalizeGame(id, d) {
  const type = d?.type === "grammar" ? "grammar" : "speed";
  const def = GAME_DEFAULTS[type];
  const num = (v, fb, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb;
  };
  const items = (Array.isArray(d?.items) ? d.items : []).map((it, i) =>
    type === "speed"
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
    items,
    hidden: d?.hidden === true,
    order: d?.order,
    createdAt: d?.createdAt,
  };
}

// 플레이할 수 있는 문제만 (비어 있는 칸이 있는 문제는 빼기)
export function playableItems(game) {
  return game.items.filter((it) =>
    game.type === "speed"
      ? it.korean.trim() && it.answer.trim()
      : it.sentence.trim() && it.answer.trim() && it.wrongs.filter((w) => w.trim()).length >= 1
  );
}
