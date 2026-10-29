// 선생님이 글자로 표시한 문제 텍스트를 화면용 조각으로 나눕니다.

// 밑줄 문제: "He [[have]] lived here [[since]] 2010." → 밑줄 조각에 0부터 번호
export function splitUnderline(text) {
  const parts = [];
  const re = /\[\[([\s\S]+?)\]\]/g;
  let last = 0;
  let m;
  let index = 0;
  while ((m = re.exec(String(text || "")))) {
    if (m.index > last) parts.push({ type: "text", value: text.slice(last, m.index) });
    parts.push({ type: "mark", value: m[1], index: index++ });
    last = re.lastIndex;
  }
  if (last < String(text || "").length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

export function countUnderlines(text) {
  return splitUnderline(text).filter((p) => p.type === "mark").length;
}

export const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"];

// 대화문 빈칸: "(A)", "(B)"처럼 대문자 한 글자만 빈칸 (a(n) 같은 것은 글자 그대로).
// 같은 표시가 두 번 나오면 두 번째부터는 글자로 둠. seen을 넘기면 여러 글에 걸쳐 중복 확인
export function splitBlanks(text, seen = new Set()) {
  const parts = [];
  const s = String(text || "");
  const re = /\(([A-Z])\)/g;
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    if (m.index > last) parts.push({ type: "text", value: s.slice(last, m.index) });
    parts.push({ type: "blank", marker: m[1] });
    last = re.lastIndex;
  }
  if (last < s.length) parts.push({ type: "text", value: s.slice(last) });
  return parts;
}

// 대화문 + 지문에 나온 빈칸 표시 (나온 순서대로, 대화문 먼저)
export function dialogueMarkers(dialogue, passage) {
  const seen = new Set();
  const out = [];
  for (const [where, text] of [["dialogue", dialogue], ["passage", passage]]) {
    for (const p of splitBlanks(text, seen)) if (p.type === "blank") out.push({ marker: p.marker, where });
  }
  return out;
}

// "W: Hi.\nM: Hello." → [{ speaker: "W", text: "Hi." }, ...] (말한 사람 표시 없는 줄은 앞 줄에 이어 붙임)
export function parseDialogue(dialogue) {
  const lines = [];
  for (const raw of String(dialogue || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z가-힣]{1,10})\s*[:：]\s*(.*)$/);
    if (m) lines.push({ speaker: m[1], text: m[2] });
    else if (lines.length) lines[lines.length - 1].text += " " + line;
    else lines.push({ speaker: "", text: line });
  }
  return lines;
}

// 지문을 문장으로 나눔: [{ text, sep }] (sep = 문장 뒤 공백·줄바꿈, 다시 이으면 원문 그대로)
// 마침표·물음표·느낌표(+따옴표/괄호) 뒤에 공백이 오거나 줄이 바뀌면 문장 끝으로 봄
const ABBR = /\b(Mr|Mrs|Ms|Dr|Prof|St|vs|etc|e\.g|i\.e)\.$/i;
export function splitSentences(text) {
  const s = String(text || "");
  const out = [];
  let start = 0;
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    let end = -1;
    if (ch === "\n") end = i;
    else if (".!?".includes(ch)) {
      let j = i + 1;
      while (j < s.length && ".!?\"'”’)]".includes(s[j])) j++;
      if ((j >= s.length || /\s/.test(s[j])) && !(ch === "." && ABBR.test(s.slice(start, i + 1)))) end = j;
      else i = j - 1;
    }
    if (end >= 0) {
      let k = end;
      while (k < s.length && /\s/.test(s[k])) k++;
      const piece = s.slice(start, end);
      if (piece.trim()) out.push({ text: piece, sep: s.slice(end, k) });
      else if (out.length) out[out.length - 1].sep += s.slice(start, k);
      start = k;
      i = k;
      continue;
    }
    i++;
  }
  if (start < s.length) {
    const piece = s.slice(start);
    if (piece.trim()) out.push({ text: piece.replace(/\s+$/, ""), sep: piece.match(/\s*$/)[0] });
  }
  return out;
}

// 밑줄 문제 텍스트를 문장 단위로: [{ text, sep, marked }] ([[ ]]가 문장 전체를 감싼 경우만 marked)
export function sentenceMarks(markedText) {
  const plain = String(markedText || "").replace(/\[\[|\]\]/g, "");
  const marked = new Set(splitUnderline(markedText).filter((p) => p.type === "mark").map((p) => p.value.trim()));
  return splitSentences(plain).map((x) => ({ ...x, marked: marked.has(x.text.trim()) }));
}

export function joinSentenceMarks(list) {
  return list.map((x) => (x.marked ? `[[${x.text}]]` : x.text) + x.sep).join("");
}

// AI가 고른 문장 번호(n, 1부터)와 틀리게 바꾼 문장으로 밑줄 문제를 조립 (지문 나머지는 원문 그대로)
// 밑줄 5개·틀린 문장 1개 이상이 아니면 그 문제는 버림
export function buildUnderlineQuestions(sentences, aiQuestions) {
  const questions = [];
  for (const q of Array.isArray(aiQuestions) ? aiQuestions : []) {
    const byN = new Map();
    for (const m of Array.isArray(q?.marks) ? q.marks : []) {
      const n = Math.round(Number(m?.n)) - 1;
      if (!(n >= 0 && n < sentences.length) || byN.has(n)) continue;
      const wrongSentence = String(m?.wrongSentence || "").trim();
      const wrongPart = String(m?.wrongPart || "").trim();
      // 틀린 문장인데 바꾼 문장이 없거나, 원문과 똑같거나, 틀린 부분이 그 안에 없으면 맞는 문장으로 둠
      const wrong =
        (m?.wrong === true || m?.wrong === "true") &&
        !!wrongSentence &&
        wrongSentence !== sentences[n].text.trim() &&
        (!wrongPart || wrongSentence.includes(wrongPart));
      byN.set(n, {
        wrong,
        wrongSentence: wrong ? wrongSentence : "",
        wrongPart: wrong ? wrongPart : "",
        fix: wrong ? String(m?.fix || "").trim() : "",
        note: String(m?.note || "").trim(),
      });
    }
    const picked = [...byN.keys()].sort((a, b) => a - b).slice(0, 5);
    if (picked.length !== 5 || !picked.some((n) => byN.get(n).wrong)) continue;
    const text = sentences
      .map((x, i) => {
        if (!picked.includes(i)) return x.text + x.sep;
        const m = byN.get(i);
        return `[[${m.wrong ? m.wrongSentence : x.text}]]` + x.sep;
      })
      .join("");
    const marks = picked.map((n) => {
      const m = byN.get(n);
      return { wrong: m.wrong, wrongPart: m.wrongPart, fix: m.fix, fixSentence: m.wrong ? sentences[n].text : "", note: m.note };
    });
    questions.push({ text, marks });
  }
  return questions;
}
