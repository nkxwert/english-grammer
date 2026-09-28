"use client";

import { Fragment } from "react";

// 표형 요약문 표기법 (한 줄이 한 행):
//   "항목명 | 내용 (A) ..."   -> 왼쪽 칸(항목명) | 오른쪽 칸(내용)
//   "제목만 있는 줄"          -> '|'가 없으면 표 전체 제목 줄
//   "> 이어지는 내용"         -> '>'로 시작하면 윗줄 칸 안에서 줄바꿈
// parts는 buildSummaryParts가 만든 text/blank 목록 그대로이고, 줄바꿈과 '|'는
// text 조각 안에 남아 있어서 여기서 다시 행/칸으로 나눕니다.
export function buildTableRows(parts) {
  const rows = [];
  let row = { label: [], content: [], inContent: false };

  const pushRow = () => {
    if (row.label.length || row.content.length) rows.push(row);
    row = { label: [], content: [], inContent: false };
  };

  (parts || []).forEach((part) => {
    if (part.type === "blank") {
      (row.inContent ? row.content : row.label).push(part);
      return;
    }
    const lines = String(part.value || "").split("\n");
    lines.forEach((line, li) => {
      let text = line;
      if (li > 0) {
        const trimmed = text.replace(/^\s+/, "");
        if (trimmed.startsWith(">")) {
          row.content.push({ type: "br" });
          text = trimmed.slice(1).replace(/^\s/, "");
        } else {
          pushRow();
        }
      }
      if (!row.inContent) {
        const idx = text.indexOf("|");
        if (idx !== -1) {
          const labelText = text.slice(0, idx).trim();
          if (labelText) row.label.push({ type: "text", value: labelText });
          row.inContent = true;
          text = text.slice(idx + 1).replace(/^\s/, "");
        }
      }
      if (text) (row.inContent ? row.content : row.label).push({ type: "text", value: text });
    });
  });
  pushRow();
  return rows;
}

function renderCell(cellParts, renderBlank) {
  return cellParts.map((p, i) => {
    if (p.type === "br") return <br key={i} />;
    if (p.type === "blank") return <Fragment key={p.id || i}>{renderBlank(p)}</Fragment>;
    return <span key={i}>{p.value}</span>;
  });
}

export default function SummaryTemplateView({ parts, layout, renderBlank }) {
  if (layout === "table") {
    const rows = buildTableRows(parts);
    return (
      <div style={{ overflowX: "auto" }}>
        <table className="exam-table">
          <tbody>
            {rows.map((r, i) =>
              r.content.length === 0 && !r.inContent ? (
                <tr key={i}>
                  <td colSpan={2} className="exam-table-title">
                    {renderCell(r.label, renderBlank)}
                  </td>
                </tr>
              ) : (
                <tr key={i}>
                  <td className="exam-table-label">{renderCell(r.label, renderBlank)}</td>
                  <td>{renderCell(r.content, renderBlank)}</td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <p style={{ lineHeight: 2.4, margin: 0, whiteSpace: "pre-wrap" }}>
      {(parts || []).map((part, i) =>
        part.type === "text" ? (
          <span key={i}>{part.value}</span>
        ) : (
          <Fragment key={part.id || i}>{renderBlank(part)}</Fragment>
        )
      )}
    </p>
  );
}
