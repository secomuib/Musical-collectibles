import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { resolveIpfsUri } from "../../lib/ipfs";
import type { Attribute, DisplayMetadata, Rarity } from "../../types";
import styles from "./SwapHistoryModal.module.css";

type SwapHistoryModalProps = {
  isOpen: boolean;
  onClose: () => void;
  userAddress?: string | null;
  swapContract: ethers.Contract | null;
  nftContract: ethers.Contract | null;
  swapAddress?: string;
  resolveUsername?: (address?: string | null) => string | null;
  fetchUsername?: (address: string) => Promise<string | null>;
};

type HistoryToken = {
  tokenId: string;
  name: string;
  image?: string;
  rarity?: string;
};

type SwapHistoryEntry = {
  id: number;
  proposer: string;
  proposerTokenId: string;
  proposerToken: HistoryToken;
  offeree: string;
  offereeTokenId: string;
  offereeToken: HistoryToken;
  status: "accepted" | "rejected";
  timestamp?: number;
};

const RARITY_MAP: Record<number, Rarity> = {
  0: "Common",
  1: "Rare",
  2: "Epic",
  3: "Legendary",
};

const ACCEPTED_TOPIC = ethers.id("ProposalAccepted(uint256)");
const REJECTED_TOPIC = ethers.id("ProposalRejected(uint256)");

function shorten(addr?: string | null) {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function normalizeAddress(value?: string | null) {
  return value ? value.toLowerCase() : "";
}

function normalizeAttributes(value: unknown): Attribute[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      const trait = typeof entry?.trait_type === "string" ? entry.trait_type : undefined;
      const attrValue =
        typeof entry?.value === "string" || typeof entry?.value === "number" ? entry.value : undefined;
      if (!trait || attrValue === undefined) return null;
      return { trait_type: trait, value: attrValue };
    })
    .filter((entry): entry is Attribute => Boolean(entry));
}

function findAttributeValue(attributes: Attribute[], trait: string): string | undefined {
  const target = attributes.find((attr) => attr.trait_type.toLowerCase() === trait.toLowerCase());
  if (!target) return undefined;
  return String(target.value);
}

function getProvider(contract: ethers.Contract | null): ethers.Provider | null {
  if (!contract) return null;
  const runner = contract.runner as any;
  if (runner) {
    if (runner.provider) return runner.provider as ethers.Provider;
    if (typeof runner.getProvider === "function") {
      const provider = runner.getProvider();
      if (provider) return provider as ethers.Provider;
    }
  }
  if ((contract as any)?.provider) {
    return (contract as any).provider as ethers.Provider;
  }
  return null;
}

async function resolveSwapAddress(contract: ethers.Contract | null, fallback?: string): Promise<string | null> {
  if (fallback && ethers.isAddress(fallback)) return ethers.getAddress(fallback);
  if (!contract) return null;
  if (typeof contract.getAddress === "function") {
    try {
      return await contract.getAddress();
    } catch (err) {
      console.warn("Failed to read swap contract address via getAddress()", err);
    }
  }
  const target = (contract as any)?.target ?? (contract as any)?.address;
  return target && ethers.isAddress(target) ? ethers.getAddress(target) : null;
}

async function fetchTokenPreview(tokenId: string, nftContract: ethers.Contract | null): Promise<HistoryToken> {
  const fallback: HistoryToken = { tokenId, name: `Token #${tokenId}` };
  if (!nftContract) return fallback;

  try {
    const tokenIdBn = BigInt(tokenId);
    const [tokenUri, config] = await Promise.all([
      nftContract.tokenURI(tokenIdBn),
      nftContract.tokenConfig(tokenIdBn).catch(() => null),
    ]);

    let metadata: DisplayMetadata | null = null;
    if (tokenUri) {
      const resolved = resolveIpfsUri(tokenUri);
      const response = await fetch(resolved, { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        const attributes = normalizeAttributes(data?.attributes);
        const image = resolveIpfsUri(typeof data?.image === "string" ? data.image : undefined);
        metadata = {
          name:
            typeof data?.name === "string" && data.name.trim().length > 0 ? data.name : `Token #${tokenId}`,
          description: typeof data?.description === "string" ? data.description : undefined,
          image,
          attributes,
        };
      }
    }

    const rarityFromConfig = config ? RARITY_MAP[Number(config.rarity)] : undefined;
    const rarityFromMetadata = metadata ? findAttributeValue(metadata.attributes, "rarity") : undefined;

    return {
      tokenId,
      name: metadata?.name ?? fallback.name,
      image: metadata?.image ?? fallback.image,
      rarity: rarityFromMetadata ?? rarityFromConfig,
    };
  } catch (err) {
    console.warn(`Failed to load metadata for token ${tokenId}`, err);
    return fallback;
  }
}

async function collectStatuses(
  ids: number[],
  provider: ethers.Provider,
  swapAddr: string,
): Promise<Map<number, { status: "accepted" | "rejected"; blockNumber?: number; timestamp?: number }>> {
  const statuses = new Map<number, { status: "accepted" | "rejected"; blockNumber?: number; timestamp?: number }>();
  if (ids.length === 0) return statuses;

  const idTopics = ids.map((id) => ethers.zeroPadValue(ethers.toBeHex(id), 32));
  const logs = await provider.getLogs({
    address: swapAddr,
    topics: [[ACCEPTED_TOPIC, REJECTED_TOPIC], idTopics],
    fromBlock: 0,
    toBlock: "latest",
  });

  const blockNumbers = new Set<number>();
  logs.forEach((log) => {
    const proposalId = Number(ethers.getBigInt(log.topics[1]));
    const status: "accepted" | "rejected" = log.topics[0] === ACCEPTED_TOPIC ? "accepted" : "rejected";
    const blockNumber = Number(log.blockNumber);
    statuses.set(proposalId, { status, blockNumber });
    blockNumbers.add(blockNumber);
  });

  if (blockNumbers.size > 0) {
    const blockEntries = await Promise.all(
      Array.from(blockNumbers).map(async (blockNumber) => {
        const block = await provider.getBlock(blockNumber);
        return [blockNumber, block?.timestamp ? Number(block.timestamp) * 1000 : undefined] as const;
      }),
    );
    const blockTimeMap = new Map<number, number | undefined>(blockEntries);
    statuses.forEach((value, key) => {
      const timestamp = value.blockNumber ? blockTimeMap.get(value.blockNumber) : undefined;
      statuses.set(key, { ...value, timestamp });
    });
  }

  return statuses;
}

export function SwapHistoryModal({
  isOpen,
  onClose,
  userAddress,
  swapContract,
  nftContract,
  swapAddress,
  resolveUsername,
  fetchUsername,
}: SwapHistoryModalProps) {
  const [entries, setEntries] = useState<SwapHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 5;
  const normalizedUser = useMemo(() => normalizeAddress(userAddress), [userAddress]);

  const buildHistory = useCallback(async (): Promise<SwapHistoryEntry[]> => {
    if (!userAddress || !ethers.isAddress(userAddress)) {
      throw new Error("Connect your wallet to see your swap history.");
    }
    if (!swapContract || !nftContract) {
      throw new Error("Swap contracts are unavailable right now.");
    }

    const provider =
      getProvider(swapContract) ??
      getProvider(nftContract) ??
      (swapContract.runner as any)?.provider ??
      (nftContract.runner as any)?.provider;
    if (!provider) {
      throw new Error("Unable to read on-chain history. Check your wallet connection.");
    }

    const swapAddr = await resolveSwapAddress(swapContract, swapAddress);
    if (!swapAddr) {
      throw new Error("Swap contract address unavailable.");
    }

    const [createdRaw, receivedRaw] = await swapContract.getProposalsByUser(userAddress);
    const ids = [...createdRaw, ...receivedRaw].map((id: any) => Number(id));
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) return [];

    const statusMap = await collectStatuses(uniqueIds, provider, swapAddr);

    const historyEntries = await Promise.all(
      uniqueIds.map(async (id) => {
        const statusInfo = statusMap.get(id);
        if (!statusInfo) return null;

        const proposal = await swapContract.proposals(BigInt(id));
        const proposer: string = proposal.proposer;
        const proposerTokenId: string =
          typeof proposal.proposerTokenId === "bigint"
            ? proposal.proposerTokenId.toString()
            : String(proposal.proposerTokenId ?? "");
        const offeree: string = proposal.offeree;
        const offereeTokenId: string =
          typeof proposal.offereeTokenId === "bigint"
            ? proposal.offereeTokenId.toString()
            : String(proposal.offereeTokenId ?? "");

        const [proposerToken, offereeToken] = await Promise.all([
          fetchTokenPreview(proposerTokenId, nftContract),
          fetchTokenPreview(offereeTokenId, nftContract),
        ]);

        return {
          id,
          proposer,
          proposerTokenId,
          proposerToken,
          offeree,
          offereeTokenId,
          offereeToken,
          status: statusInfo.status,
          timestamp: statusInfo.timestamp,
        } satisfies SwapHistoryEntry;
      }),
    );

    return historyEntries
      .filter((entry): entry is SwapHistoryEntry => Boolean(entry))
      .sort((a, b) => b.id - a.id);
  }, [userAddress, swapContract, nftContract, swapAddress]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const history = await buildHistory();
        if (cancelled) return;
        setEntries(history);
      } catch (err: any) {
        if (cancelled) return;
        const message = err?.message ?? "We could not load your swap history.";
        setEntries([]);
        setError(message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, buildHistory, refreshNonce]);

  useEffect(() => {
    if (!fetchUsername || !isOpen) return;
    const addresses = new Set<string>();
    entries.forEach((entry) => {
      if (ethers.isAddress(entry.proposer)) addresses.add(entry.proposer);
      if (ethers.isAddress(entry.offeree)) addresses.add(entry.offeree);
    });
    addresses.forEach((addr) => {
      void fetchUsername(addr);
    });
  }, [entries, fetchUsername, isOpen]);

  useEffect(() => {
    setPage(0);
  }, [entries]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.content}>
          <button type="button" onClick={onClose} className={styles.closeButton}>
            Close
          </button>
          <button
            type="button"
            onClick={() => setRefreshNonce((value) => value + 1)}
            className={styles.refreshButton}
            disabled={loading}
          >
            <span
              className={`${styles.refreshSpinner} ${loading ? styles.refreshSpinnerActive : ""}`}
              aria-label="Refresh"
            />
          </button>

          <div className={styles.header}>
            <p className={styles.title}>Swap history</p>
            <p className={styles.subtitle}>
              View every swap you proposed or received that ended in an acceptance or rejection.
            </p>
          </div>

          {loading && (
            <div className={styles.statusRow}>
              <span className={styles.spinner} aria-hidden="true" />
              <span>Loading your swap history…</span>
            </div>
          )}

          {error && <p className={styles.error}>{error}</p>}

          {!error && entries.length === 0 && !loading && (
            <div className={styles.empty}>No accepted or rejected swaps yet. Complete a swap to see it here.</div>
          )}

          <div className={styles.entries}>
            {entries.slice(page * pageSize, page * pageSize + pageSize).map((entry) => {
              const role = entry.proposer.toLowerCase() === normalizedUser ? "proposer" : "offeree";
              const proposerName = resolveUsername?.(entry.proposer) ?? shorten(entry.proposer);
              const offereeName = resolveUsername?.(entry.offeree) ?? shorten(entry.offeree);

              const proposerRoleLabel = role === "proposer" ? "Proposer · You" : `Proposer · ${proposerName}`;
              const offereeRoleLabel =
                role === "offeree" ? "Offeree · You" : `Offeree · ${offereeName}`;

              return (
                <div
                  key={entry.id}
                  className={`${styles.entryCard} ${
                    role === "proposer" ? styles.entryAccentProposer : styles.entryAccentOfferee
                  }`}
                >
                  <div className={styles.entryHeader}>
                    <p className={styles.entryTitle}>Proposal #{entry.id}</p>
                    <div className={styles.entryHeaderRight}>
                      {entry.timestamp && (
                        <span className={styles.timestamp}>
                          {new Date(entry.timestamp).toLocaleString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                      )}
                      <span
                        className={`${styles.statusBadge} ${
                          entry.status === "accepted" ? styles.statusAccepted : styles.statusRejected
                        }`}
                      >
                        {entry.status === "accepted" ? "Accepted" : "Rejected"}
                      </span>
                    </div>
                  </div>

                  <div className={styles.nftGrid}>
                    <div className={styles.nftCard}>
                      <span
                        className={`${styles.nftRole} ${styles.roleProposer} ${
                          role === "proposer" ? styles.roleYou : ""
                        }`}
                      >
                        {proposerRoleLabel}
                      </span>
                      <div
                        className={styles.nftImage}
                        style={
                          entry.proposerToken.image
                            ? { backgroundImage: `url(${entry.proposerToken.image})` }
                            : undefined
                        }
                      >
                        {!entry.proposerToken.image && <span>Image unavailable</span>}
                      </div>
                      <p className={styles.nftName}>{entry.proposerToken.name}</p>
                      {entry.proposerToken.rarity && (
                        <span className={styles.rarity}>{entry.proposerToken.rarity}</span>
                      )}
                      <p className={styles.tokenIds}>Token #{entry.proposerTokenId}</p>
                      {/* Name shown in role header only */}
                    </div>

                    <div className={styles.nftCard}>
                      <span
                        className={`${styles.nftRole} ${styles.roleOfferee} ${
                          role === "offeree" ? styles.roleYou : ""
                        }`}
                      >
                        {offereeRoleLabel}
                      </span>
                      <div
                        className={styles.nftImage}
                        style={
                          entry.offereeToken.image ? { backgroundImage: `url(${entry.offereeToken.image})` } : undefined
                        }
                      >
                        {!entry.offereeToken.image && <span>Image unavailable</span>}
                      </div>
                      <p className={styles.nftName}>{entry.offereeToken.name}</p>
                      {entry.offereeToken.rarity && <span className={styles.rarity}>{entry.offereeToken.rarity}</span>}
                      <p className={styles.tokenIds}>Token #{entry.offereeTokenId}</p>
                      {/* Name shown in role header only */}
                    </div>
                  </div>

                </div>
              );
            })}
          </div>

          {entries.length > pageSize && (
            <div className={styles.pagination}>
              <button
                type="button"
                className={styles.pageButton}
                onClick={() => setPage((prev) => Math.max(prev - 1, 0))}
                disabled={page === 0}
                aria-label="Página anterior"
              >
                ↑
              </button>
              <span className={styles.pageIndicator}>
                {page + 1} / {Math.ceil(entries.length / pageSize)}
              </span>
              <button
                type="button"
                className={styles.pageButton}
                onClick={() =>
                  setPage((prev) => Math.min(prev + 1, Math.ceil(entries.length / pageSize) - 1))
                }
                disabled={page >= Math.ceil(entries.length / pageSize) - 1}
                aria-label="Página siguiente"
              >
                ↓
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
