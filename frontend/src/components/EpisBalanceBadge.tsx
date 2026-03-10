import { PropsWithChildren } from "react";

// Small badge showing current EPIS balance
type EpisBalanceBadgeProps = {
  balance: string;
  connected: boolean;
};

// Renders a badge displaying the user's EPIS balance.
export function EpisBalanceBadge({ balance, connected }: EpisBalanceBadgeProps) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.55rem",
        background: "rgba(0,0,0,0.25)",
        border: "1px solid rgba(255,255,255,0.18)",
        borderRadius: "14px",
        padding: "0.55rem 1.1rem",
        boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
        color: "#8ef0ff",
        fontWeight: 600,
        letterSpacing: "0.03em",
      }}
    >
      <img
        src="/logo.png"
        alt="EPIS logo"
        style={{ width: 35, height: 35, objectFit: "contain" }}
      />
      <div style={{ textAlign: "left" }}>
        <div style={{ fontSize: "0.7rem", color: "#d8b4ff", textTransform: "uppercase", letterSpacing: "0.1em" }}>
          EPIS Balance
        </div>
        <div style={{ fontSize: "1rem" }}>
          {connected ? `${balance} EPIS` : "..................."}
        </div>
      </div>
    </div>
  );
}
