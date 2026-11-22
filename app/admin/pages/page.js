"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdminAuth } from "@/lib/useAdminAuth";
import AdminTopbar from "@/components/AdminTopbar";
import LoadingDots from "@/components/LoadingDots";
import { PAGES_DOC, REASON_MAX, STUDENT_PAGES, cleanPath, isAdminPath, saveShutdown } from "@/lib/pageShutdown";
import { isTimeoutError } from "@/lib/withTimeout";

// 페이지 하나: 상태, 사유 입력, 내리기/켜기
function PageRow({ path, label, desc, entry, onShutdown, onActivate, onRemove, busy }) {
  const [reason, setReason] = useState(entry?.reason || "");
  const off = !!entry;
  return (
    <div className={`card page-row${off ? " off" : ""}`}>
      <div className="page-row-head">
        <div style={{ minWidth: 0 }}>
          <strong>{label || path}</strong> <code className="page-row-path">{path}</code>
          {desc && <p className="muted" style={{ margin: "2px 0 0" }}>{desc}</p>}
        </div>
        <span className={`page-state ${off ? "off" : "on"}`}>{off ? "내려감" : "켜짐"}</span>
      </div>
      <div className="field" style={{ margin: "12px 0 8px" }}>
        <label>내릴 때 학생에게 보일 문구</label>
        <textarea
          rows={2}
          value={reason}
          maxLength={REASON_MAX}
          placeholder="예: 시험 기간이라 게임은 잠시 쉬어요. 시험 끝나고 다시 열게요!"
          onChange={(e) => setReason(e.target.value)}
          style={{ minHeight: 60 }}
        />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-accent"
          disabled={busy || !reason.trim() || (off && reason.trim() === entry.reason)}
          onClick={() => onShutdown(path, reason.trim())}
        >
          {off ? "문구 바꾸기" : "내리기"}
        </button>
        {off && (
          <button type="button" className="btn" disabled={busy} onClick={() => onActivate(path)}>
            켜기
          </button>
        )}
        {onRemove && !off && (
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => onRemove(path)}>
            목록에서 빼기
          </button>
        )}
      </div>
    </div>
  );
}

export default function AdminPages() {
  const user = useAdminAuth();
  const [shutdown, setShutdown] = useState(null); // null = 불러오는 중
  const [extra, setExtra] = useState([]); // 직접 추가한 주소 (켜진 상태라 아직 저장 안 된 것)
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [newPath, setNewPath] = useState("");
  const uid = user ? user.uid : null;

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, ...PAGES_DOC),
      (snap) => setShutdown((snap.exists() && snap.data().shutdown) || {}),
      (err) => setMessage("불러오지 못했습니다: " + err.message)
    );
  }, [uid]);

  async function save(next, done) {
    setBusy(true);
    setMessage("");
    try {
      await saveShutdown(next);
      setMessage(done);
    } catch (err) {
      setMessage(isTimeoutError(err) ? "timeout — 저장되지 않았어요. 인터넷 연결을 확인하고 다시 해 주세요." : "저장하지 못했습니다: " + err.message);
    } finally {
      setBusy(false);
    }
  }

  function shutdownPage(path, reason) {
    save({ ...shutdown, [path]: { reason, at: Date.now() } }, `${path} 페이지를 내렸어요.`);
  }

  function activatePage(path) {
    const next = { ...shutdown };
    delete next[path];
    save(next, `${path} 페이지를 다시 켰어요.`);
  }

  function addPath(e) {
    e.preventDefault();
    const p = cleanPath(newPath);
    if (!p) return;
    if (isAdminPath(p)) return setMessage("관리자 화면(/admin)은 내릴 수 없어요.");
    if (STUDENT_PAGES.some((x) => x.path === p) || extra.includes(p) || shutdown?.[p]) return setMessage(`${p}는 이미 목록에 있어요.`);
    setExtra((list) => [...list, p]);
    setNewPath("");
    setMessage("");
  }

  if (user === undefined) {
    return (
      <div className="page">
        <p className="muted">확인 중...</p>
      </div>
    );
  }

  const known = new Set(STUDENT_PAGES.map((x) => x.path));
  const customPaths = [...new Set([...Object.keys(shutdown || {}).filter((p) => !known.has(p)), ...extra])];

  return (
    <div className="page fade-in">
      <AdminTopbar />
      <div className="section">
        <h1>페이지 관리</h1>
        <p className="muted" style={{ marginBottom: 16 }}>
          페이지를 잠시 내리면 학생이 그 페이지에 들어왔을 때 원래 화면 대신 아래에 쓴 문구만 보여요. 지우는 게 아니라서 &quot;켜기&quot;를 누르면 원래
          페이지가 그대로 다시 나와요. 페이지마다 따로 내리고 켤 수 있어요. 바꾸면 이미 그 페이지를 보고 있는 학생 화면에도 바로 반영돼요.
        </p>
        {message && <p className={message.startsWith("저장하지") || message.startsWith("timeout") || message.startsWith("불러오지") ? "error-text" : "muted"}>{message}</p>}
        {shutdown === null ? (
          <LoadingDots />
        ) : (
          <>
            {STUDENT_PAGES.map((pg) => (
              <PageRow
                key={pg.path + (shutdown[pg.path]?.at || "")}
                {...pg}
                entry={shutdown[pg.path]}
                busy={busy}
                onShutdown={shutdownPage}
                onActivate={activatePage}
              />
            ))}

            <h3 style={{ marginTop: 28 }}>다른 주소 (특정 수업·게임 하나만 등)</h3>
            <p className="muted" style={{ marginBottom: 8 }}>
              학생 화면 주소를 붙여 넣으세요. 예: 수업 하나만 내리려면 그 수업 링크(/lesson/…), 게임 하나만 내리려면 /games/… . 그 주소 아래 화면도 함께
              내려가요.
            </p>
            <form onSubmit={addPath} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <input type="text" value={newPath} onChange={(e) => setNewPath(e.target.value)} placeholder="/lesson/수업id 또는 전체 링크" />
              <button type="submit" className="btn btn-outline" style={{ flexShrink: 0 }} disabled={!newPath.trim()}>
                추가
              </button>
            </form>
            {customPaths.map((p) => (
              <PageRow
                key={p + (shutdown[p]?.at || "")}
                path={p}
                entry={shutdown[p]}
                busy={busy}
                onShutdown={shutdownPage}
                onActivate={activatePage}
                onRemove={(path) => setExtra((list) => list.filter((x) => x !== path))}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
