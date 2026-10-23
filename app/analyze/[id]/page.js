"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { loadPrefs, whiteboardKey } from "@/lib/whiteboardStorage";
import LoadingDots from "@/components/LoadingDots";
import NotFoundDisplay from "@/components/NotFoundDisplay";
import PassageWhiteboard from "@/components/PassageWhiteboard";
import { trackUsage } from "@/lib/usage";

export default function AnalyzePassage() {
  const { id } = useParams();
  const [passage, setPassage] = useState(undefined); // undefined = 로딩 중, null = 없음
  const [loadError, setLoadError] = useState("");
  const [dotsGone, setDotsGone] = useState(false);
  const [infinite, setInfinite] = useState(false); // 로딩 화면 배경도 보드 종류에 맞춤

  useEffect(() => {
    setInfinite(loadPrefs().boardMode === "infinite");
  }, []);

  // 다 불러오면 점이 서서히 사라지고 그 뒤에서 화이트보드가 나타납니다.
  useEffect(() => {
    if (!passage) return;
    const t = setTimeout(() => setDotsGone(true), 400);
    return () => clearTimeout(t);
  }, [passage]);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const snap = await readWithRecovery(() => getDoc(doc(db, "passages", id)));
        const data = snap.exists() ? snap.data() : null;
        const text = String(data?.content || "").trim();
        setPassage(text ? { text, title: data.title || "제목 없는 지문" } : null);
        if (text) {
          trackUsage("visit");
          trackUsage("passage", id);
        }
      } catch (err) {
        console.error(err);
        setLoadError("지문을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setPassage(null);
      }
    })();
  }, [id]);

  if (passage === undefined) {
    return <LoadingDots full whiteboard infinite={infinite} label="지문을 불러오는 중" />;
  }

  if (passage === null) {
    return (
      <div className="page">
        <div className="topbar">
          <div className="brand">지문 분석하기</div>
          <div className="actions">
            <Link href="/?tab=analyze">← 지문 목록</Link>
          </div>
        </div>
        <NotFoundDisplay reason={loadError || "이 지문을 찾을 수 없어요. 지문 목록에서 다시 골라 주세요."} />
      </div>
    );
  }

  return (
    <>
      <PassageWhiteboard storageKey={whiteboardKey(id)} title={passage.title} text={passage.text} backHref="/?tab=analyze" />
      {!dotsGone && <LoadingDots full whiteboard infinite={infinite} leaving />}
    </>
  );
}
