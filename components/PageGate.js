"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { PAGES_DOC, findShutdown, isAdminPath } from "@/lib/pageShutdown";

const CACHE_KEY = "pages:shutdown";

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY)) || {};
  } catch {
    return {};
  }
}

// 모든 화면을 감싸서, 관리자가 내린 페이지면 원래 화면 대신 관리자가 쓴 사유만 보여 줌.
// - 설정을 기다리느라 페이지가 늦게 뜨지 않도록, 마지막으로 받은 설정(이 기기에 기억)으로 바로 판단하고
//   새 설정은 동시에 실시간으로 받아서 바뀌면 곧바로 반영 (학생이 보고 있는 중에 내리거나 켜도 바로 바뀜)
export default function PageGate({ children }) {
  const pathname = usePathname() || "/";
  const admin = isAdminPath(pathname);
  const [shutdown, setShutdown] = useState({});

  useEffect(() => {
    if (admin) return;
    setShutdown(readCache());
    return onSnapshot(
      doc(db, ...PAGES_DOC),
      (snap) => {
        const v = (snap.exists() && snap.data().shutdown) || {};
        setShutdown(v);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(v));
        } catch {}
      },
      () => {}
    );
  }, [admin]);

  if (admin) return children;
  const hit = findShutdown(pathname, shutdown);
  if (!hit) return children;
  return (
    <main className="page-shutdown" role="status">
      <p className="page-shutdown-text">{hit.reason}</p>
    </main>
  );
}
