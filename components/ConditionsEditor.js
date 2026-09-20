export default function ConditionsEditor({
  conditions,
  onChange,
  placeholder = (i) => `조건 ${i + 1} (예: to를 반드시 포함하는 비교 표현으로 5단어 이내)`,
  addLabel = "+ 조건 추가",
}) {
  const safeConditions = conditions || [];

  function updateCondition(i, value) {
    const next = [...safeConditions];
    next[i] = value;
    onChange(next);
  }
  function addCondition() {
    onChange([...safeConditions, ""]);
  }
  function removeCondition(i) {
    onChange(safeConditions.filter((_, idx) => idx !== i));
  }

  return (
    <div>
      {safeConditions.map((c, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <input
            type="text"
            value={c}
            onChange={(e) => updateCondition(i, e.target.value)}
            placeholder={placeholder(i)}
          />
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => removeCondition(i)}
            style={{ flexShrink: 0 }}
          >
            삭제
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-outline" onClick={addCondition}>
        {addLabel}
      </button>
    </div>
  );
}
