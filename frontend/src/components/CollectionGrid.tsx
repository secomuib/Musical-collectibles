import { OwnedNFT, SelectedNFT, type Rarity } from "../types";
import styles from "./CollectionGrid.module.css";

const rarityThemes: Record<
  Rarity,
  {
    cardBg: string;
    border: string;
    shadow: string;
    badgeBg: string;
    badgeColor: string;
    imageBorder: string;
    imageShadow: string;
    titleColor: string;
  }
> = {
  Common: {
    cardBg: "linear-gradient(180deg, rgba(32,18,48,0.95), rgba(14,6,22,0.9))",
    border: "rgba(170,160,230,0.4)",
    shadow: "0 12px 28px rgba(10,0,25,0.55)",
    badgeBg: "rgba(255,255,255,0.08)",
    badgeColor: "rgba(220,210,250,0.8)",
    imageBorder: "rgba(255,255,255,0.18)",
    imageShadow: "0 8px 18px rgba(0,0,0,0.6)",
    titleColor: "#f6efff",
  },
  Rare: {
    cardBg: "linear-gradient(180deg, rgba(18,38,68,0.95), rgba(8,18,38,0.9))",
    border: "rgba(86,173,255,0.6)",
    shadow: "0 14px 34px rgba(10,30,60,0.6)",
    badgeBg: "linear-gradient(135deg, rgba(96,180,255,0.4), rgba(42,120,255,0.45))",
    badgeColor: "#eaf6ff",
    imageBorder: "rgba(86,173,255,0.7)",
    imageShadow: "0 10px 24px rgba(20,60,110,0.55)",
    titleColor: "#e7f3ff",
  },
  Epic: {
    cardBg: "linear-gradient(180deg, rgba(52,16,60,0.95), rgba(26,6,40,0.92))",
    border: "rgba(224,104,255,0.65)",
    shadow: "0 16px 38px rgba(50,0,70,0.6)",
    badgeBg: "linear-gradient(135deg, rgba(222,109,255,0.4), rgba(140,70,255,0.55))",
    badgeColor: "#ffeaff",
    imageBorder: "rgba(222,109,255,0.75)",
    imageShadow: "0 12px 28px rgba(60,0,80,0.55)",
    titleColor: "#ffeaff",
  },
  Legendary: {
    cardBg: "linear-gradient(180deg, rgba(60,36,0,0.95), rgba(30,14,0,0.92))",
    border: "rgba(255,200,120,0.85)",
    shadow: "0 18px 40px rgba(80,40,0,0.7)",
    badgeBg: "linear-gradient(135deg, rgba(255,224,130,0.5), rgba(255,168,62,0.6))",
    badgeColor: "#fff5dc",
    imageBorder: "rgba(255,210,130,0.9)",
    imageShadow: "0 14px 32px rgba(110,55,0,0.65)",
    titleColor: "#fff3d9",
  },
};

type CollectionGridProps = {
  items: OwnedNFT[];
  loading: boolean;
  onSelect: (nft: SelectedNFT) => void;
  isWalletConnected?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;
};

// Renders a grid of NFT collectibles with rarity-based theming.
export function CollectionGrid({
  items,
  loading,
  onSelect,
  isWalletConnected = false,
  loadingMessage,
  emptyMessage,
}: CollectionGridProps) {
  const hasItems = items.length > 0;
  const effectiveLoadingMessage =
    loadingMessage ?? (isWalletConnected ? "Loading your NFTs..." : "Loading NFTs...");
  const effectiveEmptyMessage =
    emptyMessage ??
    (isWalletConnected
      ? "No NFTs yet. Mint one to start your collection!"
      : "Connect your wallet to see your collection.");

  return (
    <div className={styles.grid}>
      {hasItems &&
        items.map((item) => {
          const theme = rarityThemes[item.rarity as Rarity] ?? rarityThemes.Common;
          return (
            <div
              key={item.tokenId}
              onClick={() => onSelect(item)}
              className={styles.card}
              style={{
                background: theme.cardBg,
                border: `2px solid ${theme.border}`,
                boxShadow: theme.shadow,
              }}
            >
              <div className={styles.badgeWrapper}>
                <span
                  className={styles.badge}
                  style={{
                    background: theme.badgeBg,
                    color: theme.badgeColor,
                  }}
                >
                  {item.rarity}
                </span>
              </div>
              <div
                className={styles.imageFrame}
                style={{
                  border: `2px solid ${theme.imageBorder}`,
                  boxShadow: theme.imageShadow,
                }}
              >
                <img
                  src={item.image}
                  alt={item.name}
                  className={styles.image}
                />
              </div>
              <h3
                className={styles.title}
                style={{
                  color: theme.titleColor,
                }}
              >
                {item.name}
              </h3>
              <p className={styles.album}>
                Album: {item.album ?? "Unknown Album"}
              </p>
            </div>
          );
        })}

      <span
        className={styles.srOnly}
        aria-live={loading ? "polite" : "off"}
      >
        {loading ? effectiveLoadingMessage : ""}
      </span>

      {!loading && !hasItems && (
        <p className={styles.message}>
          {effectiveEmptyMessage}
        </p>
      )}
    </div>
  );
}
