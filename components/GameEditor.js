"use client";

import { useState } from "react";
import { adminFetch } from "@/lib/adminFetch";
import { EXAM_TERMS, ExamContext } from "@/lib/examTerm";
import { GAME_DEFAULTS, GAME_LEVELS, GAME_TYPES, QUIZ_KINDS, BATTLE_ROUNDS, BATTLE_ROUNDS_MIN, BATTLE_ROUNDS_MAX, maxItems, quizPlayable, levelLabel, quizKindLabel } from "@/lib/gameScoring";
import BattleItemEditor, { emptyQuizItem } from "@/components/BattleItemEditor";
import { GenerateSkeleton } from "@/components/Skeleton";
import PassagePicker from "@/components/PassagePicker";

function newId() {
  return crypto.randomUUID();
}

function emptyItem(type, level) {
  if (type === "battle") return emptyQuizItem("card", level);
  return type === "speed"
    ? { id: newId(), korean: "", answer: "", alternatives: [] }
    : { id: newId(), sentence: "", korean: "", highlight: "", answer: "", wrongs: ["", "", ""], explanation: "" };
}

// 게임 만들기·수정 공용 폼. onSave(data)
export default function GameEditor({ initial, onSave, saving, saveError, saveLabel = "저장" }) {
  const [title, setTitle] = useState(initial.title || "");
  const [type, setType] = useState(initial.type || "speed");
  const [exam, setExam] = useState(initial.exam || "final");
  const [level, setLevel] = useState(initial.level || "mid");
  const [showSeconds, setShowSeconds] = useState(initial.showSeconds || GAME_DEFAULTS.speed.showSeconds);
  const [speedSeconds, setSpeedSeconds] = useState(initial.speedSeconds ?? GAME_DEFAULTS.battle.speedSeconds);
  const [answerSeconds, setAnswerSeconds] = useState(initial.answerSeconds ?? GAME_DEFAULTS[initial.type || "speed"].answerSeconds);
  const [items, setItems] = useState(initial.items || []);
  const [roundCount, setRoundCount] = useState(initial.roundCount ?? BATTLE_ROUNDS);
  const [hidden, setHidden] = useState(initial.hidden === true);

  // AI 생성
  const [count, setCount] = useState(initial.type === "battle" ? 20 : 10);
  const [topic, setTopic] = useState("");
  const [passage, setPassage] = useState("");
  const [instruction, setInstruction] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");
  const [formError, setFormError] = useState("");
  // 문법 배틀: 만들 레벨·종류, 목록에서 볼 레벨
  const [genLevels, setGenLevels] = useState(["easy", "mid", "hard"]);
  // 레벨마다 종류별로 만들 개수 (0이면 그 종류는 안 만듦)
  const [kindCounts, setKindCounts] = useState(() => Object.fromEntries(QUIZ_KINDS.map((k) => [k.key, 5])));
  const perLevel = QUIZ_KINDS.reduce((sum, k) => sum + (Number(kindCounts[k.key]) || 0), 0);
  const [levelFilter, setLevelFilter] = useState("all");
  const MAX = maxItems(type);
  const isBattle = type === "battle";

  function toggle(list, setList, key) {
    setList(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  }

  function update(id, patch) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function move(id, dir) {
    setItems((prev) => {
      const i = prev.findIndex((it) => it.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const a = [...prev];
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  }

  async function callGenerate(payload) {
    const res = await adminFetch("/api/generate-game", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(`응답을 받지 못했어요 (상태 코드 ${res.status}). 개수를 줄여 다시 시도해 보세요.`);
    }
    if (!res.ok) throw new Error(data.error || `오류 (${res.status})`);
    return Array.isArray(data.items) ? data.items : [];
  }

  // 문법 배틀: 고른 레벨마다 따로 만들기 (동시에)
  // 문법 배틀: 고른 레벨 × 종류마다 정한 개수만큼 따로 만들기 (동시에)
  async function generateBattle() {
    if (!genLevels.length) return setGenError("만들 레벨을 하나 이상 골라 주세요.");
    if (!perLevel) return setGenError("만들 문제 개수를 1개 이상 정해 주세요.");
    const total = perLevel * genLevels.length;
    const room = MAX - items.length;
    if (total > room) return setGenError(`문제는 최대 ${MAX}개까지예요. 지금 ${items.length}개라 ${room}개까지 더 만들 수 있어요. 개수를 줄여 주세요.`);
    const jobs = genLevels.flatMap((lv) =>
      QUIZ_KINDS.filter((k) => Number(kindCounts[k.key]) > 0).map((k) => ({ level: lv, kind: k.key, count: Number(kindCounts[k.key]) }))
    );
    setGenerating(true);
    const results = await Promise.allSettled(
      jobs.map((j) => callGenerate({ type, level: j.level, kinds: [j.kind], count: j.count, topic, passage, customInstruction: instruction }))
    );
    const made = [];
    const errors = [];
    results.forEach((r, i) => {
      const j = jobs[i];
      if (r.status === "fulfilled") made.push(...r.value.slice(0, j.count).map((it) => ({ ...emptyQuizItem(it.kind, j.level), ...it, level: j.level, id: newId() })));
      else errors.push(`${levelLabel(j.level)} · ${quizKindLabel(j.kind)}: ${r.reason?.message || "오류"}`);
    });
    setItems((prev) => [...prev, ...made].slice(0, MAX));
    if (errors.length) setGenError(errors.join(" / "));
    setGenerating(false);
  }

  async function generate() {
    setGenError("");
    if (isBattle) return generateBattle();
    const room = MAX - items.length;
    if (room <= 0) {
      setGenError(`문제는 최대 ${MAX}개까지예요.`);
      return;
    }
    setGenerating(true);
    try {
      const res = await adminFetch("/api/generate-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, level, count: Math.min(count, room), topic, passage, customInstruction: instruction }),
      });
      let data;
      try {
        data = await res.json();
      } catch {
        throw new Error(`응답을 받지 못했어요 (상태 코드 ${res.status}). 개수를 줄여 다시 시도해 보세요.`);
      }
      if (!res.ok) throw new Error(data.error || `오류 (${res.status})`);
      const made = (Array.isArray(data.items) ? data.items : []).map((it) =>
        type === "speed"
          ? { id: newId(), korean: String(it.korean || ""), answer: String(it.answer || ""), alternatives: (it.alternatives || []).map(String) }
          : {
              id: newId(),
              sentence: String(it.sentence || ""),
              korean: String(it.korean || ""),
              highlight: String(it.highlight || ""),
              answer: String(it.answer || ""),
              wrongs: [...(it.wrongs || []).map(String), "", "", ""].slice(0, 3),
              explanation: String(it.explanation || ""),
            }
      );
      setItems((prev) => [...prev, ...made].slice(0, MAX));
    } catch (err) {
      setGenError(err.message);
    } finally {
      setGenerating(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    setFormError("");
    if (!title.trim()) return setFormError("게임 제목을 입력해 주세요.");
    const cleaned = isBattle
      ? items
          .map((it) => ({
            ...it,
            sentence: it.sentence.trim(),
            korean: it.korean.trim(),
            ...(it.kind === "speed" ? { answer: it.answer.trim(), alternatives: it.alternatives.map((a) => a.trim()).filter(Boolean) } : {}),
          }))
          .filter((it) => (it.kind === "speed" ? it.korean || it.answer : it.sentence))
      : type === "speed"
        ? items
            .map((it) => ({ ...it, korean: it.korean.trim(), answer: it.answer.trim(), alternatives: it.alternatives.map((s) => s.trim()).filter(Boolean) }))
            .filter((it) => it.korean || it.answer)
        : items
            .map((it) => ({
              ...it,
              sentence: it.sentence.trim(),
              korean: it.korean.trim(),
              highlight: it.highlight.trim(),
              answer: it.answer.trim(),
              wrongs: it.wrongs.map((w) => w.trim()),
              explanation: it.explanation.trim(),
            }))
            .filter((it) => it.sentence || it.answer);
    const bad = cleaned.findIndex((it) =>
      isBattle
        ? !quizPlayable(it)
        : type === "speed" ? !it.korean || !it.answer : !it.sentence || !it.answer || it.wrongs.filter(Boolean).length < 1
    );
    if (bad !== -1) {
      return setFormError(
        isBattle
          ? `${bad + 1}번 문제(${levelLabel(cleaned[bad].level)} · ${quizKindLabel(cleaned[bad].kind)}): ${
              cleaned[bad].kind === "speed"
                ? "한국어와 정답 영어를 모두 적어 주세요."
                : cleaned[bad].kind === "error"
                ? "밑줄 [[ ]] 3개 이상과 바른 표현을 적어 주세요."
                : cleaned[bad].kind === "blank"
                ? "문장에 빈칸 ___ 과 정답을 적어 주세요."
                : "정답 카드와 오답 카드(1개 이상)를 적어 주세요."
            }`
          : type === "speed"
          ? `${bad + 1}번 문제: 한국어와 정답을 모두 적어 주세요.`
          : `${bad + 1}번 문제: 문장, 정답 카드, 오답 카드(1개 이상)를 적어 주세요.`
      );
    }
    if (!cleaned.length) return setFormError("문제를 1개 이상 만들어 주세요.");
    onSave({
      title: title.trim(),
      type,
      exam,
      level,
      showSeconds: type === "speed" || type === "battle" ? Math.max(1, Math.min(60, Number(showSeconds) || 4)) : 0,
      ...(type === "battle" ? { speedSeconds: Math.max(5, Math.min(120, Math.round(Number(speedSeconds)) || 25)) } : {}),
      answerSeconds: Math.max(5, Math.min(120, Number(answerSeconds) || 20)),
      ...(isBattle ? { roundCount: Math.max(BATTLE_ROUNDS_MIN, Math.min(BATTLE_ROUNDS_MAX, Math.round(Number(roundCount)) || BATTLE_ROUNDS)) } : {}),
      items: cleaned,
      hidden,
    });
  }

  return (
    <ExamContext.Provider value={exam}>
      <form onSubmit={submit}>
        <div className="card">
          <div className="field">
            <label>게임 제목</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 3과 문법 배틀" maxLength={100} />
          </div>
          {type === "battle" ? (
            <p className="muted" style={{ marginBottom: 16 }}>
              한 게임에 <strong>스피드 영작 · 문법 카드 · 틀린 곳 고르기 · 빈칸 채우기</strong>를 섞어 넣을 수 있어요. 학생은 시작 전에
              "나는 어느 정도일까?"에서 하/중/상을 고르고, 그 레벨 문제가 무작위로 나와요.
            </p>
          ) : (
            <p className="muted" style={{ marginBottom: 16 }}>
              예전 방식 게임({GAME_TYPES.find((t) => t.key === type)?.label}만, 레벨 고르기 없음)이에요. 새로 만드는 게임은 모든 종류를 섞을 수 있어요.
            </p>
          )}
          <div className="game-form-row">
            <div className="field">
              <label>시험</label>
              <div className="game-seg">
                {EXAM_TERMS.map((t) => (
                  <button key={t.key} type="button" className={exam === t.key ? "btn btn-accent" : "btn btn-outline"} onClick={() => setExam(t.key)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {!isBattle && <div className="field">
              <label>난이도</label>
              <div className="game-seg">
                {GAME_LEVELS.map((l) => (
                  <button key={l.key} type="button" className={level === l.key ? "btn btn-accent" : "btn btn-outline"} onClick={() => setLevel(l.key)}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>}
          </div>
          <div className="game-form-row">
            {(type === "speed" || type === "battle") && (
              <div className="field">
                <label>{type === "battle" ? "스피드 영작: 한국어 보여 주는 시간 (초)" : "한국어 보여 주는 시간 (초)"}</label>
                <input type="number" min={1} max={60} value={showSeconds} onChange={(e) => setShowSeconds(e.target.value)} />
              </div>
            )}
            {type === "battle" && (
              <div className="field">
                <label>스피드 영작 제한 시간 (초)</label>
                <input type="number" min={5} max={120} value={speedSeconds} onChange={(e) => setSpeedSeconds(e.target.value)} />
              </div>
            )}
            {isBattle && (
              <div className="field">
                <label>한 판 문제 수 ({BATTLE_ROUNDS_MIN}~{BATTLE_ROUNDS_MAX})</label>
                <input type="number" min={BATTLE_ROUNDS_MIN} max={BATTLE_ROUNDS_MAX} value={roundCount} onChange={(e) => setRoundCount(e.target.value)} />
              </div>
            )}
            <div className="field">
              <label>{type === "battle" ? "문법 카드·틀린 곳·빈칸 제한 시간 (초)" : "문제당 제한 시간 (초)"}</label>
              <input type="number" min={5} max={120} value={answerSeconds} onChange={(e) => setAnswerSeconds(e.target.value)} />
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 400 }}>
            <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
            학생에게 숨기기
          </label>
        </div>

        <div className="card">
          <h3>AI로 문제 만들기</h3>
          {isBattle ? (
            <>
              <p className="muted" style={{ marginBottom: 12 }}>
                학생이 시작할 때 고르는 레벨(하/중/상)마다 문제가 따로 있어야 해요. 매 판 고른 레벨에서 무작위로 {Number(roundCount) || BATTLE_ROUNDS}문제를 뽑으니, 여러 번 해도 새로우려면 레벨마다 그 두세 배쯤 있으면 좋아요. (모자라면 있는 만큼만 나와요)
              </p>
              <div className="field">
                <label>만들 레벨</label>
                <div className="game-seg">
                  {GAME_LEVELS.map((l) => (
                    <button key={l.key} type="button" className={genLevels.includes(l.key) ? "btn btn-accent" : "btn btn-outline"} onClick={() => toggle(genLevels, setGenLevels, l.key)}>
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>레벨마다 종류별 개수 (0이면 안 만들어요)</label>
                <div className="kind-counts">
                  {QUIZ_KINDS.map((k) => (
                    <label key={k.key} className="kind-count">
                      <span>{k.label}</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={kindCounts[k.key]}
                        onChange={(e) =>
                          setKindCounts((c) => ({ ...c, [k.key]: e.target.value === "" ? "" : Math.max(0, Math.min(20, Math.round(Number(e.target.value)) || 0)) }))
                        }
                      />
                    </label>
                  ))}
                </div>
                <p className="muted" style={{ marginTop: 6 }}>
                  레벨마다 {perLevel}개 × {genLevels.length}레벨 = 총 {perLevel * genLevels.length}개를 만들어요.
                </p>
              </div>
            </>
          ) : (
            <p className="muted" style={{ marginBottom: 12 }}>
              위에서 고른 난이도({GAME_LEVELS.find((l) => l.key === level)?.label})에 맞춰 만들어요. 만든 뒤 아래에서 고칠 수 있어요.
            </p>
          )}
          <div className="game-form-row">
            {!isBattle && (
              <div className="field">
                <label>개수</label>
                <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
              </div>
            )}
            <div className="field" style={{ flex: 3 }}>
              <label>주제 (선택)</label>
              <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="예: 환경 보호, 학교 축제" maxLength={200} />
            </div>
          </div>
          <div className="field">
            <label>지문 (선택 — 넣으면 지문 내용으로 만들어요)</label>
            <div style={{ marginBottom: 8 }}>
              <PassagePicker onSelect={(content) => setPassage(content)} />
            </div>
            <textarea value={passage} onChange={(e) => setPassage(e.target.value)} rows={4} placeholder="영어 지문을 붙여 넣거나 즐겨찾기에서 가져오세요." />
          </div>
          <div className="field">
            <label>요청사항 (선택)</label>
            <input type="text" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="예: 관계대명사 위주로" maxLength={500} />
          </div>
          <button type="button" className="btn btn-accent" onClick={generate} disabled={generating}>
            {generating ? "만드는 중..." : isBattle ? `문제 ${perLevel * genLevels.length}개 만들기` : `문제 ${count}개 만들기`}
          </button>
          {genError && <p className="error-text" style={{ marginTop: 8 }}>{genError}</p>}
          {generating && <div style={{ marginTop: 16 }}><GenerateSkeleton label="AI가 게임 문제를 만드는 중이에요" count={2} /></div>}
        </div>

        <div className="section" style={{ marginTop: 24 }}>
          <h3>
            문제 {items.length}개 <span className="muted">(최대 {MAX}개)</span>
          </h3>
          {isBattle && (
            <div className="game-seg" style={{ marginBottom: 12 }}>
              {[{ key: "all", label: "전체" }, ...GAME_LEVELS].map((l) => (
                <button key={l.key} type="button" className={levelFilter === l.key ? "btn btn-accent" : "btn btn-outline"} onClick={() => setLevelFilter(l.key)}>
                  {l.label} {l.key === "all" ? items.length : items.filter((it) => it.level === l.key).length}
                </button>
              ))}
            </div>
          )}
          {items.map((it, i) => isBattle && levelFilter !== "all" && it.level !== levelFilter ? null : (
            <div className="card game-item-edit" key={it.id}>
              <div className="game-item-head">
                <strong>{i + 1}번</strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => move(it.id, -1)} disabled={i === 0} aria-label="위로">
                    ↑
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => move(it.id, 1)} disabled={i === items.length - 1} aria-label="아래로">
                    ↓
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))}>
                    삭제
                  </button>
                </div>
              </div>
              {isBattle ? (
                <BattleItemEditor item={it} onChange={(patch) => update(it.id, patch)} />
              ) : type === "speed" ? (
                <>
                  <div className="field">
                    <label>한국어 (학생에게 잠깐 보여 줌)</label>
                    <input type="text" value={it.korean} onChange={(e) => update(it.id, { korean: e.target.value })} maxLength={300} />
                  </div>
                  <div className="field">
                    <label>정답 영어</label>
                    <input type="text" value={it.answer} onChange={(e) => update(it.id, { answer: e.target.value })} maxLength={300} />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>다른 정답 (한 줄에 하나, 선택)</label>
                    <textarea
                      rows={2}
                      value={it.alternatives.join("\n")}
                      onChange={(e) => update(it.id, { alternatives: e.target.value.split("\n") })}
                      style={{ minHeight: 56 }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="field">
                    <label>영어 문장</label>
                    <input type="text" value={it.sentence} onChange={(e) => update(it.id, { sentence: e.target.value })} maxLength={300} />
                  </div>
                  <div className="game-form-row">
                    <div className="field">
                      <label>해석 (선택)</label>
                      <input type="text" value={it.korean} onChange={(e) => update(it.id, { korean: e.target.value })} maxLength={300} />
                    </div>
                    <div className="field">
                      <label>강조할 부분 (선택, 문장 속 글자 그대로)</label>
                      <input type="text" value={it.highlight} onChange={(e) => update(it.id, { highlight: e.target.value })} maxLength={100} />
                    </div>
                  </div>
                  <div className="field">
                    <label>정답 카드 (문장에 쓰인 문법)</label>
                    <input type="text" value={it.answer} onChange={(e) => update(it.id, { answer: e.target.value })} maxLength={60} />
                  </div>
                  <div className="field">
                    <label>오답 카드 3개</label>
                    <div className="game-form-row">
                      {[0, 1, 2].map((k) => (
                        <input
                          key={k}
                          type="text"
                          value={it.wrongs[k] || ""}
                          maxLength={60}
                          onChange={(e) => {
                            const w = [...it.wrongs];
                            w[k] = e.target.value;
                            update(it.id, { wrongs: w });
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>해설 (선택)</label>
                    <input type="text" value={it.explanation} onChange={(e) => update(it.id, { explanation: e.target.value })} maxLength={400} />
                  </div>
                </>
              )}
            </div>
          ))}
          <button
            type="button"
            className="btn btn-outline"
            style={{ marginTop: 12 }}
            disabled={items.length >= MAX}
            onClick={() => setItems((p) => [...p, emptyItem(type, levelFilter === "all" ? "mid" : levelFilter)])}
          >
            + 문제 직접 추가
          </button>
        </div>

        <div style={{ marginTop: 24 }}>
          {(formError || saveError) && <p className="error-text" style={{ marginBottom: 8 }}>{formError || saveError}</p>}
          <button type="submit" className="btn" disabled={saving || generating}>
            {saving ? "저장 중..." : saveLabel}
          </button>
        </div>
      </form>
    </ExamContext.Provider>
  );
}
