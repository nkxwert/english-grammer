"use client";

import { useContext, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortPassages } from "@/lib/sortByOrder";
import { withTimeout } from "@/lib/withTimeout";
import { PassagePickerSkeleton } from "@/components/Skeleton";
import { EXAM_TERMS, ExamContext, examLabel, examOf } from "@/lib/examTerm";

// onSelect(지문 내용, 즐겨찾기 제목)
export default function PassagePicker({ onSelect }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passages, setPassages] = useState(null); // null = 아직 안 불러옴
  const [error, setError] = useState("");
  const lessonExam = useContext(ExamContext); // 지금 만들고 있는 수업의 시험
  const [examTab, setExamTab] = useState(lessonExam);

  async function handleToggle() {
    const willOpen = !open;
    setOpen(willOpen);
    if (!willOpen) return;
    setExamTab(lessonExam); // 열 때는 그 수업의 시험 탭부터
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

  const shown = passages && passages.filter((p) => examOf(p) === examTab);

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
            <div className="seg seg-sm" role="tablist" aria-label="시험">
              {EXAM_TERMS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={examTab === t.key}
                  className={examTab === t.key ? "active" : ""}
                  onClick={() => setExamTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {loading && passages === null && <PassagePickerSkeleton />}
            {error && <p className="error-text" style={{ padding: 10, margin: 0 }}>{error}</p>}
            {shown && shown.length === 0 && (
              <p className="muted" style={{ padding: 10, margin: 0 }}>
                {examLabel(examTab)}에 저장된 지문이 없습니다. 지문 즐겨찾기 메뉴에서 먼저 추가해보세요.
              </p>
            )}
            {shown &&
              shown.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelect(p.content || "", p.title || "");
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
