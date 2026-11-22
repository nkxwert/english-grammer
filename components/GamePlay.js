"use client";

import { useEffect, useRef, useState } from "react";
import { CORRECT_SIMILARITY, bestMatch, roundPoints, shuffle } from "@/lib/gameScoring";

// 남은 시간 (초, 소수) — 100ms마다 다시 그림
export function useCountdown(running, seconds, startKey) {
  const [left, setLeft] = useState(seconds);
  const startRef = useRef(0);
  useEffect(() => {
    if (!running) return;
    startRef.current = performance.now();
    setLeft(seconds);
    const t = setInterval(() => {
      const l = Math.max(0, seconds - (performance.now() - startRef.current) / 1000);
      setLeft(l);
      if (l <= 0) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, [running, seconds, startKey]);
  return left;
}

export function TimeBar({ left, total, warn = 5 }) {
  const pct = total > 0 ? (left / total) * 100 : 0;
  return (
    <div className={`game-timebar${left <= warn ? " warn" : ""}`} aria-hidden="true">
      <div className="game-timebar-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

function ScoreHead({ index, total, score, streak }) {
  return (
    <div className="game-head">
      <span className="game-progress">
        {index + 1} / {total}
      </span>
      {streak >= 2 && <span className="game-streak">🔥 {streak}연속</span>}
      <span className="game-score">{score.toLocaleString()}점</span>
    </div>
  );
}

// 시작 전 3, 2, 1
export function Countdown({ onDone }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    // 3·2·1·시작! 1초씩 ("시작!"도 1초 보여 준 뒤 시작)
    const t = setTimeout(() => (n === 0 ? onDone() : setN((x) => x - 1)), 1000);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <div className="game-countdown" aria-live="polite">
      <span key={n} className={`game-countdown-num${n === 0 ? " next" : ""}`}>
        {n || "시작!"}
      </span>
    </div>
  );
}

export function DiffView({ diff }) {
  return (
    <p className="game-diff">
      {diff.map((d, i) =>
        d.kind === "ok" ? (
          <span key={i} className="gd-ok">{d.word} </span>
        ) : d.kind === "typo" ? (
          <span key={i} className="gd-typo" title={`철자: ${d.expected}`}>
            {d.word}
            <small>→{d.expected}</small>{" "}
          </span>
        ) : d.kind === "wrong" ? (
          <span key={i} className="gd-wrong">
            <s>{d.word}</s>
            <small>→{d.expected}</small>{" "}
          </span>
        ) : d.kind === "missing" ? (
          <span key={i} className="gd-missing">
            +{d.expected}{" "}
          </span>
        ) : (
          <span key={i} className="gd-extra">
            <s>{d.word}</s>{" "}
          </span>
        )
      )}
    </p>
  );
}

// ---- 스피드 영작 한 문제 ----
export function SpeedRound({ item, showSeconds, answerSeconds, onAnswer }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const left = useCountdown(!done, answerSeconds, item.id);
  const elapsed = answerSeconds - left;
  const showing = elapsed < showSeconds;
  const inputRef = useRef(null);
  const textRef = useRef("");
  textRef.current = text;

  useEffect(() => {
    inputRef.current?.focus();
  }, [item.id]);

  function submit() {
    if (done) return;
    setDone(true);
    onAnswer(textRef.current, left);
  }

  useEffect(() => {
    if (!done && left <= 0) submit();
  }, [left, done]);

  return (
    <div className="game-round">
      <TimeBar left={left} total={answerSeconds} />
      <div className={`game-prompt${showing ? "" : " hidden"}`}>
        {showing ? (
          <>
            <p className="game-korean">{item.korean}</p>
            <div className="game-showbar" aria-hidden="true">
              <div className="game-showbar-fill" style={{ animationDuration: `${showSeconds}s` }} />
            </div>
          </>
        ) : (
          <p className="game-korean-gone">기억나는 대로 영어로 써 보세요!</p>
        )}
      </div>
      <form
        className="game-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="영어 문장을 입력하세요"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={300}
          disabled={done}
          aria-label="영어 문장"
        />
        <button type="submit" className="btn btn-accent" disabled={done}>
          제출
        </button>
      </form>
      <p className="muted game-time-left">{Math.ceil(left)}초 남음 · 빠를수록 점수가 커요</p>
    </div>
  );
}

function SpeedFeedback({ item, result, onNext, last }) {
  const btnRef = useRef(null);
  useEffect(() => {
    btnRef.current?.focus();
  }, []);
  const pct = Math.round(result.similarity * 100);
  return (
    <div className={`game-feedback ${result.correct ? "good" : result.similarity >= 0.4 ? "mid" : "bad"} pop-in`}>
      <div className="game-feedback-top">
        <span className="game-feedback-badge">{result.correct ? "정답!" : result.similarity >= 0.4 ? "아깝다!" : "다시 도전!"}</span>
        <span className="game-feedback-pts">+{result.points.toLocaleString()}</span>
      </div>
      <p className="muted" style={{ margin: "6px 0 2px" }}>
        {item.korean} · 비슷한 정도 {pct}%
      </p>
      {result.typed.trim() ? <DiffView diff={result.diff} /> : <p className="game-diff muted">(답을 쓰지 않았어요)</p>}
      <p className="game-answer">
        <span className="muted">정답</span> {result.answer}
      </p>
      {item.alternatives.length > 0 && result.answer === item.answer && (
        <p className="muted" style={{ marginTop: 2 }}>다른 정답: {item.alternatives.join(" / ")}</p>
      )}
      <button ref={btnRef} type="button" className="btn btn-accent game-next" onClick={onNext}>
        {last ? "결과 보기" : "다음 문제"}
      </button>
    </div>
  );
}

// ---- 문법 카드 한 문제 ----
const CARD_MARKS = ["▲", "◆", "●", "■"];

function Sentence({ sentence, highlight }) {
  const i = highlight ? sentence.indexOf(highlight) : -1;
  if (i < 0) return <p className="game-sentence">{sentence}</p>;
  return (
    <p className="game-sentence">
      {sentence.slice(0, i)}
      <mark>{highlight}</mark>
      {sentence.slice(i + highlight.length)}
    </p>
  );
}

function GrammarRound({ item, answerSeconds, onAnswer, picked }) {
  const [cards] = useState(() => shuffle([item.answer, ...item.wrongs.filter((w) => w.trim())]));
  const done = picked !== undefined;
  const left = useCountdown(!done, answerSeconds, item.id);
  useEffect(() => {
    if (!done && left <= 0) onAnswer(null, 0);
  }, [left, done]);

  return (
    <div className="game-round">
      <TimeBar left={done ? 0 : left} total={answerSeconds} />
      <div className="game-prompt">
        <Sentence sentence={item.sentence} highlight={item.highlight} />
        {done && item.korean && <p className="muted" style={{ marginTop: 6 }}>{item.korean}</p>}
      </div>
      <p className="muted game-card-q">이 문장에 쓰인 문법은?</p>
      <div className="game-cards">
        {cards.map((c, i) => {
          const state = !done ? "" : c === item.answer ? " right" : c === picked ? " picked-wrong" : " dim";
          return (
            <button
              key={c + i}
              type="button"
              className={`game-card c${i}${state}`}
              disabled={done}
              onClick={() => onAnswer(c, left)}
            >
              <span className="game-card-mark" aria-hidden="true">{CARD_MARKS[i]}</span>
              {c}
            </button>
          );
        })}
      </div>
      {!done && <p className="muted game-time-left">{Math.ceil(left)}초 남음</p>}
    </div>
  );
}

function GrammarFeedback({ item, result, onNext, last }) {
  const btnRef = useRef(null);
  useEffect(() => {
    btnRef.current?.focus();
  }, []);
  return (
    <div className={`game-feedback ${result.correct ? "good" : "bad"} pop-in`}>
      <div className="game-feedback-top">
        <span className="game-feedback-badge">{result.correct ? "정답!" : result.picked === null ? "시간 초과" : "오답"}</span>
        <span className="game-feedback-pts">+{result.points.toLocaleString()}</span>
      </div>
      <p className="game-answer">
        <span className="muted">정답</span> {item.answer}
      </p>
      {item.explanation && <p style={{ marginTop: 4 }}>{item.explanation}</p>}
      <button ref={btnRef} type="button" className="btn btn-accent game-next" onClick={onNext}>
        {last ? "결과 보기" : "다음 문제"}
      </button>
    </div>
  );
}

// 게임 한 판. onFinish({ score, correct, total, results })
export default function GamePlay({ game, items, onFinish }) {
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [results, setResults] = useState([]);
  const [current, setCurrent] = useState(null); // 이번 문제 결과 (피드백 보여 주는 중)
  const item = items[index];
  const last = index === items.length - 1;

  function record(r) {
    const nextStreak = r.correct ? streak + 1 : 0;
    const points = roundPoints({ accuracy: r.accuracy, remaining: r.remaining, limit: game.answerSeconds, streak: nextStreak });
    const full = { ...r, points };
    setStreak(nextStreak);
    setScore((s) => s + points);
    setResults((prev) => [...prev, full]);
    setCurrent(full);
  }

  function onSpeedAnswer(typed, remaining) {
    const m = bestMatch(typed, [item.answer, ...item.alternatives]);
    // 정답: 빠지거나 틀린 단어가 없을 때 (철자 한두 글자 실수는 괜찮음)
    const correct = m.similarity >= CORRECT_SIMILARITY && m.diff.every((d) => d.kind === "ok" || d.kind === "typo");
    record({ id: item.id, typed, similarity: m.similarity, diff: m.diff, answer: m.answer, correct, accuracy: m.similarity, remaining });
  }

  function onGrammarAnswer(picked, remaining) {
    const correct = picked === item.answer;
    record({ id: item.id, picked, correct, accuracy: correct ? 1 : 0, remaining });
  }

  function next() {
    if (last) {
      onFinish({ score, correct: results.filter((r) => r.correct).length, total: items.length, results });
      return;
    }
    setCurrent(null);
    setIndex((i) => i + 1);
  }

  return (
    <div className="game-play">
      <ScoreHead index={index} total={items.length} score={score} streak={streak} />
      {game.type === "speed" ? (
        current ? (
          <SpeedFeedback item={item} result={current} onNext={next} last={last} />
        ) : (
          <SpeedRound key={item.id} item={item} showSeconds={game.showSeconds} answerSeconds={game.answerSeconds} onAnswer={onSpeedAnswer} />
        )
      ) : (
        <>
          <GrammarRound
            key={item.id}
            item={item}
            answerSeconds={game.answerSeconds}
            onAnswer={onGrammarAnswer}
            picked={current ? current.picked : undefined}
          />
          {current && <GrammarFeedback item={item} result={current} onNext={next} last={last} />}
        </>
      )}
    </div>
  );
}
