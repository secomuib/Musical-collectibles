import { useCallback, useMemo } from "react";
import { NFTCollectionItem, PackType } from "../types";
import styles from "./PackOpeningModal.module.css";

type PackOpeningModalProps = {
  nft?: NFTCollectionItem | null;
  onClose: () => Promise<void> | void;
  packType?: PackType;
};

// Renders a modal for opening an NFT pack and revealing the contained NFT.
export function PackOpeningModal({ nft, onClose, packType = PackType.Standard }: PackOpeningModalProps) {
  const revealed = Boolean(nft);
  const isPremium = useMemo(() => packType === PackType.Premium, [packType]);

  const handleClose = useCallback(() => {
    if (!revealed) return;
    void onClose();
  }, [onClose, revealed]);

  return (
    <div className={styles.overlay}>
      <div className={styles.rays} />
      <div className={styles.sparkLayer} />
      <div className={styles.modal}>
        <div className={styles.header}>
          <span className={`${styles.badge} ${isPremium ? styles.badgePremium : ""}`}>
            {revealed
              ? `${isPremium ? "Premium" : "Standard"} mint complete`
              : isPremium
                ? "Opening premium pack"
                : "Opening pack"}
          </span>
          <h2 className={styles.title}>
            {revealed ? "You pulled a new collectible!" : "Summoning your NFT…"}
          </h2>
          <p className={styles.subtitle}>
            {revealed
              ? "Your EPIS have transformed into a brand new sound."
              : "We are verifying your EPIS and revealing your track."}
          </p>
        </div>

        <div className={styles.cardStage}>
          <div
            className={`${styles.cardWrapper} ${revealed ? styles.cardRevealed : styles.cardSealed} ${
              isPremium ? styles.premium : ""
            }`}
          >
            {revealed ? (
              <img
                src={nft?.image}
                alt={nft?.name ?? "New NFT"}
                className={styles.image}
              />
            ) : (
              <div className={styles.cardBack}>
                <span>Mystery Drop</span>
              </div>
            )}
            <div className={`${styles.cardGlow} ${isPremium ? styles.cardGlowPremium : ""}`} />
          </div>
        </div>

        <div className={styles.content}>
          {revealed ? (
            <>
              <p className={styles.details}>
                {nft?.name} · {nft?.album ?? "Unknown Album"}
              </p>
              <p className={styles.rarity}>
                Rarity: {nft?.rarity}
              </p>
            </>
          ) : (
            <div className={styles.progress}>
              <span className={styles.progressPulse} />
              <p>Minting on-chain… hang tight.</p>
            </div>
          )}
        </div>

        <button
          onClick={handleClose}
          className={styles.closeButton}
          disabled={!revealed}
        >
          {revealed ? "Add to collection" : "Minting…"}
        </button>
      </div>
    </div>
  );
}
