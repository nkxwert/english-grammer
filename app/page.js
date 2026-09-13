"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import LoadingOverlay from "@/components/LoadingOverlay";

export default function Home() {
  const [lessons, setLessons] = useState(undefined); // undefined = 로딩 중

  useEffect(() => {
    (async () => {
      try {
        const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
        const snap = await getDocs(q);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((l) => !l.hidden);
        setLessons(list);
      } catch (err) {
        console.error(err);
        setLessons([]);
      }
    })();
  }, []);

  if (lessons === undefined) {
    return <LoadingOverlay label="수업 목록을 불러오는 중..." />;
  }

  return (
    <div className="page">
      <div className="topbar">
        <div className="brand">영작 연습장</div>
        <div className="actions">
          <Link href="/admin/login">선생님 로그인</Link>
        </div>
      </div>

      <div className="section">
        <h1>고1 영어 문법 영작 연습</h1>
        <p className="muted">
          아래 수업 중 하나를 골라 들어가면, 한국어 문장을 보고 영어로 작문하고
          AI에게 바로 채점받을 수 있습니다.
        </p>
      </div>

      <div className="section">
        {lessons.length === 0 ? (
          <p className="muted">아직 등록된 수업이 없습니다. 선생님께 문의해주세요.</p>
        ) : (
          <div className="card">
            {lessons.map((l) => (
              <Link
                key={l.id}
                href={`/lesson/${l.id}`}
                className="lesson-list-item"
                style={{ textDecoration: "none", color: "inherit" }}
              >
                <div>
                  <div style={{ fontWeight: 500 }}>{l.title}</div>
                  <div className="muted">문제 {l.grammarPoints?.length ?? 0}개</div>
                </div>
                <span className="btn btn-outline">시작하기</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
