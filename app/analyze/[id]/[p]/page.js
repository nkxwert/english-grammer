"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { lessonPassages, passageTitle } from "@/lib/lessonPassages";
import { whiteboardKey } from "@/lib/whiteboardStorage";
import LoadingOverlay from "@/components/LoadingOverlay";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import PassageWhiteboard from "@/components/PassageWhiteboard";

export default function AnalyzePassage() {
  const { id, p } = useParams();
  const index = Number(p);
  const [passage, setPassage] = useState(undefined); // undefined = 로딩 중, null = 없음
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDoc(doc(db, "lessons", id)));
        const lesson = snap.exists() ? { id: snap.id, ...snap.data() } : null;
        const passages = lesson && !lesson.hidden ? lessonPassages(lesson) : [];
        const text = Number.isInteger(index) ? passages[index] : undefined;
        setPassage(text ? { text, title: passageTitle(lesson, index, passages.length) } : null);
      } catch (err) {
        console.error(err);
        setLoadError("지문을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setPassage(null);
      }
    })();
  }, [id, index]);

  if (passage === undefined) {
    return <LoadingOverlay label="지문을 불러오는 중..." />;
  }

  return (
    <div className="page page-wide">
      <div className="topbar" style={{ marginBottom: 12 }}>
        <div className="brand">지문 분석하기</div>
        <div className="actions">
          <Link href="/analyze">← 지문 목록</Link>
        </div>
      </div>

      {passage === null ? (
        <NotFoundDisplay reason={loadError || "이 지문을 찾을 수 없어요. 지문 목록에서 다시 골라 주세요."} />
      ) : (
        <PassageWhiteboard storageKey={whiteboardKey(id, index)} title={passage.title} text={passage.text} />
      )}
    </div>
  );
}
