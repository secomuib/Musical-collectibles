import type { DisplayMetadata, SwapCancellationView } from "../../types";
import styles from "./SwapList.module.css";

type SwapCancellationModalProps = {
  cancellation: SwapCancellationView;
  onClose: () => void;
};

type TokenCardProps = {
  tokenId: string;
  meta?: DisplayMetadata;
  variant: "send" | "receive";
};

function TokenCard({ tokenId, meta, variant }: TokenCardProps) {
  const name = meta?.name ?? `Token ${tokenId}`;
  const album = meta?.album;
  const image = meta?.image;

  const cardClassName =
    variant === "send"
      ? `${styles.successTokenCard} ${styles.cancelTokenCard} ${styles.cancelTokenCardSend}`
      : `${styles.successTokenCard} ${styles.cancelTokenCard} ${styles.cancelTokenCardReceive}`;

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

export function SwapCancellationModal({ cancellation, onClose }: SwapCancellationModalProps) {
  const badgeText =
    cancellation.reason === "rejected"
      ? "Swap declined"
      : cancellation.reason === "autoDeclined"
        ? "Swap auto-declined"
        : "Swap cancelled";

  const titleText =
    cancellation.reason === "rejected"
      ? "Your proposal was declined"
      : cancellation.reason === "autoDeclined"
        ? "Proposal auto-declined"
        : "You cancelled this proposal";

  const subtitleText =
    cancellation.reason === "autoDeclined"
      ? "It conflicted with another swap. No NFTs moved."
      : "No NFTs moved. Here is what you offered and requested.";

  return (
    <div className={styles.successOverlay}>
      <div className={`${styles.successModal} ${styles.cancelModal}`}>
        <div className={styles.cancelSparkle} />
        <button
          type="button"
          onClick={onClose}
          className={`${styles.successClose} ${styles.cancelClose}`}
        >
          Close
        </button>
        <p className={`${styles.successBadge} ${styles.cancelBadge}`}>{badgeText}</p>
        <h3 className={`${styles.successTitle} ${styles.cancelTitle}`}>{titleText}</h3>
        <p className={`${styles.successSubtitle} ${styles.cancelSubtitle}`}>{subtitleText}</p>

        <div className={styles.successCardGrid}>
          <div className={`${styles.successCardSend} ${styles.cancelCardSend}`}>
            <p className={styles.successCardLabel}>You offered</p>
            <TokenCard tokenId={cancellation.proposerTokenId} meta={cancellation.proposerMeta} variant="send" />
          </div>
          <div className={`${styles.successCardReceive} ${styles.cancelCardReceive}`}>
            <p className={styles.successCardLabel}>You requested</p>
            <TokenCard tokenId={cancellation.offereeTokenId} meta={cancellation.offereeMeta} variant="receive" />
          </div>
        </div>
      </div>
    </div>
  );
}
