import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";
import tokenAbi from "../abi/EpisodeCoin.min.json";
import nftAbi from "../abi/MusicNFTs.min.json";
import swapAbi from "../abi/NFTSwap.min.json";
import rewardsAbi from "../abi/EPISRewards.min.json";
import { resolveIpfsUri } from "../lib/ipfs";
import {
  type ActionButton,
  type NFTCollectionItem,
  type OwnedNFT,
  type Rarity,
  type SelectedNFT,
  type Attribute,
  type DisplayMetadata,
  type SwapProposalView,
  type RarityRewardStatus,
  type DailyRewardStatus,
  type SwapRewardStatus,
  type SwapCelebrationView,
  type SwapCancellationView,
  type SwapCancellationReason,
  PackType,
} from "../types";

// Runtime fallback in case PackType import is stripped during build.
const PACK_TYPE = (PackType as any) ?? { Standard: 0, Premium: 1 };

// Global type for window.ethereum
declare global {
  interface Window {
    ethereum?: any;
  }
}

// Hotfix for networks without ENS (e.g., Hardhat) to avoid name resolution
(ethers as any).BrowserProvider.prototype.resolveName = async function resolveName(name: string) {
  return name;
};

export const NFT_ADDRESS = (import.meta.env.VITE_NFT_ADDRESS ?? "").toString().trim();
export const TOKEN_ADDRESS = (import.meta.env.VITE_TOKEN_ADDRESS ?? "").toString().trim();
export const SWAP_ADDRESS = (import.meta.env.VITE_SWAP_ADDRESS ?? "").toString().trim();
export const REWARDS_ADDRESS = (import.meta.env.VITE_REWARDS_ADDRESS ?? "").toString().trim();
const DAILY_COOLDOWN_SECONDS = 24 * 60 * 60;
const DAILY_REWARD_AMOUNT = 10;
const FULL_RARITY_REWARD_AMOUNT = 15;
const LEGENDARY_FULL_RARITY_REWARD_AMOUNT = 30;
const SWAP_PROPOSAL_REWARD_AMOUNT = 1;
const SWAP_ACCEPTANCE_REWARD_AMOUNT = 3;
const SWAP_PROPOSAL_REWARD_LIMIT = 10;
const SWAP_ACCEPTANCE_REWARD_LIMIT = 5;
const REWARD_RESET_SECONDS = 24 * 60 * 60;

const RARITY_MAP: Record<number, Rarity> = {
  0: "Common",
  1: "Rare",
  2: "Epic",
  3: "Legendary",
};

const RARITY_ID_MAP: Record<Rarity, number> = {
  Common: 0,
  Rare: 1,
  Epic: 2,
  Legendary: 3,
};
const RARITY_LABELS: Rarity[] = ["Common", "Rare", "Epic", "Legendary"];
const RARITY_REWARD_AMOUNTS: Record<number, number> = {
  0: FULL_RARITY_REWARD_AMOUNT,
  1: FULL_RARITY_REWARD_AMOUNT,
  2: FULL_RARITY_REWARD_AMOUNT,
  3: LEGENDARY_FULL_RARITY_REWARD_AMOUNT,
};

const PACK_LABELS: Record<number, string> = {
  [PACK_TYPE.Standard]: "Standard Pack",
  [PACK_TYPE.Premium]: "Premium Pack",
};

const PACK_PRICES: Record<number, bigint> = {
  [PACK_TYPE.Standard]: ethers.parseUnits("10", 18),
  [PACK_TYPE.Premium]: ethers.parseUnits("30", 18),
};
const STANDARD_MINT_PRICE = PACK_PRICES[PACK_TYPE.Standard];
const PREMIUM_MINT_PRICE = PACK_PRICES[PACK_TYPE.Premium];

function packPrice(packType: PackType): bigint {
  const key = Number(packType);
  return PACK_PRICES[key] ?? PACK_PRICES[PACK_TYPE.Standard];
}

function packLabel(packType: PackType): string {
  const key = Number(packType);
  return PACK_LABELS[key] ?? PACK_LABELS[PACK_TYPE.Standard];
}

// Normalize attributes array from metadata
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

// Find attribute value by trait type
function findAttributeValue(attributes: Attribute[], trait: string): string | undefined {
  const target = attributes.find((attr) => attr.trait_type.toLowerCase() === trait.toLowerCase());
  if (!target) return undefined;
  return String(target.value);
}

// Fetch and parse NFT metadata from URI
async function fetchMetadata(uri?: string): Promise<DisplayMetadata> {
  const httpUri = resolveIpfsUri(uri);
  const fallback: DisplayMetadata = {
    name: "Unknown NFT",
    description: undefined,
    image: "",
    attributes: [],
  };

  if (!httpUri) return fallback;

  try {
    const response = await fetch(httpUri, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    const attributes = normalizeAttributes(data?.attributes);
    const image = resolveIpfsUri(typeof data?.image === "string" ? data.image : undefined);
    const name = typeof data?.name === "string" ? data.name : "Untitled";
    const description = typeof data?.description === "string" ? data.description : undefined;

    const metadata: DisplayMetadata = {
      name,
      description,
      image,
      attributes,
      artist: findAttributeValue(attributes, "Artist"),
      album: findAttributeValue(attributes, "Album"),
    };

    return metadata;
  } catch (err) {
    console.error(`Failed to fetch metadata at ${httpUri}`, err);
    return fallback;
  }
}

// Map numeric rarity to string
function mapRarity(value: number | bigint): Rarity {
  const key = Number(value);
  return RARITY_MAP[key] ?? "Common";
}

function rarityIdFromLabel(label: Rarity): number {
  return RARITY_ID_MAP[label] ?? 0;
}

// Shorten Ethereum address for display
function shortenAddress(addr: string): string {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatEpisAmount(raw: bigint | number, fractionDigits = 2): string {
  const numeric = typeof raw === "bigint" ? Number(ethers.formatUnits(raw, 18)) : raw;
  return numeric.toLocaleString(undefined, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

function formatDuration(ms: number): string {
  if (ms <= 0) return "Ready";
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

// Main hook for NFT app state and actions
export function useNftApp() {
  const [status, setStatus] = useState<string>("");
  const [lastTxHash, setLastTxHash] = useState<string>("");
  const [episBalance, setEpisBalance] = useState<string>("0.00");
  const [rewardToast, setRewardToast] = useState<string>("");
  const [claimedRarities, setClaimedRarities] = useState<boolean[]>([false, false, false, false]);
  const [lastDailyTimestamp, setLastDailyTimestamp] = useState<number>(0);
  const [swapRewards, setSwapRewards] = useState<SwapRewardStatus>({
    proposalsClaimed: 0,
    proposalsLimit: SWAP_PROPOSAL_REWARD_LIMIT,
    acceptancesClaimed: 0,
    acceptancesLimit: SWAP_ACCEPTANCE_REWARD_LIMIT,
    proposalsNextReset: 0,
    acceptancesNextReset: 0,
    proposalsReady: true,
    acceptancesReady: true,
    proposalsCooldownLabel: "Ready",
    acceptancesCooldownLabel: "Ready",
  });
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [signer, setSigner] = useState<ethers.Signer | null>(null);
  const [address, setAddress] = useState<string>("");
  const [collection, setCollection] = useState<NFTCollectionItem[]>([]);
  const [myNFTs, setMyNFTs] = useState<OwnedNFT[]>([]);
  const [loadingNFTs, setLoadingNFTs] = useState(false);
  const [showFullCollection, setShowFullCollection] = useState(false);
  const [selectedNFT, setSelectedNFT] = useState<SelectedNFT | null>(null);
  const [showOpening, setShowOpening] = useState(false);
  const [recentlyMinted, setRecentlyMinted] = useState<NFTCollectionItem | null>(null);
  const [openingPackType, setOpeningPackType] = useState<PackType>(PACK_TYPE.Standard);
  const [swapVisible, setSwapVisible] = useState(false);
  const [swapProposals, setSwapProposals] = useState<SwapProposalView[]>([]);
  const [loadingSwapProposals, setLoadingSwapProposals] = useState(false);
  const [swapBlockEnabled, setSwapBlockEnabled] = useState(false);
  const [swapBlockLoading, setSwapBlockLoading] = useState(false);
  const [swapCelebration, setSwapCelebration] = useState<SwapCelebrationView | null>(null);
  const [swapCancellation, setSwapCancellation] = useState<SwapCancellationView | null>(null);
  const [lastDailyAttemptAt, setLastDailyAttemptAt] = useState<number>(0);
  const [maxSupply, setMaxSupply] = useState<number | null>(null);
  const handledSwapNoticesRef = useRef<Set<string>>(new Set());
  const rarityRewardAttempts = useRef<Set<number>>(new Set());

  const getNftContract = useCallback(
    (override?: ethers.Signer | ethers.Provider) => {
      if (!NFT_ADDRESS) {
        throw new Error("Missing NFT contract address");
      }

      if (override) {
        return new ethers.Contract(NFT_ADDRESS as `0x${string}`, nftAbi, override);
      }

      if (signer) {
        return new ethers.Contract(NFT_ADDRESS as `0x${string}`, nftAbi, signer);
      }

      if (provider) {
        return new ethers.Contract(NFT_ADDRESS as `0x${string}`, nftAbi, provider);
      }

      if (window.ethereum) {
        const freshProvider = new ethers.BrowserProvider(window.ethereum);
        setProvider(freshProvider);
        return new ethers.Contract(NFT_ADDRESS as `0x${string}`, nftAbi, freshProvider);
      }

      throw new Error("No Ethereum provider available");
    },
    [provider, signer],
  );

  const getRewardsContract = useCallback(
    (override?: ethers.Signer | ethers.Provider) => {
      if (!REWARDS_ADDRESS) {
        throw new Error("Missing rewards contract address");
      }

      if (override) {
        return new ethers.Contract(REWARDS_ADDRESS as `0x${string}`, rewardsAbi, override);
      }

      if (signer) {
        return new ethers.Contract(REWARDS_ADDRESS as `0x${string}`, rewardsAbi, signer);
      }

      if (provider) {
        return new ethers.Contract(REWARDS_ADDRESS as `0x${string}`, rewardsAbi, provider);
      }

      if (window.ethereum) {
        const freshProvider = new ethers.BrowserProvider(window.ethereum);
        setProvider(freshProvider);
        return new ethers.Contract(REWARDS_ADDRESS as `0x${string}`, rewardsAbi, freshProvider);
      }

      throw new Error("No Ethereum provider available");
    },
    [provider, signer],
  );

  const nftContractInstance = useMemo(() => {
    try {
      if (signer) {
        return new ethers.Contract(NFT_ADDRESS as `0x${string}`, nftAbi, signer);
      }
      if (provider) {
        return new ethers.Contract(NFT_ADDRESS as `0x${string}`, nftAbi, provider);
      }
    } catch (err) {
      console.error("Failed to instantiate NFT contract", err);
    }
    return null;
  }, [signer, provider]);

  const swapContract = useMemo(() => {
    if (!signer || !SWAP_ADDRESS) return null;
    try {
      return new ethers.Contract(SWAP_ADDRESS as `0x${string}`, swapAbi, signer);
    } catch (err) {
      console.error("Failed to instantiate swap contract", err);
      return null;
    }
  }, [signer]);

  const rewardsContract = useMemo(() => {
    if (!REWARDS_ADDRESS) return null;
    try {
      if (signer) {
        return new ethers.Contract(REWARDS_ADDRESS as `0x${string}`, rewardsAbi, signer);
      }
      if (provider) {
        return new ethers.Contract(REWARDS_ADDRESS as `0x${string}`, rewardsAbi, provider);
      }
    } catch (err) {
      console.error("Failed to instantiate rewards contract", err);
    }
    return null;
  }, [signer, provider]);

  const refreshSwapBlockStatus = useCallback(async () => {
    if (!swapContract || !address) {
      setSwapBlockEnabled(false);
      return;
    }
    try {
      const blocked: boolean = await swapContract.isSwapBlocked(address);
      setSwapBlockEnabled(blocked);
    } catch (err) {
      console.error("Failed to load swap block status", err);
    }
  }, [swapContract, address]);

  const proposalMetadataCache = useRef<Map<string, DisplayMetadata | undefined>>(new Map());
  const describeSwapToken = useCallback(
    async (
      tokenIdStr: string,
      ownerAddress: string,
      options?: { eagerMetadata?: boolean; fallback?: SelectedNFT },
    ): Promise<{ metadata?: DisplayMetadata; detailed?: SelectedNFT }> => {
      const eagerMetadata = options?.eagerMetadata !== false;
      const cachedMeta = proposalMetadataCache.current.get(tokenIdStr);
      const fallbackNft = options?.fallback;

      if (!eagerMetadata) {
        return { metadata: cachedMeta ?? fallbackNft, detailed: fallbackNft };
      }
      if (cachedMeta && fallbackNft) {
        return { metadata: cachedMeta, detailed: fallbackNft };
      }
      if (!nftContractInstance) {
        return { metadata: cachedMeta ?? fallbackNft, detailed: fallbackNft };
      }

      try {
        const tokenIdBn = BigInt(tokenIdStr);
        const [tokenUri, configIndexBn, config] = await Promise.all([
          nftContractInstance.tokenURI(tokenIdBn),
          nftContractInstance.tokenConfigIndex(tokenIdBn),
          nftContractInstance.tokenConfig(tokenIdBn),
        ]);
        const metadata = await fetchMetadata(tokenUri);
        proposalMetadataCache.current.set(tokenIdStr, metadata);
        const configIndex = Number(configIndexBn);
        const rarity = mapRarity(config.rarity);
        const detailed: SelectedNFT = {
          tokenId: tokenIdStr,
          configIndex,
          tokenURI: tokenUri ?? "",
          rarity,
          owner: ownerAddress,
          ...metadata,
        };
        return { metadata, detailed };
      } catch (err) {
        console.warn(`Failed to load token details for ${tokenIdStr}`, err);
        return { metadata: cachedMeta ?? fallbackNft, detailed: fallbackNft };
      }
    },
    [nftContractInstance],
  );
  const swapProposalsRef = useRef<SwapProposalView[]>([]);
  const loadSwapProposals = useCallback(async (options?: { metadata?: boolean }) => {
    const eagerMetadata = options?.metadata !== false;
    // Previous approach iterated proposalCount and fetched every proposal + metadata, even if unrelated.
    // That was O(N) every poll and wasted calls. Now we only load proposals involving the connected wallet
    // via getProposalsByUser and reuse cached proposals/metadata to avoid re-fetching unchanged tokens.
    if (!swapContract || !nftContractInstance || !address) {
      setSwapProposals([]);
      swapProposalsRef.current = [];
      return;
    }
    setLoadingSwapProposals(true);
    try {
      const [createdIds, receivedIds] = await swapContract.getProposalsByUser(address);
      const uniqueIds = Array.from(new Set([...createdIds, ...receivedIds].map((id: any) => Number(id))));
      const next: SwapProposalView[] = [];
      const previousById = new Map<number, SwapProposalView>(
        swapProposalsRef.current.map((proposal) => [proposal.id, proposal]),
      );

      for (const id of uniqueIds) {
        const proposal = await swapContract.getProposal(BigInt(id));
        const proposer: string = proposal.proposer;
        const proposerTokenId: string = proposal.proposerTokenId.toString();
        const offeree: string = proposal.offeree;
        const offereeTokenId: string = proposal.offereeTokenId.toString();
        const active: boolean = proposal.active;

        if (!active) continue;

        const previous = previousById.get(id);
        const unchanged =
          previous &&
          previous.active === active &&
          previous.proposer.toLowerCase() === proposer.toLowerCase() &&
          previous.offeree.toLowerCase() === offeree.toLowerCase() &&
          previous.proposerTokenId === proposerTokenId &&
          previous.offereeTokenId === offereeTokenId &&
          previous.proposerNft &&
          previous.offereeNft;

        if (unchanged) {
          next.push(previous);
          continue;
        }

        const [proposerInfo, offereeInfo] = await Promise.all([
          describeSwapToken(proposerTokenId, proposer, { eagerMetadata, fallback: previous?.proposerNft }),
          describeSwapToken(offereeTokenId, offeree, { eagerMetadata, fallback: previous?.offereeNft }),
        ]);

        next.push({
          id,
          proposer,
          proposerTokenId,
          proposerMeta: proposerInfo.metadata,
          proposerNft: proposerInfo.detailed,
          offeree,
          offereeTokenId,
          offereeMeta: offereeInfo.metadata,
          offereeNft: offereeInfo.detailed,
          active,
        });
      }
      setSwapProposals(next);
      swapProposalsRef.current = next;
    } catch (err) {
      console.error("Failed to load swap proposals", err);
    } finally {
      setLoadingSwapProposals(false);
    }
  }, [swapContract, describeSwapToken, address]);

  const buildSwapCelebration = useCallback(
    async (
      payload: Omit<SwapCelebrationView, "proposerMeta" | "offereeMeta"> & {
        proposerMeta?: DisplayMetadata;
        offereeMeta?: DisplayMetadata;
      },
    ): Promise<SwapCelebrationView | null> => {
      const proposerInfoPromise = payload.proposerMeta
        ? Promise.resolve({ metadata: payload.proposerMeta, detailed: undefined })
        : describeSwapToken(payload.proposerTokenId, payload.proposer, {
            eagerMetadata: true,
            fallback: undefined,
          });
      const offereeInfoPromise = payload.offereeMeta
        ? Promise.resolve({ metadata: payload.offereeMeta, detailed: undefined })
        : describeSwapToken(payload.offereeTokenId, payload.offeree, {
            eagerMetadata: true,
            fallback: undefined,
          });

      const [proposerInfo, offereeInfo] = await Promise.all([proposerInfoPromise, offereeInfoPromise]);

      return {
        ...payload,
        proposerMeta: payload.proposerMeta ?? proposerInfo.metadata,
        offereeMeta: payload.offereeMeta ?? offereeInfo.metadata,
      };
    },
    [describeSwapToken],
  );

  const buildSwapCancellation = useCallback(
    async (
      payload: Omit<SwapCancellationView, "proposerMeta" | "offereeMeta"> & {
        proposerMeta?: DisplayMetadata;
        offereeMeta?: DisplayMetadata;
      },
    ): Promise<SwapCancellationView | null> => {
      const proposerInfoPromise = payload.proposerMeta
        ? Promise.resolve({ metadata: payload.proposerMeta, detailed: undefined })
        : describeSwapToken(payload.proposerTokenId, payload.proposer, {
            eagerMetadata: true,
            fallback: undefined,
          });
      const offereeInfoPromise = payload.offereeMeta
        ? Promise.resolve({ metadata: payload.offereeMeta, detailed: undefined })
        : describeSwapToken(payload.offereeTokenId, payload.offeree, {
            eagerMetadata: true,
            fallback: undefined,
          });

      const [proposerInfo, offereeInfo] = await Promise.all([proposerInfoPromise, offereeInfoPromise]);

      return {
        ...payload,
        proposerMeta: payload.proposerMeta ?? proposerInfo.metadata,
        offereeMeta: payload.offereeMeta ?? offereeInfo.metadata,
        viewerRole: "proposer",
        reason: payload.reason ?? "rejected",
      };
    },
    [describeSwapToken],
  );

  const triggerSwapCelebration = useCallback(
    async (
      payload: Omit<SwapCelebrationView, "proposerMeta" | "offereeMeta"> & {
        proposerMeta?: DisplayMetadata;
        offereeMeta?: DisplayMetadata;
      },
    ) => {
      const celebration = await buildSwapCelebration(payload);
      if (celebration) {
        setSwapCelebration(celebration);
      }
    },
    [buildSwapCelebration],
  );

  const clearSwapCelebration = useCallback(() => {
    setSwapCelebration(null);
  }, []);

  const triggerSwapCancellation = useCallback(
    async (
      payload: Omit<SwapCancellationView, "proposerMeta" | "offereeMeta"> & {
        proposerMeta?: DisplayMetadata;
        offereeMeta?: DisplayMetadata;
      },
    ) => {
      const cancellation = await buildSwapCancellation(payload);
      if (cancellation) {
        setSwapCancellation(cancellation);
      }
    },
    [buildSwapCancellation],
  );

  const clearSwapCancellation = useCallback(() => {
    setSwapCancellation(null);
  }, []);

  const handleSwapExecutedEvent = useCallback(
    async (
      proposalIdBn: bigint,
      proposerAddr: string,
      proposerTokenIdBn: bigint,
      offereeAddr: string,
      offereeTokenIdBn: bigint,
    ) => {
      const normalized = address?.toLowerCase();
      if (!normalized) return;

      const proposerLower = proposerAddr?.toLowerCase?.() ?? "";
      const offereeLower = offereeAddr?.toLowerCase?.() ?? "";
      if (normalized !== proposerLower && normalized !== offereeLower) return;

      const viewerRole: "proposer" | "offeree" = normalized === proposerLower ? "proposer" : "offeree";
      const noticeKey = `exec-${proposalIdBn.toString()}-${viewerRole}`;
      if (handledSwapNoticesRef.current.has(noticeKey)) return;
      handledSwapNoticesRef.current.add(noticeKey);

      await triggerSwapCelebration({
        proposalId: Number(proposalIdBn),
        proposer: proposerAddr,
        proposerTokenId: proposerTokenIdBn.toString(),
        offeree: offereeAddr,
        offereeTokenId: offereeTokenIdBn.toString(),
        viewerRole,
      });
    },
    [address, triggerSwapCelebration],
  );

  const resolveProposalSnapshot = useCallback(
    async (proposalIdBn: bigint): Promise<{
      proposer: string;
      proposerTokenId: string;
      offeree: string;
      offereeTokenId: string;
      proposerMeta?: DisplayMetadata;
      offereeMeta?: DisplayMetadata;
    } | null> => {
      const proposalId = Number(proposalIdBn);
      const cached = swapProposalsRef.current.find((proposal) => proposal.id === proposalId);
      if (cached) {
        return {
          proposer: cached.proposer,
          proposerTokenId: cached.proposerTokenId,
          proposerMeta: cached.proposerMeta,
          offeree: cached.offeree,
          offereeTokenId: cached.offereeTokenId,
          offereeMeta: cached.offereeMeta,
        };
      }
      if (!swapContract) return null;
      try {
        const proposal = await swapContract.getProposal(proposalIdBn);
        return {
          proposer: proposal.proposer,
          proposerTokenId: proposal.proposerTokenId.toString(),
          offeree: proposal.offeree,
          offereeTokenId: proposal.offereeTokenId.toString(),
        };
      } catch (err) {
        console.warn(`Failed to fetch proposal ${proposalId}`, err);
        return null;
      }
    },
    [swapContract],
  );

  const handleSwapRejectedEvent = useCallback(
    async (proposalIdBn: bigint) => {
      const normalized = address?.toLowerCase();
      if (!normalized) return;

      const snapshot = await resolveProposalSnapshot(proposalIdBn);
      if (!snapshot) return;

      const proposerLower = snapshot.proposer?.toLowerCase?.() ?? "";
      if (normalized !== proposerLower) return;

      const noticeKey = `cancel-rejected-${proposalIdBn.toString()}-${normalized}`;
      if (handledSwapNoticesRef.current.has(noticeKey)) return;
      handledSwapNoticesRef.current.add(noticeKey);

      await triggerSwapCancellation({
        proposalId: Number(proposalIdBn),
        proposer: snapshot.proposer,
        proposerTokenId: snapshot.proposerTokenId,
        proposerMeta: snapshot.proposerMeta,
        offeree: snapshot.offeree,
        offereeTokenId: snapshot.offereeTokenId,
        offereeMeta: snapshot.offereeMeta,
        viewerRole: "proposer",
        reason: "rejected",
      });
    },
    [address, resolveProposalSnapshot, triggerSwapCancellation],
  );

  const handleSwapCancelledEvent = useCallback(
    async (proposalIdBn: bigint, reason: SwapCancellationReason) => {
      const normalized = address?.toLowerCase();
      if (!normalized) return;

      const snapshot = await resolveProposalSnapshot(proposalIdBn);
      if (!snapshot) return;

      const proposerLower = snapshot.proposer?.toLowerCase?.() ?? "";
      if (normalized !== proposerLower) return;

      const noticeKey = `cancel-${reason}-${proposalIdBn.toString()}-${normalized}`;
      if (handledSwapNoticesRef.current.has(noticeKey)) return;
      handledSwapNoticesRef.current.add(noticeKey);

      await triggerSwapCancellation({
        proposalId: Number(proposalIdBn),
        proposer: snapshot.proposer,
        proposerTokenId: snapshot.proposerTokenId,
        proposerMeta: snapshot.proposerMeta,
        offeree: snapshot.offeree,
        offereeTokenId: snapshot.offereeTokenId,
        offereeMeta: snapshot.offereeMeta,
        viewerRole: "proposer",
        reason,
      });
    },
    [address, resolveProposalSnapshot, triggerSwapCancellation],
  );

  const updateEpisBalance = useCallback(
    async (currentSigner?: ethers.Signer, ownerAddr?: string): Promise<bigint | null> => {
      try {
        const signerToUse = currentSigner || signer;
        const targetAddress = ownerAddr || address || (await signerToUse?.getAddress());
        if (!signerToUse || !targetAddress) return null;
        if (!TOKEN_ADDRESS) {
          setStatus("[Warn] Missing token address");
          return null;
        }

        const token = new ethers.Contract(TOKEN_ADDRESS as `0x${string}`, tokenAbi, signerToUse);
        const rawBalance: bigint = await token.balanceOf(targetAddress);
        const numeric = Number(ethers.formatUnits(rawBalance, 18));
        setEpisBalance(
          numeric.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        );
        return rawBalance;
      } catch (err) {
        console.error("Failed to fetch EPIS balance", err);
        return null;
      }
    },
    [signer, address],
  );

  const refreshRewardMeta = useCallback(
    async (ownerAddr?: string, override?: ethers.Signer | ethers.Provider) => {
      const targetAddress = ownerAddr || address;
      if (!targetAddress || !REWARDS_ADDRESS) {
        setLastDailyTimestamp(0);
        setClaimedRarities([false, false, false, false]);
        setSwapRewards({
          proposalsClaimed: 0,
          proposalsLimit: SWAP_PROPOSAL_REWARD_LIMIT,
          acceptancesClaimed: 0,
          acceptancesLimit: SWAP_ACCEPTANCE_REWARD_LIMIT,
          proposalsNextReset: 0,
          acceptancesNextReset: 0,
          proposalsReady: true,
          acceptancesReady: true,
          proposalsCooldownLabel: "Ready",
          acceptancesCooldownLabel: "Ready",
        });
        return;
      }
      try {
        const contract = getRewardsContract(override);
        const [lastDailyValue, claimedStatuses, proposalCount, acceptanceCount, proposalNextReset, acceptanceNextReset] =
          await Promise.all([
            contract.lastDaily(targetAddress),
            Promise.all(
              RARITY_LABELS.map((_, idx) => contract.hasClaimedFullRarity(targetAddress, idx))
            ),
            contract.swapProposalRewardsClaimed(targetAddress),
            contract.swapAcceptanceRewardsClaimed(targetAddress),
            contract.swapProposalNextReset(targetAddress),
            contract.swapAcceptanceNextReset(targetAddress),
          ]);
        setLastDailyTimestamp(Number(lastDailyValue));
        setClaimedRarities(claimedStatuses);
        const now = Date.now();
        const proposalsResetMs = Number(proposalNextReset) * 1000;
        const acceptancesResetMs = Number(acceptanceNextReset) * 1000;
        const proposalsReady = proposalsResetMs === 0 || now >= proposalsResetMs || proposalCount < SWAP_PROPOSAL_REWARD_LIMIT;
        const acceptancesReady =
          acceptancesResetMs === 0 || now >= acceptancesResetMs || acceptanceCount < SWAP_ACCEPTANCE_REWARD_LIMIT;
        setSwapRewards({
          proposalsClaimed: Number(proposalCount),
          proposalsLimit: SWAP_PROPOSAL_REWARD_LIMIT,
          acceptancesClaimed: Number(acceptanceCount),
          acceptancesLimit: SWAP_ACCEPTANCE_REWARD_LIMIT,
          proposalsNextReset: proposalsResetMs,
          acceptancesNextReset: acceptancesResetMs,
          proposalsReady,
          acceptancesReady,
          proposalsCooldownLabel: proposalsReady
            ? "Ready"
            : formatDuration(Math.max(0, proposalsResetMs - now)),
          acceptancesCooldownLabel: acceptancesReady
            ? "Ready"
            : formatDuration(Math.max(0, acceptancesResetMs - now)),
        });
      } catch (err) {
        console.error("Failed to fetch reward metadata", err);
      }
    },
    [address, getRewardsContract],
  );

  const refreshAllRewards = useCallback(
    async (ownerAddr?: string, override?: ethers.Signer | ethers.Provider) => {
      await refreshRewardMeta(ownerAddr, override);
    },
    [refreshRewardMeta],
  );

  const triggerDailyLoginReward = useCallback(
    async (currentSigner?: ethers.Signer, ownerAddr?: string) => {
      const targetAddress = ownerAddr || address;
      if (!targetAddress || !REWARDS_ADDRESS) return;
      const now = Date.now();
      if (lastDailyAttemptAt && now - lastDailyAttemptAt < 60000) return;
      setLastDailyAttemptAt(now);

    try {
      const contract = getRewardsContract(currentSigner);
      const lastClaimed: bigint = await contract.lastDaily(targetAddress);
      const nowSeconds = Math.floor(now / 1000);
      if (lastClaimed > 0n && nowSeconds <= Number(lastClaimed + BigInt(DAILY_COOLDOWN_SECONDS))) {
          return;
        }
        setStatus("Daily EPIS login reward available—approve in your wallet.");
        const tx = await contract.rewardDailyLogin(targetAddress);
        await tx.wait();
        await Promise.all([
          refreshAllRewards(targetAddress, currentSigner),
          updateEpisBalance((currentSigner ?? signer) ?? undefined, targetAddress),
        ]);
      setStatus("Daily reward sent to your wallet.");
      setRewardToast("You earned 10 EPIS from your daily check-in.");
    } catch (err: any) {
      const message = (err?.message ?? "").toLowerCase();
      if (err?.code === 4001) {
        setStatus("[Warn] Daily reward request cancelled in wallet.");
      } else if (message.includes("already claimed")) {
        // already collected for today; stay quiet
      } else if (message.includes("missing rewards contract address")) {
        setStatus("[Warn] Missing rewards contract address.");
      } else {
        console.error("Failed to collect daily reward", err);
      }
      // Allow immediate retry after a cancelled or failed attempt.
      setLastDailyAttemptAt(0);
    }
  },
  [address, getRewardsContract, lastDailyAttemptAt, refreshAllRewards],
);

  const requestFullRarityReward = useCallback(
    async (rarityId: number, label: Rarity, ownerAddr?: string) => {
      const targetAddress = ownerAddr || address;
      if (!targetAddress || !REWARDS_ADDRESS) return;
      if (rarityRewardAttempts.current.has(rarityId)) return;

      try {
        rarityRewardAttempts.current.add(rarityId);
        const contract = getRewardsContract();
        const alreadyClaimed: boolean = await contract.hasClaimedFullRarity(targetAddress, rarityId);
        if (alreadyClaimed) {
          return;
        }

        const tx = await contract.rewardFullRarity(targetAddress, rarityId);
        await tx.wait();
        await Promise.all([
          refreshAllRewards(targetAddress),
          updateEpisBalance(signer ?? undefined, targetAddress),
        ]);
        const amount = RARITY_REWARD_AMOUNTS[rarityId] ?? FULL_RARITY_REWARD_AMOUNT;
        setStatus(`Reward sent to your wallet for completing all ${label} drops.`);
        setRewardToast(`You earned ${amount} EPIS for completing all ${label} drops.`);
      } catch (err: any) {
        const message = (err?.message ?? "").toLowerCase();
        if (err?.code === 4001) {
          setStatus(`[Warn] ${label} reward request cancelled.`);
        } else if (message.includes("already rewarded")) {
          // already processed; nothing to do
        } else {
          console.error(`Failed to request ${label} reward`, err);
        }
      } finally {
        rarityRewardAttempts.current.delete(rarityId);
      }
    },
    [address, getRewardsContract, refreshAllRewards],
  );

  const refreshMaxSupply = useCallback(
    async (contractOverride?: ethers.Signer | ethers.Provider) => {
      try {
        const nft = getNftContract(contractOverride);
        const supply = Number(await nft.maxSupply?.());
        if (Number.isFinite(supply) && supply > 0) {
          setMaxSupply(supply);
        }
      } catch (err) {
        console.error("Failed to refresh max supply", err);
      }
    },
    [getNftContract],
  );

  const loadCollection = useCallback(
    async (contractOverride?: ethers.Signer | ethers.Provider) => {
      try {
        await refreshMaxSupply(contractOverride);
        const nft = getNftContract(contractOverride);
        const totalConfigs = Number(await nft.totalNFTConfigs());
        if (!Number.isFinite(totalConfigs) || totalConfigs <= 0) {
          setCollection([]);
          return;
        }

        const entries = await Promise.all(
          Array.from({ length: totalConfigs }, async (_, index) => {
            const config = await nft.getNFTConfig(index);
            const metadataURI = config.metadataURI as string;
            const rarity = mapRarity(config.rarity);
            const metadata = await fetchMetadata(metadataURI);

            const item: NFTCollectionItem = {
              index,
              tokenURI: metadataURI,
              rarity,
              ...metadata,
            };
            return item;
          }),
        );

        setCollection(entries);
      } catch (err) {
        console.error("Failed to load collection metadata", err);
        setStatus("[Warn] Could not load collection metadata");
      }
    },
    [getNftContract, refreshMaxSupply],
  );

  const fetchOwnedNFTs = useCallback(
    async (ownerAddress: string, contractOverride?: ethers.Signer | ethers.Provider) => {
      const normalizedOwner = ownerAddress.trim();
      if (!normalizedOwner) return [];
      if (!ethers.isAddress(normalizedOwner)) {
        throw new Error("Invalid owner address");
      }

      const nft = getNftContract(contractOverride);
      const balance = await nft.balanceOf(normalizedOwner);
      const balanceNum = Number(balance);
      if (!Number.isFinite(balanceNum) || balanceNum <= 0) {
        return [];
      }

      const collectionByIndex = new Map<number, NFTCollectionItem>(
        collection.map((item) => [item.index, item]),
      );

      const owned: OwnedNFT[] = [];

      for (let i = 0; i < balanceNum; i++) {
        const tokenIdBn = await nft.tokenOfOwnerByIndex(normalizedOwner, BigInt(i));
        const tokenId = tokenIdBn.toString();
        const [configIndex, packTypeRaw] = await Promise.all([
          nft.tokenConfigIndex(tokenIdBn),
          typeof (nft as any).tokenPackType === "function"
            ? (nft as any).tokenPackType(tokenIdBn)
            : Promise.resolve(0n),
        ]);
        const configIndexNumber = Number(configIndex);
        const packTypeId = Number(packTypeRaw);
        const collectionEntry = collectionByIndex.get(configIndexNumber);

        let tokenURIValue = collectionEntry?.tokenURI;
        let metadata: DisplayMetadata | null = collectionEntry
          ? {
              name: collectionEntry.name,
              description: collectionEntry.description,
              image: collectionEntry.image,
              artist: collectionEntry.artist,
              album: collectionEntry.album,
              attributes: collectionEntry.attributes,
            }
          : null;
        let rarity = collectionEntry?.rarity;

        if (!tokenURIValue) {
          tokenURIValue = await nft.tokenURI(tokenIdBn);
        }

        if (!rarity) {
          const config = await nft.tokenConfig(tokenIdBn);
          rarity = mapRarity(config.rarity);
        }

        if (!metadata) {
          metadata = await fetchMetadata(tokenURIValue);
        }

        owned.push({
          tokenId,
          configIndex: configIndexNumber,
          tokenURI: tokenURIValue ?? "",
          rarity: rarity ?? "Common",
          owner: normalizedOwner,
          packType: Number.isFinite(packTypeId) ? (packTypeId as PackType) : PACK_TYPE.Standard,
          ...metadata,
        });
      }

      return owned.sort((a, b) => {
        const aId = BigInt(a.tokenId);
        const bId = BigInt(b.tokenId);
        if (aId === bId) return 0;
        return aId < bId ? 1 : -1; // Newest (highest id) first
      });
    },
    [collection, getNftContract],
  );

  const loadMyNFTs = useCallback(
    async (currentSigner?: ethers.Signer) => {
      const activeSigner = currentSigner || signer;
      if (!activeSigner) return;

      try {
        setLoadingNFTs(true);
        const owner = await activeSigner.getAddress();
        const owned = await fetchOwnedNFTs(owner, activeSigner);
        setMyNFTs(owned);
      } catch (err) {
        console.error("Failed to load owned NFTs", err);
        setStatus("[Warn] Could not load your NFTs");
      } finally {
        setLoadingNFTs(false);
      }
    },
    [fetchOwnedNFTs, signer],
  );

  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      alert("Install MetaMask or a compatible wallet");
      return;
    }

    try {
      const nextProvider = new ethers.BrowserProvider(window.ethereum);
      await nextProvider.send("eth_requestAccounts", []);
      const nextSigner = await nextProvider.getSigner();
      const addr = await nextSigner.getAddress();

      setProvider(nextProvider);
      setSigner(nextSigner);
      setAddress(addr);

      await Promise.all([
        updateEpisBalance(nextSigner, addr),
        loadCollection(nextSigner),
        loadMyNFTs(nextSigner),
        refreshAllRewards(addr, nextSigner),
      ]);
    } catch (err) {
      console.error("Failed to connect wallet", err);
      setStatus("[Warn] Wallet connection failed; unlock your wallet and retry");
    }
  }, [loadCollection, loadMyNFTs, refreshAllRewards, updateEpisBalance]);

  const mintNFT = useCallback(
    async (packTypeInput?: PackType) => {
      if (!signer) {
        alert("Connect your wallet first");
        return;
      }

      try {
        if (!TOKEN_ADDRESS) {
          setStatus("[Warn] Missing token address");
          return;
        }
        const packType = (typeof packTypeInput === "number" ? packTypeInput : PACK_TYPE.Standard) as PackType;
        const price = packPrice(packType);
        const label = packLabel(packType);
        const owner = await signer.getAddress();
        const token = new ethers.Contract(TOKEN_ADDRESS as `0x${string}`, tokenAbi, signer);
        const [currentBalance, allowance] = await Promise.all([
          updateEpisBalance(signer, owner),
          token.allowance(owner, NFT_ADDRESS),
        ]);
        if (!currentBalance || currentBalance < price) {
          const formatted = formatEpisAmount(price);
        setStatus(`[Warn] ${label} costs ${formatted} EPIS. Top up your EPIS first, then mint.`);
          return;
        }
        if (allowance < price) {
          const formatted = formatEpisAmount(price);
          setStatus(`Approving ${formatted} EPIS for ${label}...`);
          const approveTx = await token.approve(NFT_ADDRESS, price);
          await approveTx.wait();
          setStatus(`${formatted} EPIS approved for ${label}.`);
        }

        setOpeningPackType(packType);
        setRecentlyMinted(null);
        setShowOpening(true);

        const nft = getNftContract(signer);

        setStatus(`Minting ${label}...`);
        const tx = await nft.mintWithToken(packType);
        const receipt = await tx.wait();
        setLastTxHash(receipt.hash);

        const balance = await nft.balanceOf(owner);
        if (balance === 0n) {
          throw new Error("Mint appears to have failed");
        }

        const lastIndex = balance - 1n;
        const tokenIdBn = await nft.tokenOfOwnerByIndex(owner, lastIndex);
        const tokenId = tokenIdBn.toString();
        const configIndex = Number(await nft.tokenConfigIndex(tokenIdBn));
        const tokenURIValue = await nft.tokenURI(tokenIdBn);
        const config = await nft.tokenConfig(tokenIdBn);
        const rarity = mapRarity(config.rarity);
        const metadata = await fetchMetadata(tokenURIValue);

        const mintedItem: NFTCollectionItem = {
          index: configIndex,
          tokenURI: tokenURIValue,
          rarity,
          ...metadata,
        };

        setCollection((prev) => {
          if (prev.length === 0) {
            return [mintedItem];
          }
          const next = [...prev];
          if (configIndex < next.length) {
            next[configIndex] = mintedItem;
          } else {
            next.push(mintedItem);
            next.sort((a, b) => a.index - b.index);
          }
          return next;
        });

        setRecentlyMinted(mintedItem);
        setStatus(`You minted ${metadata.name}!`);

        await Promise.all([loadMyNFTs(signer), updateEpisBalance(signer, owner), loadCollection(signer)]);
      } catch (err: any) {
        setShowOpening(false);
        setRecentlyMinted(null);
        if (err?.code === 4001) setStatus("[Warn] Transaction cancelled; approve it in your wallet");
        else setStatus("[Warn] Mint failed; ensure you have EPIS approved and retry");
        console.error(err);
      }
    },
    [getNftContract, loadCollection, loadMyNFTs, signer, updateEpisBalance],
  );

  const handleMintModalClose = useCallback(async () => {
    setShowOpening(false);
    setRecentlyMinted(null);
    await loadMyNFTs();
  }, [loadMyNFTs]);

  const ownedConfigIndexes = useMemo(() => new Set(myNFTs.map((nft) => nft.configIndex)), [myNFTs]);
  const uniqueCount = ownedConfigIndexes.size;
  const rarityConfigBuckets = useMemo(() => {
    const buckets: Record<number, Set<number>> = {
      0: new Set<number>(),
      1: new Set<number>(),
      2: new Set<number>(),
      3: new Set<number>(),
    };
    collection.forEach((item) => {
      const rarityId = rarityIdFromLabel(item.rarity);
      buckets[rarityId].add(item.index);
    });
    return buckets;
  }, [collection]);
  const ownedConfigByRarity = useMemo(() => {
    const buckets: Record<number, Set<number>> = {
      0: new Set<number>(),
      1: new Set<number>(),
      2: new Set<number>(),
      3: new Set<number>(),
    };
    myNFTs.forEach((nft) => {
      const rarityId = rarityIdFromLabel(nft.rarity);
      buckets[rarityId].add(nft.configIndex);
    });
    return buckets;
  }, [myNFTs]);

  const openSwap = useCallback(() => {
    if (!SWAP_ADDRESS) {
      setStatus("[Warn] Missing swap contract address");
      return;
    }
    if (!signer) {
      alert("Connect your wallet first");
      return;
    }
    setSwapVisible((prev) => !prev);
  }, [setStatus, signer]);

  const toggleSwapBlock = useCallback(async () => {
    if (!swapContract || !address) {
      setStatus("[Warn] Connect your wallet to update swap preferences.");
      return;
    }
    try {
      setSwapBlockLoading(true);
      const nextState = !swapBlockEnabled;
      setStatus(
        nextState
          ? "Activating swap block…"
          : "Allowing incoming swap proposals…",
      );
      const tx = await swapContract.setSwapBlock(nextState);
      await tx.wait();
      await refreshSwapBlockStatus();
      setStatus(
        nextState
          ? "You are now blocking swap proposals from other collectors."
          : "Collectors can invite you to swaps again.",
      );
    } catch (err: any) {
      if (err?.code === 4001) {
        setStatus("[Warn] Swap block update cancelled in wallet.");
      } else {
        setStatus("[Warn] Could not update your swap block preference.");
        console.error("Failed to toggle swap block", err);
      }
    } finally {
      setSwapBlockLoading(false);
    }
  }, [swapContract, address, swapBlockEnabled, refreshSwapBlockStatus]);

  const closeSwap = useCallback(() => {
    setSwapVisible(false);
  }, []);

  const openFullCollection = useCallback(() => {
    setShowFullCollection(true);
  }, []);

  const closeFullCollection = useCallback(() => {
    setShowFullCollection(false);
    setSelectedNFT(null);
  }, []);

  const selectNFT = useCallback((nft: SelectedNFT) => {
    setSelectedNFT(nft);
  }, []);

  const clearSelectedNFT = useCallback(() => {
    setSelectedNFT(null);
  }, []);

  const refreshMyNFTs = useCallback(async () => {
    await loadMyNFTs();
  }, [loadMyNFTs]);

  const refreshSwapProposals = useCallback(async () => {
    await loadSwapProposals();
  }, [loadSwapProposals]);

  const refreshEpisBalance = useCallback(async () => {
    await updateEpisBalance(signer ?? undefined, address);
  }, [address, signer, updateEpisBalance]);

  const totalNfts = useMemo(() => collection.length, [collection]);

  const incomingSwapCount = useMemo(() => {
    if (!address) return 0;
    const normalized = address.toLowerCase();
    return swapProposals.reduce((acc, proposal) => {
      return proposal.offeree.toLowerCase() === normalized ? acc + 1 : acc;
    }, 0);
  }, [swapProposals, address]);
  const rarityRewards: RarityRewardStatus[] = useMemo(() => {
    return RARITY_LABELS.map((label, rarityId) => {
      const totalConfigs = rarityConfigBuckets[rarityId]?.size ?? 0;
      const ownedConfigs = ownedConfigByRarity[rarityId]?.size ?? 0;
      const claimed = claimedRarities[rarityId] ?? false;
      const ready = totalConfigs > 0 && ownedConfigs >= totalConfigs && !claimed;
      const progress =
        totalConfigs === 0 ? 0 : Math.min(100, Math.round((ownedConfigs / totalConfigs) * 100));
      const amount = RARITY_REWARD_AMOUNTS[rarityId] ?? FULL_RARITY_REWARD_AMOUNT;

      return {
        rarityId,
        label,
        totalConfigs,
        ownedConfigs,
        progress,
        ready,
        claimed,
        amount,
      };
    });
  }, [claimedRarities, ownedConfigByRarity, rarityConfigBuckets]);
  const dailyRewardStatus: DailyRewardStatus = useMemo(() => {
    if (!address) {
      return {
        ready: false,
        nextAvailableAt: 0,
        cooldownLabel: "Connect your wallet",
      };
    }
    const nextAvailableAtMs =
      lastDailyTimestamp > 0 ? (lastDailyTimestamp + DAILY_COOLDOWN_SECONDS) * 1000 : 0;
    const now = Date.now();
    const ready = nextAvailableAtMs === 0 || now >= nextAvailableAtMs;
    const cooldownLabel = ready ? "Ready" : formatDuration(nextAvailableAtMs - now);
    return {
      ready,
      nextAvailableAt: nextAvailableAtMs,
      cooldownLabel,
    };
  }, [address, lastDailyTimestamp]);
  const rewardsReadyCount = useMemo(() => {
    let count = dailyRewardStatus.ready ? 1 : 0;
    count += rarityRewards.filter((r) => r.ready).length;
    return count;
  }, [dailyRewardStatus.ready, rarityRewards]);

  const actionButtons = useMemo<ActionButton[]>(
    () => [
      { label: "Connect Wallet", color: "#00bcd4", onClick: connectWallet, disabled: swapVisible },
      { label: "Open Pack", color: "#ff9800", onClick: mintNFT, disabled: swapVisible },
      {
        label: "Swap NFT",
        color: "#9c27b0",
        onClick: openSwap,
        badgeCount: incomingSwapCount > 0 ? incomingSwapCount : undefined,
      },
    ],
    [connectWallet, incomingSwapCount, mintNFT, openSwap, swapVisible],
  );

  useEffect(() => {
    if (!NFT_ADDRESS) {
      setStatus("[Warn] Missing NFT address");
      return;
    }
    if (!REWARDS_ADDRESS) {
      setStatus("[Warn] Missing rewards contract address");
    }

    if (window.ethereum) {
      void loadCollection();
    }
  }, [loadCollection]);

  useEffect(() => {
    if (!signer) return;
    void loadMyNFTs(signer);
  }, [signer, loadMyNFTs]);

  useEffect(() => {
    if (!signer || !address) return;
    void updateEpisBalance(signer, address);
  }, [signer, address, updateEpisBalance]);

  useEffect(() => {
    rarityRewardAttempts.current.clear();
    setLastDailyAttemptAt(0);
    setSwapCelebration(null);
    setSwapCancellation(null);
    if (!address) return;
    void refreshAllRewards(address);
  }, [address, refreshAllRewards]);

  useEffect(() => {
    if (!signer || !address) {
      setSwapProposals([]);
      swapProposalsRef.current = [];
      return;
    }
    void loadSwapProposals({ metadata: swapVisible });
  }, [signer, address, swapVisible, loadSwapProposals]);

  useEffect(() => {
    if (!swapContract || !address) return;
    const executedHandler = (
      proposalId: bigint,
      proposerAddr: string,
      proposerTokenId: bigint,
      offereeAddr: string,
      offereeTokenId: bigint,
    ) => {
      void handleSwapExecutedEvent(proposalId, proposerAddr, proposerTokenId, offereeAddr, offereeTokenId);
    };

    const rejectedHandler = (proposalId: bigint) => {
      void handleSwapRejectedEvent(proposalId);
    };

    const cancelledHandler = (proposalId: bigint) => {
      void handleSwapCancelledEvent(proposalId, "cancelled");
    };

    const autoDeclinedHandler = (proposalId: bigint) => {
      void handleSwapCancelledEvent(proposalId, "autoDeclined");
    };

    swapContract.on("SwapExecuted", executedHandler);
    swapContract.on("ProposalRejected", rejectedHandler);
    swapContract.on("ProposalCancelled", cancelledHandler);
    swapContract.on("ProposalAutoDeclined", autoDeclinedHandler);
    return () => {
      swapContract.off("SwapExecuted", executedHandler);
      swapContract.off("ProposalRejected", rejectedHandler);
      swapContract.off("ProposalCancelled", cancelledHandler);
      swapContract.off("ProposalAutoDeclined", autoDeclinedHandler);
    };
  }, [swapContract, address, handleSwapExecutedEvent, handleSwapRejectedEvent, handleSwapCancelledEvent]);

  useEffect(() => {
    void refreshSwapBlockStatus();
  }, [refreshSwapBlockStatus]);

  useEffect(() => {
    if (!signer) return;
    const interval = setInterval(() => {
      void loadMyNFTs();
    }, 10000);
    return () => clearInterval(interval);
  }, [signer, loadMyNFTs]);

  useEffect(() => {
    if (!signer || !address) return;
    const interval = setInterval(() => {
      void refreshAllRewards(address);
    }, 20000);
    return () => clearInterval(interval);
  }, [signer, address, refreshAllRewards]);

  useEffect(() => {
    // When the swap UI is open, poll lightly so newly created/updated proposals appear without reopening.
    if (!swapVisible) return;
    void loadSwapProposals({ metadata: true });
    const interval = setInterval(() => {
      void loadSwapProposals({ metadata: true });
    }, 10000);
    return () => clearInterval(interval);
  }, [swapVisible, loadSwapProposals, swapContract, nftContractInstance, address]);

  useEffect(() => {
    // Keep badges/counts fresh while swap UI is closed using a lightweight metadata-skipping poll.
    if (!address || swapVisible) return;
    void loadSwapProposals({ metadata: false });
    const interval = setInterval(() => {
      void loadSwapProposals({ metadata: false });
    }, 30000);
    return () => clearInterval(interval);
  }, [address, swapVisible, loadSwapProposals]);

  // Auto-dismiss swap notifications after 10 seconds to avoid sticky modals.
  useEffect(() => {
    if (!swapCelebration) return;
    const handle = window.setTimeout(() => setSwapCelebration(null), 10_000);
    return () => window.clearTimeout(handle);
  }, [swapCelebration]);

  useEffect(() => {
    if (!swapCancellation) return;
    const handle = window.setTimeout(() => setSwapCancellation(null), 10_000);
    return () => window.clearTimeout(handle);
  }, [swapCancellation]);

  // Clear lingering swap notifications when switching accounts.
  useEffect(() => {
    setSwapCelebration(null);
    setSwapCancellation(null);
    handledSwapNoticesRef.current.clear();
  }, [address]);

  return {
    status,
    address,
    myNFTs,
    loadingNFTs,
    actionButtons,
    maxSupply,
    refreshMaxSupply,
    showOpening,
    openingPackType,
    recentlyMinted,
    lastTxHash,
    episBalance,
    rewardsReadyCount,
    dailyRewardStatus,
    rarityRewards,
    handleMintModalClose,
    fullCollectionVisible: showFullCollection,
    openFullCollection,
    closeFullCollection,
    selectedNFT,
    selectNFT,
    clearSelectedNFT,
    uniqueCount,
    ownedConfigIndexes,
    totalNfts,
    shortenAddress,
    nftAddress: NFT_ADDRESS,
    tokenAddress: TOKEN_ADDRESS,
    swapAddress: SWAP_ADDRESS,
    collection,
    swapVisible,
    closeSwap,
    swapContract,
    signer,
    fetchOwnedNFTs,
    refreshMyNFTs,
    refreshSwapProposals,
    refreshEpisBalance,
    refreshAllRewards,
    swapProposals,
    loadingSwapProposals,
    nftContract: nftContractInstance,
    swapBlockEnabled,
    toggleSwapBlock,
    swapBlockLoading,
    mintNFT,
    collectDailyReward: triggerDailyLoginReward,
    collectRarityReward: requestFullRarityReward,
    rewardToast,
    clearRewardToast: () => setRewardToast(""),
    swapRewards,
    swapCelebration,
    triggerSwapCelebration,
    clearSwapCelebration,
    swapCancellation,
    triggerSwapCancellation,
    clearSwapCancellation,
  };
}
