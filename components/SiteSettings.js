"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { loadSitePrefs, saveSitePrefs } from "@/lib/sitePrefs";

// 홈 화면 오른쪽 위 "설정": 마우스를 올리거나 누르면 아래에 작은 창이 열립니다.
export default function SiteSettings() {
  const [open, setOpen] = useState(false);
  const [notesEnabled, setNotesEnabled] = useState(true);
  const wrapRef = useRef(null);
  const closeTimer = useRef(0);
  const lastPointer = useRef("");

  useEffect(() => {
    setNotesEnabled(loadSitePrefs().notesEnabled);
  }, []);

  // 바깥을 누르면 닫기
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // 마우스로 올렸을 때만 열고 닫기 (터치는 누르기로)
  const onEnter = (e) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const onLeave = (e) => {
    if (e.pointerType !== "mouse") return;
    closeTimer.current = setTimeout(() => setOpen(false), 200);
  };

  function toggleNotes() {
    const next = !notesEnabled;
    setNotesEnabled(next);
    saveSitePrefs({ notesEnabled: next });
  }

  return (
    <div className="site-settings" ref={wrapRef} onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <button
        type="button"
        className="site-settings-btn"
        aria-expanded={open}
        aria-haspopup="true"
        onPointerDown={(e) => (lastPointer.current = e.pointerType)}
        // 마우스는 올리면 이미 열려 있으니 눌러도 닫지 않고, 터치는 누를 때마다 열고 닫기
        onClick={() => setOpen((o) => (lastPointer.current === "mouse" ? true : !o))}
      >
        설정
      </button>
      {open && (
        <div className="site-settings-pop" role="menu">
          <div className="site-settings-row">
            <div>
              <div className="site-settings-title">필기 도구</div>
              <div className="site-settings-desc">논술형 수업에서 펜 버튼 보이기</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notesEnabled}
              aria-label="필기 도구"
              className={`switch${notesEnabled ? " on" : ""}`}
              onClick={toggleNotes}
            >
              <span className="switch-knob" />
            </button>
          </div>
          <div className="site-settings-sep" />
          <Link href="/admin/login" className="site-settings-link">
            선생님 로그인
          </Link>
        </div>
      )}
    </div>
  );
}
