"use client";

import { useEffect, useState } from "react";

// Excalidraw 색 고르기와 같은 구성: 색상 표 → 고른 색의 명도 5단계 → 색 코드 입력.
// 색상은 Excalidraw가 쓰는 Open Color(MIT) 팔레트입니다.
export const COLOR_FAMILIES = [
  { name: "회색", shades: ["#f8f9fa", "#e9ecef", "#ced4da", "#868e96", "#343a40"] },
  { name: "갈색", shades: ["#f8f1ee", "#eaddd7", "#d2bab0", "#a18072", "#846358"] },
  { name: "빨강", shades: ["#fff5f5", "#ffc9c9", "#ff8787", "#fa5252", "#e03131"] },
  { name: "분홍", shades: ["#fff0f6", "#fcc2d7", "#f783ac", "#e64980", "#c2255c"] },
  { name: "자주", shades: ["#f8f0fc", "#eebefa", "#da77f2", "#be4bdb", "#9c36b5"] },
  { name: "보라", shades: ["#f3f0ff", "#d0bfff", "#9775fa", "#7950f2", "#6741d9"] },
  { name: "파랑", shades: ["#e7f5ff", "#a5d8ff", "#4dabf7", "#228be6", "#1971c2"] },
  { name: "청록", shades: ["#e3fafc", "#99e9f2", "#3bc9db", "#15aabf", "#0c8599"] },
  { name: "민트", shades: ["#e6fcf5", "#96f2d7", "#38d9a9", "#12b886", "#099268"] },
  { name: "초록", shades: ["#ebfbee", "#b2f2bb", "#69db7c", "#40c057", "#2f9e44"] },
  { name: "노랑", shades: ["#fff9db", "#ffec99", "#ffd43b", "#fab005", "#f08c00"] },
  { name: "주황", shades: ["#fff4e6", "#ffd8a8", "#ffa94d", "#fd7e14", "#e8590c"] },
];
const BLACK = "#1e1e1e";
const WHITE = "#ffffff";

function findFamily(color) {
  const c = (color || "").toLowerCase();
  return COLOR_FAMILIES.find((f) => f.shades.includes(c)) || null;
}

function normalizeHex(v) {
  let s = v.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) s = s.split("").map((ch) => ch + ch).join("");
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null;
}

// shadeIndex: 표에 보여 줄 기본 명도 (펜은 진한 색, 형광펜은 밝은 색)
export default function WhiteboardColorPicker({ color, onChange, shadeIndex }) {
  const [hex, setHex] = useState(color.replace(/^#/, ""));
  useEffect(() => setHex(color.replace(/^#/, "")), [color]);

  const family = findFamily(color);
  const grid = [BLACK, WHITE, ...COLOR_FAMILIES.map((f) => f.shades[shadeIndex])];
  const isSelected = (c) => {
    const lc = c.toLowerCase();
    if (lc === color.toLowerCase()) return true;
    const f = findFamily(c);
    return !!f && f === family && lc !== BLACK && lc !== WHITE;
  };

  return (
    <div className="wbx-picker" onPointerDown={(e) => e.stopPropagation()}>
      <div className="wbx-label">색</div>
      <div className="wbx-picker-grid">
        {grid.map((c) => (
          <button
            key={c}
            type="button"
            className={`wbx-swatch${isSelected(c) ? " active" : ""}`}
            style={{ background: c }}
            aria-label={c}
            onClick={() => onChange(c)}
          />
        ))}
      </div>

      <div className="wbx-label">명도</div>
      {family ? (
        <div className="wbx-picker-row">
          {family.shades.map((c) => (
            <button
              key={c}
              type="button"
              className={`wbx-swatch${c === color.toLowerCase() ? " active" : ""}`}
              style={{ background: c }}
              aria-label={c}
              onClick={() => onChange(c)}
            />
          ))}
        </div>
      ) : (
        <p className="wbx-picker-empty">표에 있는 색을 고르면 명도를 바꿀 수 있어요.</p>
      )}

      <div className="wbx-label">색 코드</div>
      <div className="wbx-hex">
        <span className="wbx-hex-preview" style={{ background: color }} />
        <span className="wbx-hex-hash">#</span>
        <input
          value={hex}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            setHex(e.target.value);
            // 입력 중에는 6자리가 다 채워졌을 때만 바로 적용 (3자리 줄임형은 입력을 마칠 때)
            const v = e.target.value.trim().replace(/^#/, "");
            if (v.length === 6) {
              const n = normalizeHex(v);
              if (n) onChange(n);
            }
          }}
          onBlur={() => {
            const n = normalizeHex(hex);
            if (n && n !== color.toLowerCase()) onChange(n);
            else setHex(color.replace(/^#/, ""));
          }}
        />
      </div>
    </div>
  );
}
