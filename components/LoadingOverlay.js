export default function LoadingOverlay({ label, sublabel }) {
  return (
    <div className="loading-overlay">
      <div className="spinner" />
      {label && <p style={{ marginTop: 16, fontWeight: 500 }}>{label}</p>}
      {sublabel && <p className="muted" style={{ marginTop: 4 }}>{sublabel}</p>}
    </div>
  );
}
