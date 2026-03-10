import styles from "./WalletStatusCard.module.css";

type WalletStatusCardProps = {
  subtitle: string;
  title: string;
  status?: string | null;
  tone?: "warning" | "info";
  showEditButton?: boolean;
  onEdit?: () => void;
  editLabel?: string;
};

// Displays the active wallet label along with contextual success/warning messaging.
export function WalletStatusCard({
  subtitle,
  title,
  status,
  tone = "info",
  showEditButton,
  onEdit,
  editLabel,
}: WalletStatusCardProps) {
  const statusText = status?.trim();
  const toneClass = tone === "warning" ? styles.statusWarning : styles.statusInfo;
  const editButtonLabel = editLabel ?? "Change username";

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div className={styles.subtitleRow}>
          <span className={styles.subtitleLabel}>{subtitle}</span>
          {showEditButton && (
            <button
              type="button"
              className={styles.editButton}
              onClick={onEdit}
              aria-label={editButtonLabel}
              title={editButtonLabel}
            />
          )}
        </div>
        <h2 className={styles.title}>{title}</h2>
      </div>

      {statusText && (
        <div className={`${styles.status} ${toneClass}`}>
          {statusText}
        </div>
      )}
    </div>
  );
}
