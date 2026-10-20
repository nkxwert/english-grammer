"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortPassages } from "@/lib/sortByOrder";
import { hasBoard, whiteboardKey } from "@/lib/whiteboardStorage";
import { PassagePickSkeleton } from "@/components/Skeleton";
import { EXAM_TERMS, defaultExamTab, examOf } from "@/lib/examTerm";

// 학생이 화이트보드로 분석할 지문을 고르는 화면 (관리자 "지문 즐겨찾기"의 모든 지문)
export default function AnalyzeList() {
  const [items, setItems] = useState(undefined); // undefined = 로딩 중
  const [loadError, setLoadError] = useState("");
  const [examTab, setExamTab] = useState(null); // null = 불러온 지문을 보고 정함

  useEffect(() => {
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDocs(collection(db, "passages")));
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((p) => String(p.content || "").trim())
          .sort(sortPassages)
          .map((p) => ({
            id: p.id,
            title: p.title || "제목 없는 지문",
            exam: examOf(p),
            preview: String(p.content).trim().slice(0, 160),
            hasNotes: hasBoard(whiteboardKey(p.id)),
          }));
        setItems(list);
      } catch (err) {
        console.error(err);
        setLoadError("지문 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setItems([]);
      }
    })();
  }, []);

  const currentExam = examTab || defaultExamTab(items || []);
  const shown = (items || []).filter((it) => it.exam === currentExam);

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand">영작 연습장</div>
        <div className="actions">
          <Link href="/">← 수업 목록</Link>
        </div>
      </div>

      <div className="section">
        <h1>지문 분석하기</h1>
        <p className="muted">
          분석할 지문을 고르면 화이트보드에 지문이 뜹니다. 펜과 형광펜으로 자유롭게 표시해 보세요.
          필기는 이 기기에만 저장돼요.
        </p>
      </div>

      <div className="seg" role="tablist" aria-label="시험">
        {EXAM_TERMS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={currentExam === t.key}
            className={currentExam === t.key ? "active" : ""}
            onClick={() => setExamTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="section">
        {items === undefined ? (
          <PassagePickSkeleton />
        ) : loadError ? (
          <p className="error-text fade-in">{loadError}</p>
        ) : shown.length === 0 ? (
          <p className="muted fade-in">아직 분석할 수 있는 지문이 없습니다.</p>
        ) : (
          <div className="card fade-in">
            {shown.map((it) => (
              <Link key={it.id} href={`/analyze/${it.id}`} className="passage-pick-item">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>
                    {it.title}
                    {it.hasNotes && <span className="wb-badge">필기 있음</span>}
                  </div>
                  <div className="passage-preview">{it.preview}</div>
                </div>
                <span className="btn btn-outline" style={{ flexShrink: 0 }}>분석하기</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
