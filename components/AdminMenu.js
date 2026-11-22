"use client";

import { useState } from "react";
import Link from "next/link";

const MENU_ITEMS = [
  { href: "/admin/settings", label: "AI 설정" },
  { href: "/admin/new", label: "새 수업 만들기" },
  { href: "/admin", label: "수업 목록" },
  { href: "/admin/submissions", label: "사용 현황" },
  { href: "/admin/passages", label: "지문 즐겨찾기" },
  { href: "/admin/games", label: "게임 (alpha)" },
  { href: "/admin/pages", label: "페이지 관리" },
];

export default function AdminMenu() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="메뉴 열기"
        style={{
          background: "none",
          border: "none",
          fontSize: 24,
          lineHeight: 1,
          padding: "4px 8px",
          marginLeft: -8,
          cursor: "pointer",
          color: "inherit",
        }}
      >
        ≡
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 300,
            display: "flex",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "72%",
              maxWidth: 300,
              height: "100%",
              background: "var(--ink, #1a1a1a)",
              color: "#fff",
              padding: "20px 24px",
              overflowY: "auto",
              boxSizing: "border-box",
            }}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="메뉴 닫기"
              style={{
                background: "rgba(255,255,255,0.12)",
                border: "none",
                color: "#fff",
                width: 40,
                height: 40,
                borderRadius: 6,
                fontSize: 20,
                cursor: "pointer",
                marginBottom: 32,
              }}
            >
              ✕
            </button>
            <nav style={{ display: "flex", flexDirection: "column", gap: 28 }}>
              {MENU_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  style={{ color: "#fff", fontSize: 18, textDecoration: "none" }}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div style={{ flex: 1, background: "rgba(0,0,0,0.4)" }} />
        </div>
      )}
    </>
  );
}
