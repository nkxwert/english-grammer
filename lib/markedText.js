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
