import { useState } from "react";
import styles from "./RewardsModal.module.css";
import type { DailyRewardStatus, Rarity, RarityRewardStatus, SwapRewardStatus } from "../types";

type RewardsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onClaimDaily: () => Promise<void> | void;
  onClaimRarity: (rarityId: number, label: Rarity) => Promise<void> | void;
  daily: DailyRewardStatus;
  rarityRewards: RarityRewardStatus[];
  swapRewards: SwapRewardStatus;
};

function buildRarityDescription(entry: RarityRewardStatus) {
  if (entry.totalConfigs === 0) return "No drops in this rarity.";
  if (entry.claimed) return "Completed and already rewarded.";
  if (entry.ready) return "Ready: you own every drop in this rarity.";
  const missing = entry.totalConfigs - entry.ownedConfigs;
  return `Progress ${entry.ownedConfigs}/${entry.totalConfigs} · Missing ${missing}`;
}

export function RewardsModal({
  isOpen,
  onClose,
  onClaimDaily,
  onClaimRarity,
  daily,
  rarityRewards,
  swapRewards,
}: RewardsModalProps) {
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [claimingRarityId, setClaimingRarityId] = useState<number | null>(null);

  if (!isOpen) return null;

  return (
    <div className={styles.backdrop}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div className={styles.titleBlock}>
            <p className={styles.sectionTitle}>Rewards center</p>
            <h3 style={{ textAlign: "center", width: "100%" }}>Earn EPIS from your activity</h3>
          </div>
          <div className={styles.headerClose}>
            <button type="button" className={styles.closeButton} onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className={styles.section}>
          <p className={styles.sectionTitle}>Daily logging</p>
          <div className={styles.row}>
            <div>
              <p className={styles.rowTitle}>Daily login</p>
              <p className={styles.rowDesc}>Check in once per day to add a quick bonus.</p>
            </div>
            <div className={styles.amount}>10 EPIS</div>
            <div className={`${styles.status} ${daily.ready ? styles.ready : styles.locked}`}>
              {daily.ready ? "Ready" : `Cooldown: ${daily.cooldownLabel}`}
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.pillButton}
                disabled={!daily.ready || claimingDaily}
                onClick={async () => {
                  if (!daily.ready) return;
                  setClaimingDaily(true);
                  try {
                    await onClaimDaily();
                  } finally {
                    setClaimingDaily(false);
                  }
                }}
              >
                {claimingDaily ? "Claiming..." : "Claim"}
              </button>
            </div>
          </div>
        </div>

        <div className={styles.section}>
          <p className={styles.sectionTitle}>Full rarity bonuses</p>
          {rarityRewards.map((entry) => (
            <div className={styles.row} key={entry.rarityId}>
              <div>
                <p className={styles.rowTitle}>{entry.label} set</p>
                <p className={styles.rowDesc}>{buildRarityDescription(entry)}</p>
                <div className={styles.progressBar}>
                  <div className={styles.progressFill} style={{ width: `${entry.progress}%` }} />
                </div>
              </div>
              <div className={styles.amount}>{entry.amount} EPIS</div>
              <div
                className={`${styles.status} ${
                  entry.claimed ? styles.claimed : entry.ready ? styles.ready : styles.locked
                }`}
              >
                {entry.claimed
                  ? "Already rewarded"
                  : entry.ready
                    ? "Ready"
                    : `${entry.progress}% complete`}
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.pillButton}
                  disabled={!entry.ready || claimingRarityId === entry.rarityId}
                  onClick={async () => {
                    if (!entry.ready) return;
                    setClaimingRarityId(entry.rarityId);
                    try {
                      await onClaimRarity(entry.rarityId, entry.label);
                    } finally {
                      setClaimingRarityId(null);
                    }
                  }}
                >
                  {claimingRarityId === entry.rarityId ? "Claiming..." : "Claim"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className={styles.section}>
          <p className={styles.sectionTitle}>Swap activity</p>
          <div className={styles.row}>
            <div>
              <p className={styles.rowTitle}>Swap proposal</p>
              <p className={styles.rowDesc}>Earn 1 EPIS whenever you publish a swap proposal.</p>
            </div>
            <div className={styles.amount}>1 EPIS</div>
            <div
              className={`${styles.status} ${
                swapRewards.proposalsReady ? styles.ready : styles.locked
              }`}
            >
              {swapRewards.proposalsReady ? "Ready" : `Cooldown: ${swapRewards.proposalsCooldownLabel}`}
            </div>
            <div className={styles.actions}>
              <div className={styles.countPill}>
                {swapRewards.proposalsClaimed}/{swapRewards.proposalsLimit}
              </div>
            </div>
          </div>
          <div className={styles.row}>
            <div>
              <p className={styles.rowTitle}>Swap acceptance</p>
              <p className={styles.rowDesc}>Earn 3 EPIS when a swap is accepted by either side.</p>
            </div>
            <div className={styles.amount}>3 EPIS</div>
            <div
              className={`${styles.status} ${
                swapRewards.acceptancesReady ? styles.ready : styles.locked
              }`}
            >
              {swapRewards.acceptancesReady ? "Ready" : `Cooldown: ${swapRewards.acceptancesCooldownLabel}`}
            </div>
            <div className={styles.actions}>
              <div className={styles.countPill}>
                {swapRewards.acceptancesClaimed}/{swapRewards.acceptancesLimit}
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
