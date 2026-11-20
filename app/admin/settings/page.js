"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { readWithRecovery } from "@/lib/firestoreRead";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import { withTimeout } from "@/lib/withTimeout";
import LoadingDots from "@/components/LoadingDots";
import { DEFAULT_TERM_LABEL, loadSiteSettings, saveSiteSettings } from "@/lib/siteSettings";
import { DEFAULT_MAX_GENERATE_CHARS, DEFAULT_MAX_GRADE_CHARS, MIN_MAX_CHARS, RECOMMENDED_MAX } from "@/lib/aiLimits";
import { adminFetch } from "@/lib/adminFetch";

// "AI 연결 확인": 지금 Claude API에 페더레이션/API 키 중 무엇으로 로그인되는지 서버에서 실제로 확인
function AuthCheck() {
  const [state, setState] = useState(null); // null | "checking" | 결과
  async function check() {
    setState("checking");
    try {
      const res = await adminFetch("/api/ai-auth-check", { method: "POST" });
      setState(await res.json());
    } catch (err) {
      setState({ ok: false, message: err.message });
    }
  }
  const modeLabel = { federation: "워크로드 아이덴티티 페더레이션 (저장된 키 없음)", apiKey: "API 키 (ANTHROPIC_API_KEY)" };
  return (
    <div className="card">
      <p className="muted" style={{ marginBottom: 12 }}>
        Claude API에 실제로 접속해 보고 어떤 방법으로 로그인됐는지 알려 줘요. AI 요금은 들지 않아요.
      </p>
      <button type="button" className="btn btn-accent" onClick={check} disabled={state === "checking"}>
        {state === "checking" ? "확인 중..." : "AI 연결 확인"}
      </button>
      {state && state !== "checking" && (
        <div className={`feedback ${state.ok ? "correct" : "incorrect"}`}>
          <p style={{ margin: 0 }}>
            <b>{state.ok ? "연결됨" : "연결 안 됨"}</b>
            {state.mode && ` · 로그인 방법: ${modeLabel[state.mode] || state.mode}`}
          </p>
          {state.federationConfigured === false && state.ok && (
            <p className="muted" style={{ margin: "6px 0 0" }}>페더레이션 값이 Vercel에 없어서 API 키를 쓰고 있어요.</p>
          )}
          {state.federationError && (
            <p className="error-text" style={{ margin: "6px 0 0" }}>
              페더레이션은 실패해서 API 키로 대신 접속했어요: {state.federationError}
            </p>
          )}
          {state.vercelToken && (
            <div className="muted" style={{ margin: "8px 0 0", fontSize: 13, wordBreak: "break-all" }}>
              <b>Vercel 신분증 내용</b> (Anthropic Console의 발급처·규칙과 글자 하나까지 같아야 해요)
              {state.vercelToken.error ? (
                <div className="error-text">{state.vercelToken.error}</div>
              ) : (
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  <li>발급처(iss): {state.vercelToken.iss}</li>
                  <li>주체(sub): {state.vercelToken.sub}</li>
                  <li>대상(aud): {Array.isArray(state.vercelToken.aud) ? state.vercelToken.aud.join(", ") : state.vercelToken.aud}</li>
                  <li>
                    유효시간: {state.vercelToken.lifetimeMinutes}분
                    {state.vercelToken.lifetimeMinutes > 60 && " (Console 발급처의 최대 토큰 수명이 이보다 길어야 해요)"}
                  </li>
                </ul>
              )}
            </div>
          )}
          {!state.ok && state.message && (
            <p className="error-text" style={{ margin: "6px 0 0", wordBreak: "break-all" }}>
              {state.status ? `(${state.status}) ` : ""}
              {state.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// AI 답변 최대 글자 수 한 칸 (입력 → 저장 버튼)
function LimitField({ id, label, desc, value, def, recommended, onSave }) {
  const [text, setText] = useState(String(value ?? def));
  const [state, setState] = useState(""); // "" | "saving" | "saved" | 오류 문구
  const n = Math.round(Number(text));
  const valid = Number.isFinite(n) && n >= MIN_MAX_CHARS;
  const current = value ?? def;
  async function save() {
    setState("saving");
    try {
      await onSave(n);
      setState("saved");
    } catch (err) {
      setState("저장하지 못했습니다: " + err.message);
    }
  }
  return (
    <div style={{ marginBottom: 16 }}>
      <label htmlFor={id}>{label}</label>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={MIN_MAX_CHARS}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setState("");
          }}
        />
        <span className="muted" style={{ flexShrink: 0 }}>자</span>
        <button
          type="button"
          className="btn btn-accent"
          style={{ flexShrink: 0 }}
          disabled={!valid || n === current || state === "saving"}
          onClick={save}
        >
          {state === "saving" ? "저장 중..." : "저장"}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 6 }}>
        {desc} 기본값 {def.toLocaleString()}자 · 최소 {MIN_MAX_CHARS}자.
        {state === "saved" && " 저장했어요."}
      </p>
      {!valid && <p className="error-text">{MIN_MAX_CHARS}자 이상의 숫자를 넣어 주세요.</p>}
      {valid && n > recommended && (
        <p className="error-text">
          {recommended.toLocaleString()}자보다 크면 AI가 오래 쓰다가 시간 초과(60초)가 날 수 있고, 학생이 일부러 길게 쓰게 하는 시도에도 그만큼 요금이 나가요.
        </p>
      )}
      {state && state !== "saving" && state !== "saved" && <p className="error-text">{state}</p>}
    </div>
  );
}

export default function AdminSettings() {
  const user = useAdminAuth();
  const [aiSettings, setAiSettings] = useState(null); // null = 로딩 중
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [termLabel, setTermLabel] = useState(null); // null = 로딩 중
  const [termSaved, setTermSaved] = useState("");
  const [termState, setTermState] = useState(""); // "" | "saving" | "saved" | 오류 문구
  const [gamesMode, setGamesMode] = useState(null); // null = 로딩 중
  const [gamesState, setGamesState] = useState("");

  const uid = user ? user.uid : null;
  useEffect(() => {
    if (!uid) return;
    loadAiSettings();
    loadSiteSettings().then((d) => {
      setTermLabel(d.termLabel);
      setTermSaved(d.termLabel);
      setGamesMode(d.gamesMode);
    });
  }, [uid]);

  async function saveTermLabel() {
    const v = termLabel.trim();
    setTermState("saving");
    try {
      await saveSiteSettings({ termLabel: v });
      setTermLabel(v);
      setTermSaved(v);
      setTermState("saved");
    } catch (err) {
      setTermState("저장하지 못했습니다: " + err.message);
    }
  }

  async function saveGamesMode(v) {
    const prev = gamesMode;
    setGamesMode(v);
    setGamesState("saving");
    try {
      await saveSiteSettings({ gamesMode: v });
      setGamesState("saved");
    } catch (err) {
      setGamesMode(prev);
      setGamesState("저장하지 못했습니다: " + err.message);
    }
  }

  async function loadAiSettings() {
    try {
      const snap = await readWithRecovery(() => getDoc(doc(db, "settings", "ai")));
      setAiSettings(snap.exists() ? snap.data() : { enableThinking: false, provider: null });
    } catch (err) {
      console.error(err);
      setError("설정을 불러오지 못했습니다 (" + err.message + "). 기본값으로 표시합니다.");
      setAiSettings({ enableThinking: false, provider: null });
    }
  }

  async function toggleThinking() {
    const next = { ...aiSettings, enableThinking: !aiSettings.enableThinking };
    setAiSettings(next);
    setSaving(true);
    setError("");
    try {
      await withTimeout(setDoc(doc(db, "settings", "ai"), next, { merge: true }), 20000);
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, enableThinking: !next.enableThinking }));
      setError(
        "저장하지 못했습니다 (되돌려짐): " + err.message + " — Firestore 규칙에 settings 컬렉션이 등록되어 있는지 확인해주세요."
      );
    } finally {
      setSaving(false);
    }
  }

  async function updateProvider(value) {
    const prevProvider = aiSettings.provider;
    const next = { ...aiSettings, provider: value || null };
    setAiSettings(next);
    setSaving(true);
    setError("");
    try {
      await withTimeout(setDoc(doc(db, "settings", "ai"), next, { merge: true }), 20000);
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, provider: prevProvider }));
      setError(
        "저장하지 못했습니다 (되돌려짐): " + err.message + " — Firestore 규칙에 settings 컬렉션이 등록되어 있는지 확인해주세요."
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveLimit(field, value) {
    await withTimeout(setDoc(doc(db, "settings", "ai"), { [field]: value }, { merge: true }), 20000);
    setAiSettings((prev) => ({ ...prev, [field]: value }));
  }

  async function updateGradingMode(value) {
    const prevMode = aiSettings.gradingMode;
    const next = { ...aiSettings, gradingMode: value };
    setAiSettings(next);
    setSaving(true);
    setError("");
    try {
      await withTimeout(setDoc(doc(db, "settings", "ai"), next, { merge: true }), 20000);
    } catch (err) {
      console.error(err);
      setAiSettings((prev) => ({ ...prev, gradingMode: prevMode }));
      setError(
        "저장하지 못했습니다 (되돌려짐): " + err.message + " — Firestore 규칙에 settings 컬렉션이 등록되어 있는지 확인해주세요."
      );
    } finally {
      setSaving(false);
    }
  }

  if (user === undefined || !aiSettings) {
    return (
      <LoadingDots full />
    );
  }

  return (
    <div className="page fade-in">
      <AdminTopbar />

      <div className="section">
        <h1>사이트 설정</h1>
        <div className="card">
          <label htmlFor="termLabel">학기 이름</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="termLabel"
              type="text"
              value={termLabel ?? ""}
              disabled={termLabel === null}
              onChange={(e) => {
                setTermLabel(e.target.value);
                setTermState("");
              }}
              placeholder={DEFAULT_TERM_LABEL}
            />
            <button
              type="button"
              className="btn btn-accent"
              style={{ flexShrink: 0 }}
              disabled={termLabel === null || termState === "saving" || termLabel.trim() === termSaved}
              onClick={saveTermLabel}
            >
              {termState === "saving" ? "저장 중..." : "저장"}
            </button>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            학생 홈 제목에 &quot;{(termLabel ?? "").trim() || "(비움)"} 기말고사 대비&quot;처럼 나와요. 비워 두면 &quot;기말고사 대비&quot;만 나와요.
            {termState === "saved" && " · 저장했어요."}
          </p>
          {termState && termState !== "saving" && termState !== "saved" && <p className="error-text">{termState}</p>}
        </div>
        <div className="card">
          <label>학생 게임 화면</label>
          <div className="game-seg">
            {[
              { key: "battle", label: "문법 배틀만" },
              { key: "all", label: "모든 게임" },
            ].map((o) => (
              <button
                key={o.key}
                type="button"
                className={gamesMode === o.key ? "btn btn-accent" : "btn btn-outline"}
                disabled={gamesMode === null || gamesState === "saving"}
                onClick={() => gamesMode !== o.key && saveGamesMode(o.key)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            {gamesMode === "all"
              ? "홈의 게임 버튼을 누르면 게임 목록(스피드 영작 · 문법 카드 · 문법 배틀)이 나와요."
              : "홈의 게임 버튼을 누르면 지금 시험의 문법 배틀(관리자 게임 목록 맨 위)로 바로 들어가요. 스피드 영작·문법 카드는 학생에게 안 보여요."}
            {gamesState === "saved" && " · 저장했어요."}
          </p>
          {gamesState && gamesState !== "saving" && gamesState !== "saved" && <p className="error-text">{gamesState}</p>}
        </div>
      </div>

      <div className="section">
        <h1>AI 설정</h1>
        <div className="card">
          {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}
          <label htmlFor="providerSelect">AI 제공자</label>
          <select
            id="providerSelect"
            value={aiSettings.provider || ""}
            onChange={(e) => updateProvider(e.target.value)}
            disabled={saving}
          >
            <option value="">Vercel 환경변수 기본값 사용 (AI_PROVIDER)</option>
            <option value="anthropic">Claude (Anthropic)</option>
            <option value="gemini">Gemini</option>
          </select>
          <p className="muted" style={{ marginTop: 8, marginBottom: 16 }}>
            여기서 고르면 Vercel의 AI_PROVIDER 환경변수보다 우선 적용되고,
            재배포 없이 바로 반영됩니다. "환경변수 기본값 사용"을 선택하면
            다시 AI_PROVIDER 값을 따릅니다.
          </p>

          <label htmlFor="gradingModeSelect">영작 채점 방식</label>
          <select
            id="gradingModeSelect"
            value={aiSettings.gradingMode || "strict"}
            onChange={(e) => updateGradingMode(e.target.value)}
            disabled={saving}
          >
            <option value="strict">엄격하게 (기존 방식 - 문장 전체 문법 확인)</option>
            <option value="lenient">관대하게 (뜻과 목표 문법만 맞으면 정답 처리)</option>
          </select>
          <p className="muted" style={{ marginTop: 8, marginBottom: 16 }}>
            "관대하게"를 고르면, 목표 문법을 올바르게 쓰고 뜻이 통하면 그 외
            사소한 실수(전치사, 관사, 철자 등)가 있어도 정답으로 인정합니다.
            "엄격하게"는 지금까지처럼 문장 전체의 문법도 함께 확인해서 채점합니다.
            이 설정도 재배포 없이 바로 적용됩니다.
          </p>

          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={!!aiSettings.enableThinking}
              onChange={toggleThinking}
              disabled={saving}
              style={{ width: "auto" }}
            />
            Gemini 생각(thinking) 기능 사용
          </label>
          <p className="muted" style={{ marginTop: 8 }}>
            꺼두면(기본값) Gemini가 채점/문장 생성 전 내부 사고에 토큰을 쓰지 않고
            바로 답을 냅니다. 켜면 채점 품질이 조금 더 좋아질 수 있지만 토큰(비용)도
            더 들고, 토큰이 부족하면 응답이 잘릴 수 있습니다. Claude를 쓰는
            경우엔 이 설정과 무관합니다. 저장은 즉시 반영되며 재배포가 필요 없습니다.
          </p>
        </div>
      </div>

      <div className="section">
        <h1>AI 연결 확인</h1>
        <AuthCheck />
      </div>

      <div className="section">
        <h1>AI 답변 길이 제한</h1>
        <div className="card">
          <p className="muted" style={{ marginBottom: 16 }}>
            학생이 답 칸에 &quot;끝없이 써 줘&quot; 같은 글을 넣어 AI가 아주 긴 답을 쓰게 하려 해도, 여기서 정한 글자 수까지만 쓰게 하고 넘으면 잘라요.
            너무 작게 정하면 정상 채점도 잘려서 채점 오류가 날 수 있어요. 저장은 바로 반영돼요.
          </p>
          <LimitField
            id="maxGradeChars"
            label="채점 답변 최대 글자 수"
            desc="학생 답을 채점할 때 AI 답변 하나의 최대 길이예요. 보통 채점 설명은 200~1,000자예요."
            value={aiSettings.maxGradeChars}
            def={DEFAULT_MAX_GRADE_CHARS}
            recommended={RECOMMENDED_MAX.grade}
            onSave={(v) => saveLimit("maxGradeChars", v)}
          />
          <LimitField
            id="maxGenerateChars"
            label="문제 만들기 답변 최대 글자 수"
            desc="AI로 문제·번역을 만들 때(관리자만 사용) 답변의 최대 길이예요. 문제를 여러 개 한꺼번에 만들수록 길어져요."
            value={aiSettings.maxGenerateChars}
            def={DEFAULT_MAX_GENERATE_CHARS}
            recommended={RECOMMENDED_MAX.generate}
            onSave={(v) => saveLimit("maxGenerateChars", v)}
          />
        </div>
      </div>
    </div>
  );
}
