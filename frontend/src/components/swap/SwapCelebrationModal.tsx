import type { DisplayMetadata, SwapCelebrationView } from "../../types";
import styles from "./SwapList.module.css";

type SwapCelebrationModalProps = {
  celebration: SwapCelebrationView;
  onClose: () => void;
};

type SuccessTokenCardProps = {
  tokenId: string;
  meta?: DisplayMetadata;
  variant: "send" | "receive";
};

function SuccessTokenCard({ tokenId, meta, variant }: SuccessTokenCardProps) {
  const name = meta?.name ?? `Token ${tokenId}`;
  const album = meta?.album;
  const image = meta?.image;

  const cardClassName =
    variant === "send"
      ? `${styles.successTokenCard} ${styles.successTokenCardSend}`
      : `${styles.successTokenCard} ${styles.successTokenCardReceive}`;

  return (
    <div className={cardClassName}>
      <div
        className={styles.successTokenImage}
        style={{
          backgroundImage: image ? `url(${image})` : undefined,
        }}
      />
      <div>
        <p className={styles.successTokenTitle}>
          #{tokenId} · {name}
        </p>
        {album && (
          <p className={styles.successTokenAlbum}>
            {album}
          </p>
        )}
      </div>
    </div>
  );
}

export function SwapCelebrationModal({ celebration, onClose }: SwapCelebrationModalProps) {
  const isProposer = celebration.viewerRole === "proposer";
  const sendTokenId = isProposer ? celebration.proposerTokenId : celebration.offereeTokenId;
  const sendMeta = isProposer ? celebration.proposerMeta : celebration.offereeMeta;
  const receiveTokenId = isProposer ? celebration.offereeTokenId : celebration.proposerTokenId;
  const receiveMeta = isProposer ? celebration.offereeMeta : celebration.proposerMeta;

  const title = isProposer ? "Your swap was accepted!" : "Your trade is live!";

  return (
    <div className={styles.successOverlay}>
      <div className={styles.successModal}>
        <div className={styles.successSparkle} />
        <button
          type="button"
          onClick={onClose}
          className={styles.successClose}
        >
          Close
        </button>
        <p className={styles.successBadge}>Swap completed</p>
        <h3 className={styles.successTitle}>{title}</h3>
        <p className={styles.successSubtitle}>Here is what just moved between wallets.</p>

        <div className={styles.successCardGrid}>
          <div className={styles.successCardSend}>
            <p className={styles.successCardLabel}>You sent</p>
            <SuccessTokenCard tokenId={sendTokenId} meta={sendMeta} variant="send" />
          </div>
          <div className={styles.successCardReceive}>
            <p className={styles.successCardLabel}>You received</p>
            <SuccessTokenCard tokenId={receiveTokenId} meta={receiveMeta} variant="receive" />
          </div>
        </div>
      </div>
    </div>
  );
}
