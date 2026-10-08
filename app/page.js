"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import LoadingOverlay from "@/components/LoadingOverlay";
import { withTimeout } from "@/lib/withTimeout";

function questionCount(l) {
  if (l.category === "essay") {
    return (
      (l.summaryQuestions?.length ?? 0) +
      (l.findWordQuestions?.length ?? 0) +
      (l.conditionQuestions?.length ?? 0)
    );
  }
  return (
    (l.grammarPoints?.length ?? 0) +
    (l.blankQuestions?.length ?? 0) +
    (l.orderQuestions?.length ?? 0) +
    (l.grammarErrorQuestions?.length ?? 0)
  );
}

function LessonList({ lessons }) {
  if (lessons.length === 0) {
    return <p className="muted">아직 등록된 수업이 없습니다.</p>;
  }
  return (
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
            <div className="muted">문제 {questionCount(l)}개</div>
          </div>
          <span className="btn btn-outline">시작하기</span>
        </Link>
      ))}
    </div>
  );
}

// 관리자가 지정한 순서(order)를 우선 따르고, 없으면 최신순(생성일)으로 정렬합니다.
// (admin/page.js의 sortLessons와 동일한 규칙 — 여기는 숨긴 수업이 이미 제외된 뒤라
// hidden 비교가 없을 뿐입니다.)
function sortLessons(a, b) {
  const ao = a.order ?? Number.MAX_SAFE_INTEGER;
  const bo = b.order ?? Number.MAX_SAFE_INTEGER;
  if (ao !== bo) return ao - bo;

  const at = a.createdAt?.toMillis?.() ?? 0;
  const bt = b.createdAt?.toMillis?.() ?? 0;
  return bt - at;
}

export default function Home() {
  const [lessons, setLessons] = useState(undefined); // undefined = 로딩 중
  const [activeTab, setActiveTab] = useState("general");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const q = query(collection(db, "lessons"), orderBy("createdAt", "desc"));
        const snap = await withTimeout(getDocs(q));
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((l) => !l.hidden);
        list.sort(sortLessons);
        setLessons(list);
      } catch (err) {
        console.error(err);
        setLoadError("수업 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setLessons([]);
      }
    })();
  }, []);

  if (lessons === undefined) {
    return <LoadingOverlay label="수업 목록을 불러오는 중..." />;
  }

  const generalLessons = lessons.filter((l) => (l.category || "general") === "general");
  const essayLessons = lessons.filter((l) => l.category === "essay");
  const visibleLessons = activeTab === "essay" ? essayLessons : generalLessons;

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
          아래 수업 중 하나를 골라 들어가면 바로 시작할 수 있습니다.
        </p>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        <button
          type="button"
          className={activeTab === "general" ? "btn btn-accent" : "btn btn-outline"}
          onClick={() => setActiveTab("general")}
        >
          일반
        </button>
        <button
          type="button"
          className={activeTab === "essay" ? "btn btn-accent" : "btn btn-outline"}
          onClick={() => setActiveTab("essay")}
        >
          학교 논술형 ver
        </button>
      </div>

      <div className="section">
        {loadError ? <p className="error-text">{loadError}</p> : <LessonList lessons={visibleLessons} />}
      </div>
    </div>
  );
}
