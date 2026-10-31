// 실제 내신 논술형의 "1단어로", "2~3단어", "13단어 이내", "첫 단어는 they",
// "<보기> 표현을 모두 있는 그대로 한 번씩" 같은 조건은 AI가 세면 자주 틀리는
// 종류라서, 숫자/문자 규칙으로 따로 저장해두고 코드로 정확히 검사합니다.
// 이 파일은 화면(조건 박스 자동 표시)과 서버(채점 전 사전 검사)가 같이 씁니다.

function toPosInt(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeLimit(v) {
  return toPosInt(v);
}

export function countWords(s) {
  return String(s || "")
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w)).length;
}

function normalizeForMatch(s) {
  return (
    " " +
    String(s || "")
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^a-z0-9'\- ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() +
    " "
  );
}

// <보기> 항목에 붙은 설명(괄호 속 뜻·"어형 변화 가능" 등, 한글)을 떼고 영어만 남김
export function cleanBankPhrase(phrase) {
  return String(phrase || "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^A-Za-z0-9'’\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// 단어 하나가 기본형의 규칙 변화형인지 (s/es/ed/d/ing, y→ied/ies, e 빼고 ing, 끝 자음 두 번)
function isInflectionOf(word, base) {
  if (word === base) return true;
  if (base.length < 2) return false;
  const forms = [base + "s", base + "es", base + "ed", base + "d", base + "ing", base + "er", base + "est"];
  if (base.endsWith("e")) forms.push(base.slice(0, -1) + "ing", base.slice(0, -1) + "er");
  if (base.endsWith("y")) forms.push(base.slice(0, -1) + "ied", base.slice(0, -1) + "ies", base.slice(0, -1) + "ier", base.slice(0, -1) + "iest");
  const last = base[base.length - 1];
  if (/[bdgklmnprt]/.test(last)) forms.push(base + last + "ed", base + last + "ing");
  return forms.includes(word);
}

// 어형 변화를 허용할 때: 보기 표현의 단어들이 (규칙 변화형까지 포함해) 순서대로 붙어 나오는 횟수
function countPhraseLoose(answer, phrase) {
  const a = normalizeForMatch(answer).trim().split(" ").filter(Boolean);
  const p = normalizeForMatch(phrase).trim().split(" ").filter(Boolean);
  if (!p.length) return 0;
  let count = 0;
  for (let i = 0; i + p.length <= a.length; i++) {
    if (p.every((w, k) => isInflectionOf(a[i + k], w))) count++;
  }
  return count;
}

function countPhrase(answer, phrase) {
  const a = normalizeForMatch(answer);
  const p = normalizeForMatch(phrase).trim();
  if (!p) return 0;
  const needle = " " + p + " ";
  let count = 0;
  let idx = 0;
  while ((idx = a.indexOf(needle, idx)) !== -1) {
    count += 1;
    idx += needle.length - 1;
  }
  return count;
}

// 위반 사항 목록(한국어 문장)을 돌려줍니다. 비어 있으면 통과.
// "대화문(지문)에 있는 단어만" 조건: 학생이 쓴 단어 중 그 글에 없는 단어 목록
export function wordsNotInSource(studentAnswer, sourceText, extraWords = []) {
  const toWords = (t) => normalizeForMatch(t).trim().split(" ").filter(Boolean);
  // <보기> 단어는 대화문/지문에 없어도 써도 됨
  const pool = new Set([...toWords(sourceText), ...extraWords.flatMap((w) => toWords(cleanBankPhrase(w)))]);
  return [...new Set(toWords(studentAnswer).filter((w) => !pool.has(w)))];
}

export const SOURCE_LABEL = { dialogue: "대화문", passage: "지문" };

export function checkHardConstraints({
  studentAnswer,
  minWords,
  maxWords,
  startsWith,
  wordBank,
  wordBankRequireAll,
  source,
  sourceText,
  allowInflection,
}) {
  const violations = [];
  // 어형 변화를 허용하지 않을 때만 코드로 정확히 검사 (허용하면 AI가 판단)
  if (SOURCE_LABEL[source] && sourceText && !allowInflection) {
    const extra = wordsNotInSource(studentAnswer, sourceText, Array.isArray(wordBank) ? wordBank : []);
    if (extra.length > 0) {
      violations.push(`${SOURCE_LABEL[source]}에 없는 단어를 썼어요: ${extra.slice(0, 5).join(", ")}`);
    }
  }
  const words = countWords(studentAnswer);
  const min = toPosInt(minWords);
  const max = toPosInt(maxWords);

  if (min && words < min) {
    violations.push(`단어 수가 부족해요 (최소 ${min}단어 필요, 지금 ${words}단어)`);
  }
  if (max && words > max) {
    violations.push(`단어 수가 너무 많아요 (최대 ${max}단어, 지금 ${words}단어)`);
  }

  const start = normalizeForMatch(startsWith).trim();
  if (start) {
    const a = normalizeForMatch(studentAnswer);
    if (!a.startsWith(" " + start + " ")) {
      violations.push(`첫 단어는 반드시 '${String(startsWith).trim()}'(으)로 시작해야 해요`);
    }
  }

  if (wordBankRequireAll && Array.isArray(wordBank) && wordBank.length > 0) {
    wordBank.forEach((raw) => {
      const phrase = cleanBankPhrase(raw);
      if (!phrase) return;
      // 어형 변화를 허용하면 규칙 변화형도 사용한 것으로 봄. 그래도 못 찾으면(불규칙 변화 등)
      // 여기서 틀렸다고 하지 않고 AI가 조건을 보고 판단
      const n = allowInflection ? countPhraseLoose(studentAnswer, phrase) : countPhrase(studentAnswer, phrase);
      if (n === 0 && allowInflection) return;
      if (n === 0) {
        violations.push(`<보기>의 '${phrase}'을(를) 있는 그대로 사용해야 해요`);
      } else if (n > 1) {
        violations.push(`<보기>의 '${phrase}'은(는) 한 번만 사용해야 해요`);
      }
    });
  }

  return violations;
}

// ---- 화면용: 조건 박스에 자동으로 붙는 문장들 ----

function describeWordLimit(min, max) {
  if (min && max) return min === max ? `${min}단어로` : `${min}~${max}단어로`;
  if (max) return `최대 ${max}단어로`;
  if (min) return `${min}단어 이상으로`;
  return "";
}

// ["A","B","C","D"] -> "(A)~(D)", ["A","C"] -> "(A), (C)"
function formatMarkers(markers) {
  const sorted = [...markers].sort();
  const groups = [];
  let run = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].charCodeAt(0) === sorted[i - 1].charCodeAt(0) + 1) run.push(sorted[i]);
    else {
      groups.push(run);
      run = [sorted[i]];
    }
  }
  groups.push(run);
  return groups
    .map((g) => (g.length >= 3 ? `(${g[0]})~(${g[g.length - 1]})` : g.map((m) => `(${m})`).join(", ")))
    .join(", ");
}

function groupBy(blanks, keyFn) {
  const map = new Map();
  blanks.forEach((b) => {
    const key = keyFn(b);
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(b.marker);
  });
  return Array.from(map.entries()).map(([key, markers]) => ({ key, markers }));
}

// 빈칸들의 구조화된 규칙(단어 수/첫 단어/보기 전부 사용)을 조건 박스용 문장으로 바꿉니다.
export function buildRuleLines(blanks) {
  const total = blanks.length;
  const lines = [];

  groupBy(blanks, (b) => describeWordLimit(toPosInt(b.minWords), toPosInt(b.maxWords))).forEach(
    ({ key, markers }) => {
      if (total <= 1) lines.push(`${key} 작성할 것`);
      else if (markers.length === total) lines.push(`${formatMarkers(markers)} 모두 ${key} 작성할 것`);
      else lines.push(`${formatMarkers(markers)}는 ${key} 작성할 것`);
    }
  );

  groupBy(blanks, (b) => (b.startsWith ? String(b.startsWith).trim() : "")).forEach(
    ({ key, markers }) => {
      if (total <= 1) lines.push(`첫 단어는 반드시 '${key}'일 것`);
      else lines.push(`${formatMarkers(markers)}의 첫 단어는 반드시 '${key}'일 것`);
    }
  );

  groupBy(blanks, (b) =>
    SOURCE_LABEL[b.source] ? `${SOURCE_LABEL[b.source]}에 있는 단어만 사용할 것${b.allowInflection ? " (필요하면 어형 변화 가능)" : " (어형 그대로)"}` : ""
  ).forEach(({ key, markers }) => {
    if (total <= 1) lines.push(key);
    else if (markers.length === total) lines.push(`${formatMarkers(markers)} 모두 ${key}`);
    else lines.push(`${formatMarkers(markers)}는 ${key}`);
  });

  const bankMarkers = blanks
    .filter((b) => b.wordBankRequireAll && b.wordBank && b.wordBank.length > 0 && !b.allowInflection)
    .map((b) => b.marker);
  const bankLooseMarkers = blanks
    .filter((b) => b.wordBankRequireAll && b.wordBank && b.wordBank.length > 0 && b.allowInflection)
    .map((b) => b.marker);
  if (bankLooseMarkers.length > 0) {
    if (total <= 1) lines.push("<보기>의 표현을 모두 한 번씩 사용할 것 (필요하면 어형 변화 가능)");
    else lines.push(`${formatMarkers(bankLooseMarkers)}는 <보기>의 표현을 모두 한 번씩 사용할 것 (필요하면 어형 변화 가능)`);
  }
  if (bankMarkers.length > 0) {
    if (total <= 1) lines.push("<보기>의 표현을 모두, 있는 그대로 한 번씩 사용할 것");
    else lines.push(`${formatMarkers(bankMarkers)}는 <보기>의 표현을 모두, 있는 그대로 한 번씩 사용할 것`);
  }

  return lines;
}
