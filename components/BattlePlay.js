"use client";

import { useEffect, useRef, useState } from "react";
import { BOT_ACCURACY, blankCorrect, levelMultiplier, roundPoints, shuffle, splitMarked } from "@/lib/gameScoring";
import { TimeBar, useCountdown } from "@/components/GamePlay";

const CIRCLED = ["①", "②", "③", "④", "⑤"];
const CARD_MARKS = ["▲", "◆", "●", "■"];
const BOT_NAME = "AI 봇";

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
function QuizBoard({ item, picked, onPick, cards }) {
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
              const state = !done ? "" : p.mark === item.wrongIndex ? " right" : p.mark === picked ? " picked-wrong" : "";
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
            <span className={`battle-blank${done ? (picked !== null && blankCorrect(picked, item.answers) ? " right" : " wrong") : ""}`}>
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
          const state = !done ? "" : c === item.answer ? " right" : c === picked ? " picked-wrong" : " dim";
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

function isCorrect(item, picked) {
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

function Feedback({ item, result, who, onNext, nextLabel }) {
  const btnRef = useRef(null);
  useEffect(() => {
    btnRef.current?.focus();
  }, []);
  return (
    <div className={`game-feedback ${result.correct ? "good" : "bad"} pop-in`}>
      <div className="game-feedback-top">
        <span className="game-feedback-badge">
          {who === "bot" ? "🤖 " : ""}
          {result.correct ? "정답!" : result.picked === null ? "시간 초과" : "오답"}
        </span>
        <span className="game-feedback-pts">+{result.points.toLocaleString()}</span>
      </div>
      <p className="game-answer">
        <span className="muted">정답</span> {correctText(item)}
      </p>
      {item.korean && <p className="muted" style={{ marginTop: 4 }}>{item.korean}</p>}
      {item.explanation && <p style={{ marginTop: 4 }}>{item.explanation}</p>}
      <button ref={btnRef} type="button" className="btn btn-accent game-next" onClick={onNext}>
        {nextLabel}
      </button>
    </div>
  );
}

// 내 차례
function MyTurn({ item, limit, onAnswer, picked }) {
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
      <QuizBoard item={item} picked={picked} cards={cards} onPick={(v) => onAnswer(v, leftRef.current)} />
      {!done && <p className="muted game-time-left">{Math.ceil(left)}초 남음</p>}
    </div>
  );
}

// AI 봇 차례: 문제를 같이 보여 주고 잠깐 "생각"한 뒤 답을 고름
function BotTurn({ item, level, limit, onAnswer, picked }) {
  const [cards] = useState(() => (item.kind === "card" ? shuffle([item.answer, ...item.wrongs.filter((w) => w.trim())]) : []));
  const done = picked !== undefined;
  useEffect(() => {
    const think = 1400 + Math.random() * 1800;
    const t = setTimeout(() => {
      const right = Math.random() < (BOT_ACCURACY[level] ?? 0.65);
      let choice;
      if (item.kind === "error") {
        const others = splitMarked(item.sentence)
          .filter((p) => p.mark >= 0 && p.mark !== item.wrongIndex)
          .map((p) => p.mark);
        choice = right || !others.length ? item.wrongIndex : others[Math.floor(Math.random() * others.length)];
      } else if (item.kind === "blank") {
        choice = right ? item.answers[0] : ""; // 틀리면 "?"로 표시
      } else {
        const wrongs = cards.filter((c) => c !== item.answer);
        choice = right || !wrongs.length ? item.answer : wrongs[Math.floor(Math.random() * wrongs.length)];
      }
      // 봇이 쓴 시간: 제한 시간의 25~70%
      onAnswer(choice, limit * (0.3 + Math.random() * 0.45));
    }, think);
    return () => clearTimeout(t);
  }, [item.id]);
  return (
    <div className="game-round">
      <div className="battle-bot-status" aria-live="polite">
        {done ? (
          "🤖 AI 봇이 답했어요"
        ) : (
          <>
            🤖 AI 봇이 생각 중
            <span className="gen-sk-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </>
        )}
      </div>
      <QuizBoard item={item} picked={done ? picked : undefined} cards={cards} />
    </div>
  );
}

function Scoreboard({ nickname, my, bot, turn, round, rounds, myStreak }) {
  return (
    <div className="battle-board">
      <div className={`battle-player${turn === "me" ? " active" : ""}`}>
        <span className="battle-player-name">
          {nickname}
          {myStreak >= 2 && <span className="game-streak"> 🔥{myStreak}</span>}
        </span>
        <span className="battle-player-score">{my.toLocaleString()}</span>
      </div>
      <div className="battle-round">
        <span>
          {round}/{rounds}
        </span>
        <small>라운드</small>
      </div>
      <div className={`battle-player bot${turn === "bot" ? " active" : ""}`}>
        <span className="battle-player-name">🤖 {BOT_NAME}</span>
        <span className="battle-player-score">{bot.toLocaleString()}</span>
      </div>
    </div>
  );
}

// 문법 배틀 한 판: 나 → AI 봇 → 나 → … (라운드마다 한 문제씩)
// onFinish({ score, correct, total, botScore, botCorrect })
export default function BattlePlay({ game, level, nickname, myItems, botItems, onFinish }) {
  const rounds = myItems.length;
  const mult = levelMultiplier(level);
  const [turn, setTurn] = useState(0); // 짝수: 나, 홀수: 봇
  const [current, setCurrent] = useState(null);
  const [my, setMy] = useState({ score: 0, correct: 0, streak: 0 });
  const [bot, setBot] = useState({ score: 0, correct: 0, streak: 0 });
  const isMe = turn % 2 === 0;
  const round = Math.floor(turn / 2);
  const item = isMe ? myItems[round] : botItems[round];
  const last = turn === rounds * 2 - 1;

  function answer(picked, remaining) {
    const correct = isCorrect(item, picked);
    const who = isMe ? my : bot;
    const streak = correct ? who.streak + 1 : 0;
    const points = Math.round(roundPoints({ accuracy: correct ? 1 : 0, remaining, limit: game.answerSeconds, streak }) * mult);
    const next = { score: who.score + points, correct: who.correct + (correct ? 1 : 0), streak };
    (isMe ? setMy : setBot)(next);
    setCurrent({ picked, correct, points });
  }

  function goNext() {
    if (last) {
      onFinish({ score: my.score, correct: my.correct, total: rounds, botScore: bot.score, botCorrect: bot.correct });
      return;
    }
    setCurrent(null);
    setTurn((t) => t + 1);
  }

  return (
    <div className="game-play">
      <Scoreboard
        nickname={nickname}
        my={my.score}
        bot={bot.score}
        turn={isMe ? "me" : "bot"}
        round={round + 1}
        rounds={rounds}
        myStreak={my.streak}
      />
      <div className={`battle-turn-banner ${isMe ? "me" : "bot"}`} key={`banner-${turn}`}>
        {isMe ? `${nickname} 차례!` : "🤖 AI 봇 차례"}
      </div>
      {isMe ? (
        <MyTurn key={`turn-${turn}`} item={item} limit={game.answerSeconds} onAnswer={answer} picked={current ? current.picked : undefined} />
      ) : (
        <BotTurn key={`turn-${turn}`} item={item} level={level} limit={game.answerSeconds} onAnswer={answer} picked={current ? current.picked : undefined} />
      )}
      {current && (
        <Feedback
          item={item}
          result={current}
          who={isMe ? "me" : "bot"}
          onNext={goNext}
          nextLabel={last ? "결과 보기" : isMe ? "AI 봇 차례 →" : "내 차례 →"}
        />
      )}
    </div>
  );
}
