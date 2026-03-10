import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./InfoPanel.module.css";

const STORAGE_KEY = "infoPanelHidden";

type InfoPanelProps = {
  username?: string | null;
};

// Renders an informational panel about the MusicNFTs platform.
export function InfoPanel({ username }: InfoPanelProps) {
  const [showInfo, setShowInfo] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return localStorage.getItem(STORAGE_KEY) !== "true";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const hidden = localStorage.getItem(STORAGE_KEY);
      if (hidden === "true") setShowInfo(false);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleHide = useCallback(() => {
    setShowInfo(false);
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, "true");
    } catch {
      // ignore storage errors
    }
  }, []);

  const heading = useMemo(
    () => (username ? `Welcome back, ${username}` : "Welcome to MusicNFTs"),
    [username],
  );

  if (!showInfo) return null;

  return (
    <div className={styles.panel}>
      <button
        onClick={handleHide}
        className={styles.closeButton}
        type="button"
      >
        Close
      </button>

      <h2
        style={{
          fontSize: "1.2rem",
          color: "#c191ff",
          marginBottom: "0.7rem",
          fontWeight: 600,
          letterSpacing: "0.5px",
          fontFamily: "inherit",
          lineHeight: 1.2,
        }}
      >
        {heading}
      </h2>

      <p style={{ marginBottom: "1rem", fontSize: "1rem" }}>
        Collect <strong>unique music artist NFTs</strong> with <strong>EPIS</strong>. Each drop is an artist + album and
        comes in Common, Rare, Epic, or Legendary.
      </p>

      <p style={{ marginBottom: "1rem", fontSize: "1rem" }}>
        Hit <strong>Open Pack</strong> to mint. Choose <strong>Standard (10 EPIS)</strong> or
        <strong> Premium (30 EPIS)</strong> and get a randomized NFT instantly.
      </p>

      <p style={{ color: "#bbaaff", fontSize: "0.9rem", marginTop: "1rem" }}>
        Tip: Earn EPIS from rewards, open your pack, then browse your collection and rarities below.
      </p>
    </div>
  );
}
