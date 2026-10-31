"use client";

import { useEffect, useState } from "react";
import NotFoundDisplay from "@/components/NotFoundDisplay";

export default function NotFound() {
  // 404 화면은 미리 만들어 두는 페이지라, 주소는 화면이 뜬 뒤에 읽어야 서버·브라우저 내용이 어긋나지 않음
  const [pathname, setPathname] = useState("");
  useEffect(() => {
    setPathname(window.location.pathname);
  }, []);

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand">영작 연습장</div>
      </div>
      <NotFoundDisplay
        reason={`요청하신 페이지를 찾을 수 없어요 (404)${pathname ? ` — 경로: ${pathname}` : ""}`}
      />
    </div>
  );
}
