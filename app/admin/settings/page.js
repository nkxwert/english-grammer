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

export default function AdminSettings() {
  const user = useAdminAuth();
  const [aiSettings, setAiSettings] = useState(null); // null = 로딩 중
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [termLabel, setTermLabel] = useState(null); // null = 로딩 중
  const [termSaved, setTermSaved] = useState("");
  const [termState, setTermState] = useState(""); // "" | "saving" | "saved" | 오류 문구

  const uid = user ? user.uid : null;
  useEffect(() => {
    if (!uid) return;
    loadAiSettings();
    loadSiteSettings().then((d) => {
      setTermLabel(d.termLabel);
      setTermSaved(d.termLabel);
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
    </div>
  );
}
