import { ActionButton } from "../types";

// Horizontal list of primary actions (connect, rewards, mint, swap)
type ActionButtonsBarProps = {
  buttons: ActionButton[];
};

// Renders a horizontal bar of action buttons with styles and optional badges.
export function ActionButtonsBar({ buttons }: ActionButtonsBarProps) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "18px",
        marginBottom: "2rem",
      }}
    >
      {buttons.map((btn) => (
        <button
          key={btn.label}
          onClick={() => {
            if (btn.disabled) return;
            void btn.onClick();
          }}
          style={{
            position: "relative",
            background: `linear-gradient(135deg, ${btn.color}, rgba(255,255,255,0.2))`,
            border: "1px solid rgba(255,255,255,0.18)",
            borderRadius: "14px",
            padding: "0.95rem 2.4rem",
            color: "#fff",
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            fontSize: "0.92rem",
            cursor: btn.disabled ? "not-allowed" : "pointer",
            transition: "all 0.25s ease",
            boxShadow: "0 14px 28px rgba(0,0,0,0.35)",
            backdropFilter: "blur(6px)",
            opacity: btn.disabled ? 0.55 : 1,
            filter: btn.disabled ? "grayscale(0.2)" : undefined,
          }}
          onMouseEnter={(e) => {
            if (btn.disabled) return;
            (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-3px) scale(1.03)";
            (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 18px 36px rgba(0,0,0,0.4)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.transform = "translateY(0) scale(1)";
            (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 14px 28px rgba(0,0,0,0.35)";
          }}
        >
          {btn.badgeCount && btn.badgeCount > 0 ? (
            <span
              style={{
                position: "absolute",
                top: "-8px",
                right: "-6px",
                minWidth: "22px",
                height: "22px",
                padding: "0 0.4rem",
                background: "#ff5252",
                borderRadius: "999px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fff",
                fontSize: "0.75rem",
                fontWeight: 700,
                boxShadow: "0 4px 10px rgba(0,0,0,0.35)",
              }}
            >
              {btn.badgeCount > 99 ? "99+" : btn.badgeCount}
            </span>
          ) : null}
          {btn.label}
        </button>
      ))}
    </div>
  );
}
