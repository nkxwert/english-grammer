// 목록 화면용 가벼운 읽기: 문서 전체(문제 내용 등) 대신 필요한 항목만 받기.
// Firestore 웹 SDK에는 "이 항목만" 읽는 기능이 없어서, 같은 Firestore의 REST API(runQuery + select)를 씀.
// 보안 규칙은 똑같이 적용됨 (lessons·passages·games는 원래 누구나 읽기 가능).
// 실패하면(차단·오류) 호출한 쪽이 예전 방식(전체 읽기)으로 대신 읽음.
import { Timestamp } from "firebase/firestore";
import { withTimeout } from "@/lib/withTimeout";

const PROJECT = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

function endpoint() {
  // 테스트용 에뮬레이터 (localStorage "__emu")
  const emu = typeof window !== "undefined" && window.localStorage?.getItem("__emu");
  const base = emu ? "http://127.0.0.1:8085/v1" : "https://firestore.googleapis.com/v1";
  return `${base}/projects/${PROJECT}/databases/(default)/documents:runQuery${emu ? "" : `?key=${API_KEY}`}`;
}

// Firestore REST 값 → 자바스크립트 값
function fromValue(v) {
  if (!v || typeof v !== "object") return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return Timestamp.fromDate(new Date(v.timestampValue));
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  return undefined;
}

// 컬렉션 문서들을 fields 항목만 읽기 → [{ id, ...항목 }]
export async function selectFields(collectionId, fields, { timeoutMs = 10000 } = {}) {
  const res = await withTimeout(
    fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          select: { fields: fields.map((f) => ({ fieldPath: f })) },
        },
      }),
    }),
    timeoutMs
  );
  if (!res.ok) throw new Error(`목록을 불러오지 못했어요 (${res.status})`);
  const rows = await res.json();
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r.document)
    .map((r) => ({
      id: r.document.name.split("/").pop(),
      ...Object.fromEntries(Object.entries(r.document.fields || {}).map(([k, v]) => [k, fromValue(v)])),
    }));
}

// 가벼운 읽기, 실패하면 fallback()(예전 방식: 문서 전체)으로 → [{ id, ... }]
export async function lightList(collectionId, fields, fallback) {
  try {
    return await selectFields(collectionId, fields);
  } catch (err) {
    console.warn(`가벼운 읽기 실패 (${collectionId}), 전체 읽기로 대신함:`, err?.message || err);
    return await fallback();
  }
}
