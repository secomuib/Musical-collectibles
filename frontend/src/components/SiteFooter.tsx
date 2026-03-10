// Small footer with contact info
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer
      style={{
        marginTop: "auto",
        padding: "1.8rem 0 0.8rem",
        borderTop: "1px solid rgba(255,255,255,0.12)",
        color: "#c9b6ff",
        fontSize: "0.85rem",
      }}
    >
      <p style={{ margin: "0 0 0.4rem 0", letterSpacing: "0.04em" }}>
        © {year} MusicNFTs. Crafted for music lovers and digital collectors.
      </p>
      <p style={{ margin: 0, color: "#a48bff", fontSize: "0.78rem" }}>
        Need help? Contact{" "}
        <a
          href="mailto:support@musicnfts.com"
          style={{ color: "#8ef0ff", textDecoration: "underline" }}
        >
          support@musicnfts.com
        </a>
      </p>
    </footer>
  );
}
