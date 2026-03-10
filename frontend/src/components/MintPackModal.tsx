import { useEffect, useMemo, useState } from "react";
import { PackType } from "../types";
import styles from "./MintPackModal.module.css";

type MintPackModalProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: (packType: PackType) => Promise<void> | void;
};

const PACKS: Array<{
  type: PackType;
  title: string;
  price: string;
  description: string;
  accent: "purple" | "gold";
  badge?: string;
  oddsHint: string;
  image: string;
}> = [
  {
    type: PackType.Standard,
    title: "Standard Pack",
    price: "10",
    description: "",
    accent: "purple",
    oddsHint: "Common 70%, Rare 20%, Epic 8%, Legendary 2%",
    image: "/standard.png",
  },
  {
    type: PackType.Premium,
    title: "Premium Pack",
    price: "30",
    description: "",
    accent: "gold",
    oddsHint: "Common 40%, Rare 30%, Epic 20%, Legendary 10%",
    image: "/premium.png",
  },
];

export function MintPackModal({ open, onClose, onConfirm }: MintPackModalProps) {
  const [selected, setSelected] = useState<PackType | null>(null);
  const [showInfo, setShowInfo] = useState(false);

  const selectedPack = useMemo(() => PACKS.find((p) => p.type === selected), [selected]);

  useEffect(() => {
    if (!open) {
      setSelected(null);
      setShowInfo(false);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className={styles.overlay}>
      <div className={styles.backdrop} onClick={onClose} />
      <div className={styles.modal}>
        <div className={styles.topControls}>
          <button
            type="button"
            className={styles.infoButton}
            onClick={() => setShowInfo((prev) => !prev)}
            aria-pressed={showInfo}
            aria-label="Pack info"
          >
            <span className={styles.infoIcon}>i</span>
          </button>
          <button type="button" className={styles.closeButton} onClick={onClose}>
            Close
          </button>
        </div>

        <div className={styles.header}>
          <h2 className={styles.title}>Mint a new collectible</h2>
          <p className={styles.subtitle}>Pick a pack to continue. No mint happens until you confirm.</p>
        </div>

        <div className={styles.packGrid}>
          {PACKS.map((pack) => {
            const isSelected = selected === pack.type;
            return (
              <div
                key={pack.title}
                className={styles.packCard}
              >
                {pack.badge && <span className={styles.valueBadge}>{pack.badge}</span>}
                <div className={styles.packInfo}>
                  <h3
                    className={`${styles.packTitle} ${
                      pack.accent === "purple" ? styles.purpleTitle : styles.goldTitle
                    }`}
                  >
                    {pack.title}
                  </h3>
                  {pack.description && <p className={styles.packDescription}>{pack.description}</p>}
                </div>
                <button
                  type="button"
                  className={`${styles.packSelect} ${isSelected ? styles.selected : ""}`}
                  onClick={() => setSelected(pack.type)}
                  aria-label={`Select ${pack.title}`}
                >
                  {showInfo && (
                    <div className={styles.infoPopup}>
                      <p className={styles.infoText}>
                        {pack.accent === "purple"
                          ? "Standard odds with the classic mint experience."
                          : "Higher odds for Rare, Epic, and Legendary drops."}
                      </p>
                      <ul className={styles.infoList}>
                        {(pack.accent === "purple"
                          ? [
                              { label: "Common", percent: "70%" },
                              { label: "Rare", percent: "20%" },
                              { label: "Epic", percent: "8%" },
                              { label: "Legendary", percent: "2%" },
                            ]
                          : [
                              { label: "Common", percent: "40%" },
                              { label: "Rare", percent: "30%" },
                              { label: "Epic", percent: "20%" },
                              { label: "Legendary", percent: "10%" },
                            ]
                        ).map((line) => (
                          <li key={line.label} className={`${styles.infoText} ${styles.infoItem}`}>
                            <span className={styles.infoLabel}>{line.label}</span>
                            <span
                              className={`${styles.infoPercent} ${
                                pack.accent === "purple" ? styles.infoPercentPurple : ""
                              }`}
                            >
                              {line.percent}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className={styles.packArtWrapper}>
                    <img src={pack.image} alt={pack.title} className={styles.packArt} />
                  </div>
                </button>
                <p
                  className={`${styles.packPrice} ${
                    pack.accent === "purple" ? styles.packPricePurple : styles.packPriceGold
                  }`}
                >
                  <span>{pack.price}</span>
                  <img src="/logo.png" alt="EPIS" className={styles.priceIcon} />
                </p>
              </div>
            );
          })}
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={selected === null}
            onClick={() => {
              if (selected === null) return;
              void onConfirm(selected);
            }}
          >
            {selectedPack ? `Mint ${selectedPack.title}` : "Choose a pack"}
          </button>
        </div>
      </div>
    </div>
  );
}
