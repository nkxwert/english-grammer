"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loadSiteSettings } from "@/lib/siteSettings";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { sortLessons } from "@/lib/sortByOrder";
import { examLabel, examOf } from "@/lib/examTerm";
import { useExam, useExamColor } from "@/lib/useExam";
import { GAME_TYPES, levelLabel } from "@/lib/gameScoring";
import { trackUsage } from "@/lib/usage";
import ExamSwitch from "@/components/ExamSwitch";
import LoadingDots from "@/components/LoadingDots";
import { lightList } from "@/lib/lightRead";

export default function GamesHome() {
  const [games, setGames] = useState(undefined);
  const [error, setError] = useState("");
  const [gamesMode, setGamesMode] = useState(null);
  const router = useRouter();

  useEffect(() => {
    trackUsage("visit");
    loadSiteSettings().then((d) => setGamesMode(d.gamesMode));
    (async () => {
      try {
        // 제목·종류·문제 수만 받음 (문제 내용은 게임에 들어갈 때 받음)
        const list = await lightList(
          "games",
          ["title", "type", "exam", "level", "order", "hidden", "createdAt", "itemCount"],
          async () => (await readWithRecovery(() => getDocs(collection(db, "games")))).docs.map((d) => ({ id: d.id, ...d.data() }))
        );
        setGames(
          list
            .map((g) => ({ ...g, itemCount: typeof g.itemCount === "number" ? g.itemCount : Array.isArray(g.items) ? g.items.length : null }))
            .filter((g) => !g.hidden && g.itemCount !== 0)
            .sort(sortLessons)
        );
      } catch (err) {
        console.error(err);
        setError("게임 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.");
        setGames([]);
      }
    })();
  }, []);

  const [exam, setExam] = useExam(games || null);
  useExamColor(games ? exam : null);

  // "문법 배틀만" 설정: 지금 시험의 문법 배틀이 하나면 바로 들어가고, 2개 이상이면 목록
  const examBattles = games ? games.filter((g) => g.type === "battle" && examOf(g) === exam) : [];
  const [listOnly, setListOnly] = useState(false); // 게임 화면에서 "게임 목록"으로 돌아온 경우엔 바로 들어가지 않음
  useEffect(() => {
    setListOnly(new URLSearchParams(window.location.search).has("list"));
  }, []);
  const battleTarget = gamesMode === "battle" && examBattles.length === 1 && !listOnly ? examBattles[0] : null;
  useEffect(() => {
    if (battleTarget) router.replace(`/games/${battleTarget.id}`);
  }, [battleTarget?.id]);

  if (games === undefined || gamesMode === null || battleTarget) return <LoadingDots full label="게임을 불러오는 중" />;

  if (gamesMode === "battle" && examBattles.length === 0) {
    const battleCounts = {
      final: games.filter((g) => g.type === "battle" && examOf(g) === "final").length,
      midterm: games.filter((g) => g.type === "battle" && examOf(g) === "midterm").length,
    };
    return (
      <div className="page fade-in">
        <div className="topbar topbar-exam">
          <div className="brand">영작 연습장</div>
          <ExamSwitch exam={exam} onChange={setExam} counts={battleCounts} />
          <div className="actions">
            <Link href="/">← 홈</Link>
          </div>
        </div>
        {error ? <p className="error-text">{error}</p> : <p className="home-empty">{examLabel(exam)} 문법 배틀이 아직 없어요. 위에서 다른 시험을 골라 보세요.</p>}
      </div>
    );
  }

  const visible = gamesMode === "all" ? games : games.filter((g) => g.type === "battle");
  const shown = visible.filter((g) => examOf(g) === exam);
  const counts = {
    final: visible.filter((g) => examOf(g) === "final").length,
    midterm: visible.filter((g) => examOf(g) === "midterm").length,
  };

  return (
    <div className="page fade-in">
      <div className="topbar topbar-exam">
        <div className="brand">영작 연습장</div>
        <ExamSwitch exam={exam} onChange={setExam} counts={counts} />
        <div className="actions">
          <Link href="/">← 홈</Link>
        </div>
      </div>

      <header className="hero">
        <div className="hero-eyebrow">
          게임 <span className="game-beta">alpha</span>
        </div>
        <h1 className="hero-title">
          <span className="hero-exam">{examLabel(exam)}</span> 게임
        </h1>
        <p className="muted">혼자 풀고 점수를 올려 랭킹에 도전해 보세요. 빠르고 정확할수록 점수가 커요.</p>
      </header>

      {error && <p className="error-text">{error}</p>}
      {GAME_TYPES.filter((t) => gamesMode === "all" || t.key === "battle").map((t) => {
        const list = shown.filter((g) => (g.type === "grammar" || g.type === "battle" ? g.type : "speed") === t.key);
        return (
          <section className="section" key={t.key}>
            <h2 className="game-type-title">
              {{ speed: "⚡", grammar: "🃏", battle: "⚔️" }[t.key]} {t.label} <span className="muted game-type-desc">{t.desc}</span>
            </h2>
            {list.length === 0 ? (
              <p className="home-empty">{examLabel(exam)} {t.label} 게임이 아직 없어요.</p>
            ) : (
              <div className="home-list">
                {list.map((g) => (
                  <Link key={g.id} href={`/games/${g.id}`} className="home-item">
                    <div className="home-item-main">
                      <div className="home-item-title">{g.title}</div>
                      <div className="home-item-sub">
                        {g.type === "battle" ? "레벨 하·중·상 골라서" : `난이도 ${levelLabel(g.level)}`}
                        {g.itemCount != null && ` · 문제 ${g.itemCount}개`}
                      </div>
                    </div>
                    <span className="home-item-go">도전하기</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
