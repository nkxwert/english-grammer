export default function NotFoundDisplay({ reason }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "60vh",
        textAlign: "center",
        padding: 24,
      }}
    >
      <img
        src="/404-friend.png"
        alt="404"
        style={{ maxWidth: 280, width: "100%", height: "auto" }}
      />
      {reason && (
        <p className="muted" style={{ marginTop: 20 }}>
          {reason}
        </p>
      )}
    </div>
  );
}
