import { useEffect } from "react";
import { NFTCollectionItem } from "../types";
import styles from "./FullCollectionModal.module.css";

type FullCollectionModalProps = {
  visible: boolean;
  onClose: () => void;
  address: string;
  uniqueCount: number;
  ownedConfigIndexes: Set<number>;
  collection: NFTCollectionItem[];
};

// Renders a modal displaying the full NFT collection.
export function FullCollectionModal({
  visible,
  onClose,
  address,
  uniqueCount,
  ownedConfigIndexes,
  collection,
}: FullCollectionModalProps) {
  if (!visible) return null;
  const completed = collection.length > 0 && uniqueCount >= collection.length;

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <button
          onClick={onClose}
          className={styles.closeButton}
        >
          Close
        </button>

        <h2 className={styles.title}>
          Full NFT Collection
        </h2>

        <p className={styles.subtitle}>
          Unlocked: <strong>{uniqueCount} / {collection.length}</strong>
        </p>

        {completed && (
          <div className={styles.completionBadge}>
            <div className={styles.completionBadgeInner}>
              Collection Completed
            </div>
          </div>
        )}

        {(["Legendary", "Epic", "Rare", "Common"] as Array<NFTCollectionItem["rarity"]>).map((rarity) => {
          const items = collection.filter((item) => item.rarity === rarity);
          if (items.length === 0) return null;
          const isCommon = rarity === "Common";
          const gridClassName = isCommon ? `${styles.rarityGrid} ${styles.rarityGridCommon}` : styles.rarityGrid;
          const titleColorClass = 
            rarity === "Legendary" ? styles.rarityTitleLegendary :
            rarity === "Epic" ? styles.rarityTitleEpic :
            rarity === "Rare" ? styles.rarityTitleRare :
            styles.rarityTitleCommon;

          return (
            <div key={rarity} className={styles.raritySection}>
              <h3 className={`${styles.rarityTitle} ${titleColorClass}`}>
                Rarity: {rarity}
              </h3>

              <div className={gridClassName}>
                {items.map((item) => {
                  const isOwned = ownedConfigIndexes.has(item.index);
                  const cardClassName = isOwned ? `${styles.nftCard} ${styles.nftCardOwned}` : `${styles.nftCard} ${styles.nftCardLocked}`;
                  
                  return (
                    <div key={item.index} className={cardClassName}>
                      <img
                        src={item.image}
                        alt={item.name}
                        className={styles.nftImage}
                      />
                      <h4 className={styles.nftName}>
                        {item.name}
                      </h4>
                      <p className={styles.nftAlbum}>
                        Album: {item.album ?? "Unknown Album"}
                      </p>
                      {!isOwned && (
                        <p className={styles.lockedLabel}>
                          Locked
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
