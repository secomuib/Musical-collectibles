import { useEffect } from "react";
import { PackType, SelectedNFT } from "../types";
import styles from "./SelectedNFTModal.module.css";

type SelectedNFTModalProps = {
  nft: SelectedNFT | null;
  onClose: () => void;
  address: string;
  status: string;
  nftAddress: string;
  tokenAddress: string;
  txHash?: string;
  maxSupply?: number | null;
  onRefreshMaxSupply?: () => Promise<void> | void;
};

// Renders a modal displaying detailed information about a selected NFT.
export function SelectedNFTModal({
  nft,
  onClose,
  address,
  status,
  nftAddress,
  tokenAddress,
  txHash,
  maxSupply,
  onRefreshMaxSupply,
}: SelectedNFTModalProps) {
  if (!nft) return null;

  const statusHash = status.includes("Tx:") ? status.split("Tx: ")[1]?.trim() : "";
  const effectiveTx = nft.txHash || txHash || statusHash || "";
  const ownerLabel = nft.owner ?? address;
  const packLabel = nft.packType === PackType.Premium ? "Premium pack" : "Standard pack";
  const tokenRangeLabel =
    maxSupply && maxSupply > 0 ? `${nft.tokenId} / ${maxSupply.toLocaleString()}` : nft.tokenId;

  // Refresh max supply when the modal opens to stay in sync with contract changes.
  useEffect(() => {
    if (!nft || !onRefreshMaxSupply) return;
    void onRefreshMaxSupply();
  }, [nft, onRefreshMaxSupply]);

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.backgroundGradient} />

        <button
          onClick={onClose}
          className={styles.closeButton}
        >
          Close
        </button>

        <div className={styles.content}>
          <img
            src={nft.image}
            alt={nft.name}
            className={styles.image}
          />

          <div className={styles.details}>
            <div className={styles.header}>
              <h2 className={styles.title}>
                {nft.name}
              </h2>
              <p className={styles.album}>
                Album: {nft.album ?? "Unknown Album"}
              </p>
              <p className={styles.rarity}>
                Rarity: {nft.rarity}
              </p>
            </div>

            {nft.description && (
              <>
                <div className={styles.divider} />
                <p className={styles.description}>{nft.description}</p>
              </>
            )}

            <div className={`${styles.divider} ${styles.dividerThin}`} />

            <div className={styles.metadata}>
              <div className={styles.tagRow}>
                <span className={styles.tagLabel}>Pack source</span>
                <span className={styles.tagValue}>{packLabel}</span>
              </div>
              <p className={styles.metadataItem}>
                <strong>Token ID:</strong> {tokenRangeLabel}
              </p>
              <p className={styles.metadataItem}>
                <strong>NFT Contract:</strong> {nftAddress}
              </p>
              <p className={styles.metadataItem}>
                <strong>Token Contract (EPIS):</strong> {tokenAddress}
              </p>
              {ownerLabel && (
                <p className={styles.metadataItem}>
                  <strong>Owner:</strong> {ownerLabel}
                </p>
              )}
              <p className={styles.metadataItem}>
                <strong>Network:</strong>{" "}
                {window.ethereum?.chainId === "0x7a69"
                  ? "Local Hardhat"
                  : window.ethereum?.chainId === "0x5"
                  ? "Goerli Testnet"
                  : "Mainnet or Custom"}
              </p>
              {effectiveTx && (
                <p className={styles.metadataItem}>
                  <strong>Transaction:</strong>{" "}
                  <a
                    href={`https://etherscan.io/tx/${effectiveTx}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    View on Etherscan
                  </a>
                </p>
              )}
            </div>
          </div>
        </div>

        <div className={styles.footer} />

        <p className={styles.footerText}>
          Powered by <strong>MusicNFTs</strong> | Contract data provided by EPIS
        </p>
      </div>
    </div>
  );
}
