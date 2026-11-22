"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { PAGES_DOC, findShutdown, isAdminPath } from "@/lib/pageShutdown";

const CACHE_KEY = "pages:shutdown";

function readCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE_KEY)) || null;
  } catch {
    return null;
  }
}

// 모든 화면을 감싸서, 관리자가 내린 페이지면 원래 화면 대신 관리자가 쓴 사유만 보여 줌.
// 설정은 실시간으로 받아서, 학생이 보고 있는 중에 내리거나 켜도 바로 바뀜.
export default function PageGate({ children }) {
  const pathname = usePathname() || "/";
  const admin = isAdminPath(pathname);
  const [shutdown, setShutdown] = useState(undefined); // undefined = 아직 모름

  useEffect(() => {
    if (admin) return;
    const cached = readCache();
    if (cached) setShutdown(cached);
    // 연결이 느리면 3초 뒤엔 그냥 보여 줌 (설정을 못 읽었다고 사이트가 막히지 않도록)
    const fallback = setTimeout(() => setShutdown((s) => (s === undefined ? {} : s)), 3000);
    const unsub = onSnapshot(
      doc(db, ...PAGES_DOC),
      (snap) => {
        const v = (snap.exists() && snap.data().shutdown) || {};
        setShutdown(v);
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify(v));
        } catch {}
      },
      () => setShutdown((s) => (s === undefined ? {} : s))
    );
    return () => {
      clearTimeout(fallback);
      unsub();
    };
  }, [admin]);

  if (admin) return children;
  if (shutdown === undefined) return null; // 잠깐 (보통 0.5초 안): 내려간 페이지가 잠깐 보였다 사라지지 않도록
  const hit = findShutdown(pathname, shutdown);
  if (!hit) return children;
  return (
    <main className="page-shutdown" role="status">
      <p className="page-shutdown-text">{hit.reason}</p>
    </main>
  );
}
