import { PropsWithChildren } from "react";

// Shared page container with global background and typography
export function MainLayout({ children }: PropsWithChildren<unknown>) {
  return (
    <div
      style={{
        margin: "0 auto",
        padding: "2rem 1rem",
        textAlign: "center",
        fontFamily: "'Poppins', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
        minHeight: "100vh",
        background: "linear-gradient(135deg, #1a0033, #1c0435ff, #1a1a1aff)",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {children}
    </div>
  );
}
