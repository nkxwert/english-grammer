"use client";

import { useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortPassages } from "@/lib/sortByOrder";
import { withTimeout } from "@/lib/withTimeout";
import { PassagePickerSkeleton } from "@/components/Skeleton";

export default function PassagePicker({ onSelect }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passages, setPassages] = useState(null); // null = 아직 안 불러옴
  const [error, setError] = useState("");

  async function handleToggle() {
    const willOpen = !open;
    setOpen(willOpen);
    if (!willOpen) return;
    // 열 때마다 새로 불러옵니다 (방금 "즐겨찾기에 저장"한 지문도 바로 보이도록).
    setLoading(true);
    setError("");
    try {
      const snap = await readWithRecovery(() => getDocs(collection(db, "passages")));
      setPassages(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(sortPassages));
    } catch (err) {
      setError("불러오지 못했습니다: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <button type="button" className="btn btn-outline" onClick={handleToggle}>
        즐겨찾기에서 가져오기
      </button>
      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            style={{ position: "fixed", inset: 0, zIndex: 90 }}
          />
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              zIndex: 91,
              background: "var(--paper-raised)",
              border: "1px solid var(--ink)",
              borderRadius: 4,
              marginTop: 4,
              minWidth: 220,
              maxWidth: 320,
              maxHeight: 280,
              overflowY: "auto",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            }}
          >
            {loading && passages === null && <PassagePickerSkeleton />}
            {error && <p className="error-text" style={{ padding: 10, margin: 0 }}>{error}</p>}
            {passages && passages.length === 0 && (
              <p className="muted" style={{ padding: 10, margin: 0 }}>
                저장된 지문이 없습니다. 지문 즐겨찾기 메뉴에서 먼저 추가해보세요.
              </p>
            )}
            {passages &&
              passages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelect(p.content || "");
                    setOpen(false);
                  }}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 12px",
                    background: "none",
                    border: "none",
                    borderBottom: "1px solid var(--line)",
                    cursor: "pointer",
                    fontSize: 14,
                    color: "inherit",
                  }}
                >
                  {p.title}
                </button>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
