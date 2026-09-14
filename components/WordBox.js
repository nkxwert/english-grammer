export default function WordBox({ words, label = "보기" }) {
  return (
    <div className="word-box">
      <span className="word-box-label">{label}</span>
      <div className="word-box-words">
        {words.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
    </div>
  );
}
