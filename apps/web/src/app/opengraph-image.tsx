import { ImageResponse } from "next/og";

export const alt = "VIORA — AI Fitness & Health Intelligence";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  const pills = [
    "Adaptive TDEE",
    "Food Photo Vision",
    "7-Day Meal Planner",
    "e1RM Analytics",
    "Explainable AI Coach",
  ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #090d16 0%, #0f172a 60%, #0b1929 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "58px",
              height: "58px",
              borderRadius: "14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "linear-gradient(135deg, rgba(16,185,129,0.22), rgba(6,182,212,0.22))",
              border: "2px solid rgba(16,185,129,0.55)",
              fontSize: "30px",
              fontWeight: 700,
              color: "#34d399",
            }}
          >
            V
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "2px" }}>
              VIORA
            </span>
            <span style={{ fontSize: "14px", color: "#94a3b8", letterSpacing: "3px" }}>
              DETERMINISTIC MATH &middot; EXPLAINABLE AI
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "58px",
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-1.5px",
            }}
          >
            <span>Your body produces the data.</span>
            <span style={{ color: "#10b981" }}>VIORA finds what works.</span>
          </div>
          <span style={{ fontSize: "22px", color: "#cbd5e1", maxWidth: "900px" }}>
            Confidence-aware nutrition, weekly meal planning, progressive workouts, analytics, and private data ownership.
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
          {pills.map((label) => (
            <div
              key={label}
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "999px",
                background: "rgba(15, 23, 42, 0.85)",
                border: "1px solid rgba(51, 65, 85, 0.9)",
                color: "#e2e8f0",
                fontSize: "16px",
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
