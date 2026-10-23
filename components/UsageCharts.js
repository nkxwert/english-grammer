"use client";

import Link from "next/link";

// 관리자 "사용 현황" 그래프들. 막대는 모두 한 가지 색(지금 시험의 강조색), 숫자·글씨는 본문 색.

export function StatTiles({ items }) {
  return (
    <div className="uc-tiles">
      {items.map((t) => (
        <div key={t.label} className="uc-tile">
          <div className="uc-tile-value">{t.value}</div>
          <div className="uc-tile-label">{t.label}</div>
          {t.note && <div className="uc-tile-note">{t.note}</div>}
        </div>
      ))}
    </div>
  );
}

// 날짜별 세로 막대 (마우스를 올리거나 누르면 날짜·값 표시)
export function DayColumns({ title, days, unit }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const total = days.reduce((a, d) => a + d.value, 0);
  const every = days.length > 45 ? 14 : days.length > 20 ? 7 : days.length > 10 ? 2 : 1;
  return (
    <div className="card uc-card">
      <div className="uc-card-head">
        <h3>{title}</h3>
        <span className="muted">
          합계 {total.toLocaleString()}
          {unit}
        </span>
      </div>
      <div className="uc-cols" role="img" aria-label={`${title}: 날짜별 막대그래프`}>
        <span className="uc-cols-max">{max.toLocaleString()}</span>
        {days.map((d, i) => (
          <div key={d.key} className="uc-col" tabIndex={0}>
            <div className="uc-col-bar-wrap">
              <div className={`uc-col-bar${d.value === 0 ? " zero" : ""}`} style={{ height: `${(d.value / max) * 100}%` }} />
            </div>
            <div className="uc-col-x">{i % every === 0 || i === days.length - 1 ? d.short : ""}</div>
            <div className="uc-tip">
              {d.label}
              <b>
                {d.value.toLocaleString()}
                {unit}
              </b>
            </div>
          </div>
        ))}
      </div>
      <details className="uc-table">
        <summary>표로 보기</summary>
        <table>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.key}>
                <td>{d.label}</td>
                <td>
                  {d.value.toLocaleString()}
                  {unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

// 가로 막대 순위 (rows: { key, label, value, sub, href })
export function RankBars({ title, rows, unit, empty, limit = 10, note }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const shown = rows.slice(0, limit);
  return (
    <div className="card uc-card">
      <div className="uc-card-head">
        <h3>{title}</h3>
        {note && <span className="muted">{note}</span>}
      </div>
      {shown.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <div className="uc-rank">
          {shown.map((r, i) => {
            const inner = (
              <>
                <span className="uc-rank-no">{i + 1}</span>
                <span className="uc-rank-main">
                  <span className="uc-rank-label">{r.label}</span>
                  <span className="uc-rank-bar">
                    <i style={{ width: `${(r.value / max) * 100}%` }} />
                  </span>
                  {r.sub && <span className="uc-rank-sub">{r.sub}</span>}
                </span>
                <span className="uc-rank-value">
                  {r.value.toLocaleString()}
                  {unit}
                </span>
              </>
            );
            return r.href ? (
              <Link key={r.key} href={r.href} className="uc-rank-row link">
                {inner}
              </Link>
            ) : (
              <div key={r.key} className="uc-rank-row">
                {inner}
              </div>
            );
          })}
          {rows.length > limit && <p className="muted" style={{ margin: "8px 0 0" }}>외 {rows.length - limit}개</p>}
        </div>
      )}
    </div>
  );
}

// 유형별 정답률 (rows: { key, label, correct, total })
export function RateBars({ title, rows }) {
  const has = rows.filter((r) => r.total > 0);
  return (
    <div className="card uc-card">
      <div className="uc-card-head">
        <h3>{title}</h3>
      </div>
      {has.length === 0 ? (
        <p className="muted">아직 채점 기록이 없어요.</p>
      ) : (
        <div className="uc-rank">
          {has.map((r) => {
            const pct = Math.round((r.correct / r.total) * 100);
            return (
              <div key={r.key} className="uc-rank-row">
                <span className="uc-rank-main">
                  <span className="uc-rank-label">{r.label}</span>
                  <span className="uc-rank-bar">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                  <span className="uc-rank-sub">
                    {r.correct.toLocaleString()} / {r.total.toLocaleString()}문제 정답
                  </span>
                </span>
                <span className="uc-rank-value">{pct}%</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
