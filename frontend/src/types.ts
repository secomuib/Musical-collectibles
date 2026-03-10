export type Rarity = "Common" | "Rare" | "Epic" | "Legendary";

export type Attribute = {
  trait_type: string;
  value: string | number;
};

export type DisplayMetadata = {
  name: string;
  description?: string;
  image: string;
  artist?: string;
  album?: string;
  attributes: Attribute[];
};

export type NFTCollectionItem = DisplayMetadata & {
  index: number;
  tokenURI: string;
  rarity: Rarity;
};

export type OwnedNFT = DisplayMetadata & {
  tokenId: string;
  configIndex: number;
  tokenURI: string;
  rarity: Rarity;
  owner?: string;
  txHash?: string;
  packType?: PackType;
};

export type SelectedNFT = OwnedNFT;

export type ActionButton = {
  label: string;
  color: string;
  onClick: () => void | Promise<void>;
  disabled?: boolean;
  badgeCount?: number;
};

export type RarityRewardStatus = {
  rarityId: number;
  label: Rarity;
  totalConfigs: number;
  ownedConfigs: number;
  progress: number;
  ready: boolean;
  claimed: boolean;
};

export type DailyRewardStatus = {
  ready: boolean;
  nextAvailableAt: number;
  cooldownLabel: string;
};

export type SwapRewardStatus = {
  proposalsClaimed: number;
  proposalsLimit: number;
  acceptancesClaimed: number;
  acceptancesLimit: number;
  proposalsNextReset: number;
  acceptancesNextReset: number;
  proposalsReady: boolean;
  acceptancesReady: boolean;
  proposalsCooldownLabel: string;
  acceptancesCooldownLabel: string;
};

export type SwapProposalView = {
  id: number;
  proposer: string;
  proposerTokenId: string;
  proposerMeta?: DisplayMetadata;
  proposerNft?: SelectedNFT;
  offeree: string;
  offereeTokenId: string;
  offereeMeta?: DisplayMetadata;
  offereeNft?: SelectedNFT;
  active: boolean;
};

export type SwapCelebrationView = {
  proposalId?: number;
  proposer: string;
  proposerTokenId: string;
  proposerMeta?: DisplayMetadata;
  offeree: string;
  offereeTokenId: string;
  offereeMeta?: DisplayMetadata;
  viewerRole: "proposer" | "offeree";
};

export type SwapCancellationReason = "rejected" | "cancelled" | "autoDeclined";

export type SwapCancellationView = {
  proposalId?: number;
  proposer: string;
  proposerTokenId: string;
  proposerMeta?: DisplayMetadata;
  offeree: string;
  offereeTokenId: string;
  offereeMeta?: DisplayMetadata;
  viewerRole: "proposer";
  reason: SwapCancellationReason;
};

export enum PackType {
  Standard = 0,
  Premium = 1,
}
