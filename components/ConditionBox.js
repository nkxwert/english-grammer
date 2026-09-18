export default function ConditionBox({ conditions, label = "조건" }) {
  if (!conditions || conditions.length === 0) return null;

  return (
    <div className="word-box">
      <span className="word-box-label">&lt; {label} &gt;</span>
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        {conditions.map((c, i) => (
          <li key={i} style={{ marginBottom: 4 }}>{c}</li>
        ))}
      </ul>
    </div>
  );
}
