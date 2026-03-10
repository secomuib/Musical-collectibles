import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { isAddress } from "ethers";
import { MainLayout } from "./components/MainLayout";
import { EpisBalanceBadge } from "./components/EpisBalanceBadge";
import { PageTitle } from "./components/PageTitle";
import { InfoPanel } from "./components/InfoPanel";
import { ActionButtonsBar } from "./components/ActionButtonsBar";
import { PackOpeningModal } from "./components/PackOpeningModal";
import { MintPackModal } from "./components/MintPackModal";
import { CollectionGrid } from "./components/CollectionGrid";
import { FullCollectionModal } from "./components/FullCollectionModal";
import { SelectedNFTModal } from "./components/SelectedNFTModal";
import { SiteFooter } from "./components/SiteFooter";
import { SwapCancellationModal, SwapCelebrationModal, SwapHistoryModal, SwapList, SwapPage } from "./components/swap";
import { WalletStatusCard } from "./components/WalletStatusCard";
import { RewardsModal } from "./components/RewardsModal";
import topControlsStyles from "./components/TopControls.module.css";
import usernameModalStyles from "./components/UsernameModal.module.css";
import swapHistoryStyles from "./components/swap/SwapHistoryModal.module.css";
import { useNftApp } from "./hooks/useNftApp";
import { useUsername } from "./hooks/useUsername";
import type { OwnedNFT } from "./types";
import { PackType } from "./types";

type UsernameModalProps = {
  visible: boolean;
  isBusy: boolean;
  onSubmit: (name: string) => Promise<unknown>;
  onSkip: () => void;
  currentUsername?: string | null;
  initialValue?: string;
  skipLabel?: string;
};

// Modal component for setting a username
function UsernameModal({
  visible,
  isBusy,
  onSubmit,
  onSkip,
  currentUsername,
  initialValue,
  skipLabel,
}: UsernameModalProps) {
  const [value, setValue] = useState(initialValue ?? currentUsername ?? "");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) {
      setValue("");
      setError("");
      setStatus("");
      setSubmitting(false);
      return;
    }
    setValue(initialValue ?? currentUsername ?? "");
  }, [visible, initialValue, currentUsername]);

  if (!visible) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || isBusy) return;
    const trimmed = value.trim();
    if (!trimmed) {
      setError("Pick a username to continue.");
      return;
    }
    if (trimmed.length >= 32) {
      setError("Keep it under 32 characters.");
      return;
    }
    if (
      currentUsername &&
      trimmed.toLowerCase() === currentUsername.toLowerCase()
    ) {
      setError("Choose a different username than your current one.");
      return;
    }
    setSubmitting(true);
    setError("");
    setStatus("");
    try {
      await onSubmit(trimmed);
      setStatus("Username saved! You can always update it later.");
    } catch (err: any) {
      const message = err?.message ?? "We could not save that username.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const buttonBusy = submitting || isBusy;
  const secondaryLabel = skipLabel ?? "Maybe later";

  return (
    <div className={usernameModalStyles.modal}>
      <div className={usernameModalStyles.heading}>
        <p className={usernameModalStyles.eyebrow}>
          Choose your username 🎵
        </p>
        <h3 className={usernameModalStyles.title}>
          Let other collectors find you easily
        </h3>
      </div>

      <form
        onSubmit={handleSubmit}
        className={usernameModalStyles.form}
      >
        <input
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="e.g. vinylqueen"
          className={usernameModalStyles.input}
        />
        <div className={usernameModalStyles.actions}>
          <button
            type="submit"
            disabled={buttonBusy}
            className={usernameModalStyles.primaryButton}
          >
            {buttonBusy ? "Saving…" : "Save username"}
          </button>
          <button
            type="button"
            onClick={onSkip}
            className={usernameModalStyles.secondaryButton}
          >
            {secondaryLabel}
          </button>
        </div>
      </form>

      {error && (
        <p className={`${usernameModalStyles.message} ${usernameModalStyles.error}`}>
          {error}
        </p>
      )}
      {status && !error && (
        <p className={`${usernameModalStyles.message} ${usernameModalStyles.status}`}>
          {status}
        </p>
      )}
      <p className={usernameModalStyles.note}>
        Usernames sync on-chain and are limited to fewer than 32 characters.
      </p>
    </div>
  );
}

// Main application component
function App() {
  const {
    status,
    address,
    myNFTs,
    loadingNFTs,
    actionButtons,
    showOpening,
    openingPackType,
    recentlyMinted,
    lastTxHash,
    handleMintModalClose,
    fullCollectionVisible,
    openFullCollection,
    closeFullCollection,
    selectedNFT,
    selectNFT,
    clearSelectedNFT,
    uniqueCount,
    ownedConfigIndexes,
    totalNfts,
    maxSupply,
    shortenAddress,
    nftAddress,
    tokenAddress,
    swapAddress,
    collection,
    swapVisible,
    closeSwap,
    swapContract,
    refreshMyNFTs,
    refreshSwapProposals,
    refreshEpisBalance,
    refreshAllRewards,
    swapProposals,
    loadingSwapProposals,
    nftContract,
    swapBlockEnabled,
    toggleSwapBlock,
    swapBlockLoading,
    episBalance,
    signer,
    fetchOwnedNFTs,
    dailyRewardStatus,
    rarityRewards,
    mintNFT,
    collectDailyReward,
    collectRarityReward,
    rewardsReadyCount,
    rewardToast,
    clearRewardToast,
    swapRewards,
    swapCelebration,
    triggerSwapCelebration,
    triggerSwapCancellation,
    clearSwapCelebration,
    swapCancellation,
    clearSwapCancellation,
    refreshMaxSupply,
  } = useNftApp();
  const [searchAddress, setSearchAddress] = useState<string>("");
  const [externalOwner, setExternalOwner] = useState<string | null>(null);
  const [externalNFTs, setExternalNFTs] = useState<OwnedNFT[]>([]);
  const [externalLoading, setExternalLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [usernamePromptDismissed, setUsernamePromptDismissed] = useState(false);
  const [usernameModalForced, setUsernameModalForced] = useState(false);
  const [externalUsername, setExternalUsername] = useState<string | null>(null);
  const [swapHistoryOpen, setSwapHistoryOpen] = useState(false);
  const [rewardsVisible, setRewardsVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [packModalOpen, setPackModalOpen] = useState(false);
  const showProposalRewardToast = useCallback(() => {
    if (!swapRewards.proposalsReady) return;
    setToastMessage("You earned 1 EPIS for creating this swap proposal.");
  }, [swapRewards]);
  const showAcceptanceRewardToast = useCallback(() => {
    if (!swapRewards.acceptancesReady) return;
    setToastMessage("You earned 3 EPIS for completing this swap.");
  }, [swapRewards]);
  const openPackSelect = useCallback(() => setPackModalOpen(true), []);
  const closePackSelect = useCallback(() => setPackModalOpen(false), []);
  const handlePackConfirm = useCallback(
    async (packType: PackType) => {
      setPackModalOpen(false);
      await mintNFT(packType);
    },
    [mintNFT],
  );

  const {
    username,
    isLoading: usernameLoading,
    registerUsername,
    fetchUsername,
    resolveUsername,
    lookupAddressByUsername,
    ready: usernameReady,
    registryAddress: userRegistryAddress,
  } = useUsername({ address, signer });

  const isViewingExternal = Boolean(externalOwner);
  const displayedItems = isViewingExternal ? externalNFTs : myNFTs;
  const gridLoading = isViewingExternal ? externalLoading : loadingNFTs;
  const emptyMessage = isViewingExternal ? "This wallet does not own NFTs in this collection." : undefined;
  const loadingMessage = isViewingExternal ? "Fetching NFTs for this wallet..." : undefined;
  const gridWalletConnected = isViewingExternal ? true : Boolean(address);
  const statusIsWarning = status.startsWith("[Warn]");
  const cleanStatusText = statusIsWarning ? status.replace("[Warn]", "").trim() : status;
  const statusMessage = statusIsWarning && cleanStatusText ? `Warning: ${cleanStatusText}` : cleanStatusText;

  useEffect(() => {
    setUsernamePromptDismissed(false);
    setUsernameModalForced(false);
  }, [address]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage("");
    }, 5000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!searchError) return;
    const timer = setTimeout(() => setSearchError(""), 4000);
    return () => clearTimeout(timer);
  }, [searchError]);

  useEffect(() => {
    if (!externalOwner) {
      setExternalUsername(null);
      return;
    }
    setExternalUsername(resolveUsername(externalOwner) ?? null);
    let cancelled = false;
    const syncExternal = async () => {
      try {
        const latest = await fetchUsername(externalOwner);
        if (!cancelled) {
          setExternalUsername(latest);
        }
      } catch {
        if (!cancelled) {
          setExternalUsername((prev) => prev ?? null);
        }
      }
    };
    void syncExternal();
    return () => {
      cancelled = true;
    };
  }, [externalOwner, resolveUsername, fetchUsername]);

  const handleSearchSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchAddress.trim();
    setSearchAddress("");
    if (!trimmed) {
      setSearchError("Please enter a wallet address or username.");
      setExternalOwner(null);
      setExternalNFTs([]);
      setExternalUsername(null);
      return;
    }
    let resolvedAddress = trimmed;
    if (!isAddress(trimmed)) {
      const match = await lookupAddressByUsername(trimmed);
      if (!match) {
        setSearchError("We couldn't find that wallet or username.");
        setExternalOwner(null);
        setExternalNFTs([]);
        setExternalUsername(null);
        return;
      }
      resolvedAddress = match;
    }
    if (address && resolvedAddress.toLowerCase() === address.toLowerCase()) {
      setSearchError("Please search for a different wallet.");
      setExternalOwner(null);
      setExternalNFTs([]);
      setExternalUsername(null);
      return;
    }

    try {
      setExternalLoading(true);
      setSearchError("");
      setExternalUsername(null);
      const owned = await fetchOwnedNFTs(resolvedAddress);
      setExternalNFTs(owned);
      setExternalOwner(resolvedAddress);
    } catch (err) {
      console.error("Failed to fetch NFTs for address", err);
      setSearchError("We could not load that collection. Please double-check the address and try again.");
      setExternalOwner(null);
      setExternalNFTs([]);
      setExternalUsername(null);
    } finally {
      setExternalLoading(false);
    }
  };

  const handleResetView = () => {
    setExternalOwner(null);
    setExternalNFTs([]);
    setExternalUsername(null);
    setSearchError("");
  };

  const activeWalletAddress = isViewingExternal ? externalOwner : address ?? null;
  const activeWalletName = isViewingExternal ? externalUsername : username;
  const walletTitle = activeWalletAddress
    ? activeWalletName
      ? `${activeWalletName}'s Wallet`
      : `${shortenAddress(activeWalletAddress)}'s Wallet`
    : "No wallet connected";
  const isEditingUsername = usernameModalForced && Boolean(username);
  const shouldShowUsernameModal =
    usernameModalForced ||
    Boolean(
      userRegistryAddress &&
        address &&
        !isViewingExternal &&
        usernameReady &&
        !username &&
        !usernamePromptDismissed,
    );
  const handleUsernameModalSkip = () => {
    if (usernameModalForced) {
      setUsernameModalForced(false);
    } else {
      setUsernamePromptDismissed(true);
    }
  };

  const handleEditUsernameClick = () => {
    if (!username || isViewingExternal) return;
    setUsernameModalForced((prev) => !prev);
  };

  const rewardsButton = useMemo(
    () => ({
      label: "EPIS Rewards",
      color: "#4caf50",
      onClick: () => setRewardsVisible(true),
      disabled: swapVisible,
      badgeCount: rewardsReadyCount > 0 ? rewardsReadyCount : undefined,
    }),
    [rewardsReadyCount, setRewardsVisible, swapVisible],
  );

  const actionButtonsWithPack = useMemo(
    () => {
      const mapped = actionButtons.map((btn) =>
        btn.label === "Open Pack"
          ? {
              ...btn,
              onClick: openPackSelect,
            }
          : btn,
      );
      const withoutSwap = mapped.filter((btn) => btn.label !== "Swap NFT");
      const swapBtn = mapped.find((btn) => btn.label === "Swap NFT");
      return [...withoutSwap, rewardsButton, ...(swapBtn ? [swapBtn] : [])];
    },
    [actionButtons, openPackSelect, rewardsButton],
  );

  const showSearchBar = !swapVisible;

  return (
    <MainLayout>
      {/* Top bar: EPIS balance and centered search */}
      <div className={topControlsStyles.container}>
        <div className={topControlsStyles.row}>
          <div className={topControlsStyles.balance}>
            <EpisBalanceBadge balance={episBalance} connected={Boolean(address)} />
          </div>
          {showSearchBar && (
            <div className={topControlsStyles.search}>
              <form
                onSubmit={handleSearchSubmit}
                className={topControlsStyles.searchForm}
              >
                <input
                  type="text"
                  value={searchAddress}
                  onChange={(event) => setSearchAddress(event.target.value)}
                  placeholder="Search a wallet address or username"
                  className={topControlsStyles.searchInput}
                />
              </form>
            </div>
          )}
          <div className={topControlsStyles.series}>
            <button
              type="button"
              onClick={openFullCollection}
              disabled={!address}
              className={topControlsStyles.seriesButton}
              style={{
                border: "1px solid rgba(255,255,255,0.22)",
                background: address
                  ? "rgba(0,0,0,0.25)"
                  : "linear-gradient(130deg, rgba(65,52,110,0.6), rgba(40,30,70,0.6))",
                color: "#f0e6ff",
                fontSize: "0.72rem",
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                padding: "0.75rem 1.35rem",
                borderRadius: "9px",
                minHeight: "48px",
                cursor: address ? "pointer" : "not-allowed",
                backdropFilter: "blur(6px)",
                boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
                transition: "all 0.2s ease",
                opacity: address ? 1 : 0.55,
              }}
              onMouseEnter={(event) => {
                if (!address) return;
                (event.currentTarget as HTMLButtonElement).style.background = "rgba(108,76,255,0.35)";
              }}
              onMouseLeave={(event) => {
                if (!address) return;
                (event.currentTarget as HTMLButtonElement).style.background = "rgba(0,0,0,0.25)";
              }}
            >
              View Series
            </button>
          </div>
        </div>

        {showSearchBar && searchError && (
          <div style={{ textAlign: "center", width: "100%" }}>
            <span style={{ color: "#ff8a8a", fontSize: "0.85rem" }}>{searchError}</span>
          </div>
        )}
        {showSearchBar && externalOwner && (
          <div style={{ textAlign: "center", width: "100%" }}>
            <button
              type="button"
              onClick={handleResetView}
              style={{
                background: "transparent",
                border: "1px solid rgba(255,255,255,0.35)",
                color: "#fff",
                borderRadius: "12px",
                padding: "0.35rem 0.85rem",
                fontSize: "0.8rem",
                cursor: "pointer",
                backdropFilter: "blur(4px)",
              }}
            >
              Back to my collection
            </button>
          </div>
        )}
      </div>
      <PageTitle />
      <InfoPanel username={username} />
      {/* Primary actions (connect, rewards, mint, swap) */}
      <ActionButtonsBar buttons={actionButtonsWithPack} />
      <MintPackModal open={packModalOpen} onClose={closePackSelect} onConfirm={handlePackConfirm} />
      {/* Show a pack opening animation when minting */}
      {showOpening && (
        <PackOpeningModal nft={recentlyMinted} onClose={handleMintModalClose} packType={openingPackType} />
      )}

      {/* Swap panel or owned NFTs */}
      {swapVisible ? (
        <>
          <SwapPage
            myNFTs={myNFTs}
            swapContract={swapContract}
            nftContract={nftContract}
            account={address ?? ""}
            signer={signer}
            swapAddress={swapAddress}
            onRewardToast={showProposalRewardToast}
            onProposalCreated={async () => {
              await Promise.all([refreshSwapProposals(), refreshMyNFTs(), refreshEpisBalance(), refreshAllRewards()]);
            }}
            onClose={closeSwap}
            resolveUsername={resolveUsername}
            fetchUsername={fetchUsername}
            lookupAddressByUsername={lookupAddressByUsername}
            blockSwapsEnabled={swapBlockEnabled}
            onToggleSwapBlock={toggleSwapBlock}
            blockSwapsLoading={swapBlockLoading}
            swapRewards={swapRewards}
          />

          <SwapList
            proposals={swapProposals}
            loading={loadingSwapProposals}
            account={address ?? ""}
            swapContract={swapContract}
            nftContract={nftContract}
            signer={signer}
            swapAddress={swapAddress}
            onUpdated={async () => {
              await Promise.all([refreshSwapProposals(), refreshMyNFTs(), refreshEpisBalance(), refreshAllRewards()]);
            }}
            onInspectNFT={selectNFT}
            resolveUsername={resolveUsername}
            fetchUsername={fetchUsername}
            onRewardToast={showAcceptanceRewardToast}
            swapRewards={swapRewards}
            onSwapCelebration={triggerSwapCelebration}
            onSwapCancellation={triggerSwapCancellation}
          />

          <div className={swapHistoryStyles.triggerRow}>
            <button
              type="button"
              className={swapHistoryStyles.historyTriggerButton}
              onClick={() => setSwapHistoryOpen(true)}
              disabled={!address || !swapContract}
            >
              View Swap History
            </button>
          </div>

          <SwapHistoryModal
            isOpen={swapHistoryOpen}
            onClose={() => setSwapHistoryOpen(false)}
            userAddress={address}
            swapContract={swapContract}
            nftContract={nftContract}
            swapAddress={swapAddress}
            resolveUsername={resolveUsername}
            fetchUsername={fetchUsername}
          />
        </>
      ) : (
        <>
          <WalletStatusCard
            subtitle={isViewingExternal ? "Viewing wallet" : "Active wallet"}
            title={walletTitle}
            status={statusMessage}
            tone={statusIsWarning ? "warning" : "info"}
            showEditButton={!isViewingExternal && Boolean(username)}
            onEdit={handleEditUsernameClick}
          />

          <UsernameModal
            visible={shouldShowUsernameModal}
            isBusy={usernameLoading}
            onSubmit={registerUsername}
            onSkip={handleUsernameModalSkip}
            currentUsername={username}
            initialValue={isEditingUsername ? username ?? "" : ""}
            skipLabel={isEditingUsername ? "Cancel" : undefined}
          />

          <CollectionGrid
            items={displayedItems}
            loading={gridLoading}
            onSelect={selectNFT}
            isWalletConnected={gridWalletConnected}
            loadingMessage={loadingMessage}
            emptyMessage={emptyMessage}
          />
        </>
      )}

      {/* Full collection viewer */}
      <FullCollectionModal
        visible={fullCollectionVisible}
        onClose={closeFullCollection}
        address={address}
        uniqueCount={uniqueCount}
        ownedConfigIndexes={ownedConfigIndexes}
        collection={collection}
      />

      <RewardsModal
        isOpen={rewardsVisible}
        onClose={() => setRewardsVisible(false)}
        onClaimDaily={async () => {
          await collectDailyReward(signer ?? undefined, address);
          if (rewardToast) {
            setToastMessage(rewardToast);
            clearRewardToast();
          }
        }}
        onClaimRarity={async (rarityId, label) => {
          await collectRarityReward(rarityId, label, address);
          if (rewardToast) {
            setToastMessage(rewardToast);
            clearRewardToast();
          }
        }}
        daily={dailyRewardStatus}
        rarityRewards={rarityRewards}
        swapRewards={swapRewards}
      />

      {swapCelebration && (
        <SwapCelebrationModal celebration={swapCelebration} onClose={clearSwapCelebration} />
      )}

      {swapCancellation && (
        <SwapCancellationModal cancellation={swapCancellation} onClose={clearSwapCancellation} />
      )}

      {toastMessage && (
        <div
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            background: "rgba(0,0,0,0.75)",
            border: "1px solid rgba(255,255,255,0.15)",
            borderRadius: "14px",
            padding: "0.9rem 1.2rem",
            color: "#e9fbff",
            boxShadow: "0 14px 32px rgba(0,0,0,0.35)",
            zIndex: 1500,
          }}
          onClick={() => {
            setToastMessage("");
            clearRewardToast();
          }}
        >
          {toastMessage}
        </div>
      )}

      <SiteFooter />

      {/* Selected NFT details */}
      <SelectedNFTModal
        nft={selectedNFT}
        onClose={clearSelectedNFT}
        address={address}
        status={status}
        nftAddress={nftAddress}
        tokenAddress={tokenAddress}
        txHash={lastTxHash}
        maxSupply={maxSupply}
        onRefreshMaxSupply={refreshMaxSupply}
      />
    </MainLayout>
  );
}

export default App;
