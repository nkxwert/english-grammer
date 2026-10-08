"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortLessons } from "@/lib/sortByOrder";
import { lessonPassages, passageTitle } from "@/lib/lessonPassages";
import { hasBoard, whiteboardKey } from "@/lib/whiteboardStorage";
import LoadingOverlay from "@/components/LoadingOverlay";

// 학생이 화이트보드로 분석할 지문을 고르는 화면
export default function AnalyzeList() {
  const [items, setItems] = useState(undefined); // undefined = 로딩 중
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDocs(collection(db, "lessons")));
        const lessons = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((l) => !l.hidden);
        lessons.sort(sortLessons);
        const list = [];
        for (const l of lessons) {
          const passages = lessonPassages(l);
          passages.forEach((text, i) => {
            list.push({
              key: `${l.id}:${i}`,
              href: `/analyze/${l.id}/${i}`,
              title: passageTitle(l, i, passages.length),
              preview: text.slice(0, 160),
              hasNotes: hasBoard(whiteboardKey(l.id, i)),
            });
          });
        }
        setItems(list);
      } catch (err) {
        console.error(err);
        setLoadError("지문 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setItems([]);
      }
    })();
  }, []);

  if (items === undefined) {
    return <LoadingOverlay label="지문 목록을 불러오는 중..." />;
  }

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

      <div className="section">
        {loadError ? (
          <p className="error-text">{loadError}</p>
        ) : items.length === 0 ? (
          <p className="muted">아직 분석할 수 있는 지문이 없습니다.</p>
        ) : (
          <div className="card">
            {items.map((it) => (
              <Link key={it.key} href={it.href} className="passage-pick-item">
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
