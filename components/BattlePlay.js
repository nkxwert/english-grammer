"use client";

import { useEffect, useRef, useState } from "react";
import { CORRECT_SIMILARITY, bestMatch, blankCorrect, displayName, levelMultiplier, roundPoints, runningRank, shuffle, splitMarked } from "@/lib/gameScoring";
import { DiffView, SpeedRound, TimeBar, useCountdown } from "@/components/GamePlay";
import { useCountUp } from "@/components/LiveLeaderboard";

const CIRCLED = ["①", "②", "③", "④", "⑤"];
const CARD_MARKS = ["▲", "◆", "●", "■"];

function Highlighted({ sentence, highlight }) {
  const i = highlight ? sentence.indexOf(highlight) : -1;
  if (i < 0) return <>{sentence}</>;
  return (
    <>
      {sentence.slice(0, i)}
      <mark>{highlight}</mark>
      {sentence.slice(i + highlight.length)}
    </>
  );
}

// 문제 화면 (내 차례·봇 차례 공용). picked가 undefined면 아직 안 고름
// onPick이 없으면 누를 수 없음 (봇 차례 구경)
// hideAnswer: 같이 하기에서 모두 낼 때까지 정답을 숨김 (내가 고른 것만 표시)
function QuizBoard({ item, picked, onPick, cards, hideAnswer = false }) {
  const done = picked !== undefined;
  const [text, setText] = useState("");
  const inputRef = useRef(null);
  useEffect(() => {
    if (item.kind === "blank" && onPick) inputRef.current?.focus();
  }, [item.id]);

  if (item.kind === "error") {
    return (
      <>
        <p className="muted game-card-q">밑줄 친 부분 중 어법상 틀린 것은?</p>
        <div className="game-prompt">
          <p className="game-sentence battle-marked">
            {splitMarked(item.sentence).map((p, i) => {
              if (p.mark < 0) return <span key={i}>{p.text}</span>;
              const state = !done
                ? ""
                : hideAnswer
                ? p.mark === picked
                  ? " chosen"
                  : ""
                : p.mark === item.wrongIndex
                ? " right"
                : p.mark === picked
                ? " picked-wrong"
                : "";
              return (
                <button
                  key={i}
                  type="button"
                  className={`battle-mark big${state}`}
                  disabled={done || !onPick}
                  onClick={() => onPick(p.mark)}
                >
                  <small>{CIRCLED[p.mark] || p.mark + 1}</small>
                  {p.text}
                </button>
              );
            })}
          </p>
        </div>
      </>
    );
  }

  if (item.kind === "blank") {
    const [before, after] = item.sentence.split(/_{2,}/);
    return (
      <>
        <p className="muted game-card-q">빈칸에 알맞은 말을 쓰세요{item.hint ? ` (${item.hint})` : ""}</p>
        <div className="game-prompt">
          <p className="game-sentence">
            {before}
            <span className={`battle-blank${done && !hideAnswer ? (picked !== null && blankCorrect(picked, item.answers) ? " right" : " wrong") : ""}`}>
              {done ? picked || "?" : onPick ? text || " " : " "}
            </span>
            {after}
          </p>
        </div>
        {onPick && !done && (
          <form
            className="game-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) onPick(text.trim());
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="빈칸에 들어갈 말"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={60}
              aria-label="빈칸 답"
            />
            <button type="submit" className="btn btn-accent" disabled={!text.trim()}>
              제출
            </button>
          </form>
        )}
      </>
    );
  }

  return (
    <>
      <div className="game-prompt">
        <p className="game-sentence">
          <Highlighted sentence={item.sentence} highlight={item.highlight} />
        </p>
      </div>
      <p className="muted game-card-q">이 문장에 쓰인 문법은?</p>
      <div className="game-cards">
        {cards.map((c, i) => {
          const state = !done
            ? ""
            : hideAnswer
            ? c === picked
              ? " chosen"
              : " dim"
            : c === item.answer
            ? " right"
            : c === picked
            ? " picked-wrong"
            : " dim";
          return (
            <button key={c + i} type="button" className={`game-card c${i}${state}`} disabled={done || !onPick} onClick={() => onPick(c)}>
              <span className="game-card-mark" aria-hidden="true">
                {CARD_MARKS[i]}
              </span>
              {c}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function isCorrect(item, picked) {
  if (picked === null || picked === undefined) return false;
  if (item.kind === "error") return picked === item.wrongIndex;
  if (item.kind === "blank") return blankCorrect(picked, item.answers);
  return picked === item.answer;
}

function correctText(item) {
  if (item.kind === "error") {
    const mark = splitMarked(item.sentence).find((p) => p.mark === item.wrongIndex);
    return `${CIRCLED[item.wrongIndex] || item.wrongIndex + 1} ${mark?.text || ""} → ${item.fix}`;
  }
  if (item.kind === "blank") return item.answers.join(" / ");
  return item.answer;
}

// 스피드 영작 채점: 정답·다른 정답 중 가장 비슷한 것과 단어 단위 비교
export function gradeSpeed(item, typed) {
  const m = bestMatch(typed || "", [item.answer, ...item.alternatives]);
  const correct = m.similarity >= CORRECT_SIMILARITY && m.diff.every((d) => d.kind === "ok" || d.kind === "typo");
  return { correct, similarity: m.similarity, diff: m.diff, matched: m.answer };
}

export function Feedback({ item, result, onNext, nextLabel, nextDisabled = false, children }) {
  const btnRef = useRef(null);
  useEffect(() => {
    btnRef.current?.focus();
  }, []);
  const isSpeed = item.kind === "speed";
  const close = isSpeed && !result.correct && result.similarity >= 0.4;
  return (
    <div className={`game-feedback ${result.correct ? "good" : close ? "mid" : "bad"} pop-in`}>
      <div className="game-feedback-top">
        <span className="game-feedback-badge">
          {result.correct ? "정답!" : close ? "아깝다!" : result.picked === null ? "시간 초과" : "오답"}
        </span>
        <span className="game-feedback-pts">+{result.points.toLocaleString()}</span>
      </div>
      {isSpeed && (
        <>
          <p className="muted" style={{ margin: "6px 0 2px" }}>
            {item.korean} · 비슷한 정도 {Math.round(result.similarity * 100)}%
          </p>
          {String(result.picked || "").trim() ? <DiffView diff={result.diff} /> : <p className="game-diff muted">(답을 쓰지 않았어요)</p>}
        </>
      )}
      <p className="game-answer">
        <span className="muted">정답</span> {isSpeed ? result.matched : correctText(item)}
      </p>
      {isSpeed && item.alternatives.length > 0 && result.matched === item.answer && (
        <p className="muted" style={{ marginTop: 2 }}>다른 정답: {item.alternatives.join(" / ")}</p>
      )}
      {!isSpeed && item.korean && <p className="muted" style={{ marginTop: 4 }}>{item.korean}</p>}
      {item.explanation && <p style={{ marginTop: 4 }}>{item.explanation}</p>}
      {children}
      <button ref={btnRef} type="button" className="btn btn-accent game-next" onClick={onNext} disabled={nextDisabled}>
        {nextLabel}
      </button>
    </div>
  );
}

// 한 문제
export function QuizTurn({ item, limit, onAnswer, picked, hideAnswer = false }) {
  const [cards] = useState(() => (item.kind === "card" ? shuffle([item.answer, ...item.wrongs.filter((w) => w.trim())]) : []));
  const done = picked !== undefined;
  const left = useCountdown(!done, limit, item.id);
  const leftRef = useRef(left);
  leftRef.current = left;
  useEffect(() => {
    if (!done && left <= 0) onAnswer(null, 0);
  }, [left, done]);
  return (
    <div className="game-round">
      <TimeBar left={done ? 0 : left} total={limit} />
      <QuizBoard item={item} picked={picked} cards={cards} hideAnswer={hideAnswer} onPick={(v) => onAnswer(v, leftRef.current)} />
      {!done && <p className="muted game-time-left">{Math.ceil(left)}초 남음</p>}
    </div>
  );
}

const MINI_ROW = 42;
const MINI_MAX_FRIENDS = 6;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

// 문제마다 나오는 리더보드: 지금까지 모은 점수가 친구들 최고 기록 사이에서 몇 위인지.
// 내 줄이 이전 자리에서 출발해 친구들을 한 명씩 제치며 올라가고(제친 친구는 한 칸씩 내려감),
// 점수·순위 숫자도 같이 올라감
function MiniBoard({ others, nickname, fromScore, toScore }) {
  const total = others.length + 1;
  const fromIdx = runningRank(others, fromScore);
  const toIdx = runningRank(others, toScore);
  const climbed = fromIdx - toIdx;
  const [phase, setPhase] = useState("start"); // start → moving → done
  const dur = reducedMotion() ? 0 : Math.min(2.4, 0.6 + 0.35 * climbed); // 올라가는 시간(초)

  useEffect(() => {
    const t1 = setTimeout(() => setPhase("moving"), reducedMotion() ? 0 : 450);
    const t2 = setTimeout(() => setPhase("done"), reducedMotion() ? 0 : 450 + dur * 1000 + 100);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const moving = phase !== "start";
  const score = useCountUp(toScore, { from: fromScore, duration: Math.max(400, dur * 1000), start: moving });
  const rankNow = useCountUp(toIdx + 1, { from: fromIdx + 1, duration: Math.max(400, dur * 1000), start: moving });

  // 보여 줄 친구: 새 자리 바로 위 1명부터, 제친 친구들, 이전 자리 바로 아래 1명까지 (너무 많으면 앞쪽만)
  const lo = Math.max(0, toIdx - 1);
  const hi = Math.min(others.length, fromIdx + 1, lo + MINI_MAX_FRIENDS);
  const shown = others.slice(lo, hi);
  // 이전 자리가 보이는 범위보다 아래면 맨 아래 밖에서 올라옴
  const myStart = Math.min(fromIdx - lo, shown.length);
  const myEnd = toIdx - lo;
  const rows = shown.length + 1;

  return (
    <div className={`mini-board${phase === "done" && climbed > 0 ? " climbed" : ""}`}>
      <div className="mini-board-head">
        <span>🏆 지금 내 순위</span>
        <strong className={climbed > 0 ? "up" : ""}>
          {climbed > 0 && phase === "done" ? (
            <span className="mini-up pop-in">▲{climbed}</span>
          ) : null}
          {rankNow}위<span className="muted"> / {total}명</span>
        </strong>
      </div>
      {others.length === 0 ? (
        <p className="muted" style={{ margin: "6px 0 0" }}>아직 다른 친구 기록이 없어요. 지금 1등이에요!</p>
      ) : (
        <div className="mini-board-rows" style={{ height: rows * MINI_ROW }}>
          {shown.map((r, i) => {
            const g = lo + i; // 친구의 전체 순위 자리
            const passed = g >= toIdx && g < fromIdx; // 이번에 내가 제친 친구
            const below = moving ? g >= toIdx : i >= myStart;
            const slot = i + (below ? 1 : 0);
            // 내 줄이 그 친구 자리에 닿기 조금 전에 비켜남 (화면 위치 기준, 아래 친구부터)
            const span = myStart - myEnd;
            const delay = passed && span > 0 ? Math.max(0, ((myStart - i - 0.8) / span) * dur) : 0;
            return (
              <div
                key={r.id}
                className={`mini-row${passed && moving ? " passed" : ""}`}
                style={{ transform: `translateY(${slot * MINI_ROW}px)`, transitionDelay: `${delay}s` }}
              >
                {/* 순위 숫자는 다 올라간 뒤에 바뀜 (제치기 전에 미리 바뀌지 않도록) */}
                <span className="mini-rank">{g + ((phase === "done" ? g >= toIdx : i >= myStart) ? 2 : 1)}</span>
                <span className="mini-name">{displayName(r)}</span>
                <span className="mini-score">{r.score.toLocaleString()}</span>
              </div>
            );
          })}
          <div
            className={`mini-row me${phase === "moving" && climbed > 0 ? " rising" : ""}`}
            style={{
              transform: `translateY(${(moving ? myEnd : myStart) * MINI_ROW}px)`,
              transitionDuration: `${dur}s`,
            }}
          >
            <span className="mini-rank">{rankNow}</span>
            <span className="mini-name">{nickname} (나)</span>
            <span className="mini-score">{score.toLocaleString()}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Scoreboard({ nickname, score, index, total, streak, rank, players }) {
  return (
    <div className="battle-board solo">
      <div className="battle-player active">
        <span className="battle-player-name">
          {nickname}
          {streak >= 2 && <span className="game-streak"> 🔥{streak}</span>}
        </span>
        <span className="battle-player-score">{score.toLocaleString()}</span>
      </div>
      <div className="battle-round">
        <span>
          {index + 1}/{total}
        </span>
        <small>문제</small>
      </div>
      <div className="battle-player rank">
        <span className="battle-player-name">지금 순위</span>
        <span className="battle-player-score">
          {rank + 1}
          <small>/{players}위</small>
        </span>
      </div>
    </div>
  );
}

// 문법 배틀 한 판: 무작위로 뽑힌 문제를 차례로 풀고, 문제마다 리더보드에서 올라간 만큼 보여 줌
// others: 다른 친구들의 최고 기록 (점수 높은 순, 내 기록 제외)
// onFinish({ score, correct, total })
export default function BattlePlay({ game, level, nickname, items, others, onFinish }) {
  const mult = levelMultiplier(level);
  const [index, setIndex] = useState(0);
  const [current, setCurrent] = useState(null);
  const [my, setMy] = useState({ score: 0, correct: 0, streak: 0 });
  const [prevScore, setPrevScore] = useState(0);
  const item = items[index];
  const last = index === items.length - 1;

  const isSpeed = item.kind === "speed";
  const limit = isSpeed ? game.speedSeconds : game.answerSeconds;

  function answer(picked, remaining) {
    const graded = isSpeed ? gradeSpeed(item, picked) : { correct: isCorrect(item, picked) };
    const correct = graded.correct;
    const accuracy = isSpeed ? graded.similarity : correct ? 1 : 0;
    const streak = correct ? my.streak + 1 : 0;
    const points = Math.round(roundPoints({ accuracy, remaining, limit, streak }) * mult);
    setPrevScore(my.score);
    setMy({ score: my.score + points, correct: my.correct + (correct ? 1 : 0), streak });
    setCurrent({ picked, points, ...graded });
  }

  function goNext() {
    if (last) {
      onFinish({ score: my.score, correct: my.correct, total: items.length });
      return;
    }
    setCurrent(null);
    setIndex((i) => i + 1);
  }

  return (
    <div className="game-play">
      <Scoreboard
        nickname={nickname}
        score={my.score}
        index={index}
        total={items.length}
        streak={my.streak}
        rank={runningRank(others, my.score)}
        players={others.length + 1}
      />
      {isSpeed ? (
        <SpeedRound key={`q-${index}`} item={item} showSeconds={Math.min(game.showSeconds, limit)} answerSeconds={limit} onAnswer={answer} />
      ) : (
        <QuizTurn key={`q-${index}`} item={item} limit={limit} onAnswer={answer} picked={current ? current.picked : undefined} />
      )}
      {current && (
        <Feedback key={`f-${index}`} item={item} result={current} onNext={goNext} nextLabel={last ? "결과 보기" : "다음 문제 →"}>
          <MiniBoard others={others} nickname={nickname} fromScore={prevScore} toScore={my.score} />
        </Feedback>
      )}
    </div>
  );
}
