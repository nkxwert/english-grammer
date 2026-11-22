// 페이지 일시 중지(Shutdown). 관리자 "페이지 관리"에서 페이지마다 내리기/켜기.
// Firestore settings/pages 문서: { shutdown: { "/games": { reason, at }, ... } }
// - 키는 페이지 주소. "/"는 홈만, 나머지는 그 주소와 그 아래 주소 전부 (예: "/games" → /games, /games/abc)
// - 관리자 화면(/admin)은 절대 막지 않음 (관리자가 스스로 못 들어가게 되는 것 방지)
// - 페이지를 지우는 게 아니라 잠깐 가리는 것: 켜면 원래 페이지가 그대로 나옴
import { doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { withTimeout } from "@/lib/withTimeout";

export const PAGES_DOC = ["settings", "pages"];

// 관리자 화면에 기본으로 보여 줄 학생 페이지
export const STUDENT_PAGES = [
  { path: "/", label: "홈", desc: "첫 화면 (홈만, 다른 페이지는 그대로)" },
  { path: "/lesson", label: "수업 풀이", desc: "모든 수업 풀이 화면" },
  { path: "/analyze", label: "지문 분석", desc: "지문 분석 화면 전부" },
  { path: "/games", label: "게임", desc: "게임 목록과 모든 게임 (혼자 하기·같이 하기)" },
];

export const REASON_MAX = 500;

// 주소 정리: 앞에 "/" 붙이고, 끝의 "/"·물음표 뒤는 뺌
export function cleanPath(p) {
  let s = String(p || "").trim();
  if (!s) return "";
  try {
    if (/^https?:\/\//i.test(s)) s = new URL(s).pathname;
  } catch {}
  s = s.split(/[?#]/)[0];
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/{2,}/g, "/");
  if (s.length > 1) s = s.replace(/\/+$/, "");
  return s.slice(0, 200);
}

export function isAdminPath(p) {
  return p === "/admin" || p.startsWith("/admin/");
}

// 지금 주소를 막고 있는 항목 (가장 구체적인 주소 우선), 없으면 null
export function findShutdown(pathname, shutdown) {
  const path = cleanPath(pathname);
  if (!shutdown || isAdminPath(path)) return null;
  let best = null;
  for (const [key, v] of Object.entries(shutdown)) {
    if (!v) continue;
    const hit = key === "/" ? path === "/" : path === key || path.startsWith(key + "/");
    if (hit && (!best || key.length > best.key.length)) best = { key, ...v };
  }
  return best;
}

// 관리자: 전체 목록을 통째로 저장 (항목을 빼면 그 페이지가 다시 켜짐)
export async function saveShutdown(shutdown) {
  await withTimeout(setDoc(doc(db, ...PAGES_DOC), { shutdown }), 20000);
}
