import { type CSSProperties, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";
import type { OwnedNFT, SwapRewardStatus } from "../../types";
import swapAbi from "../../abi/NFTSwap.min.json";
import { resolveIpfsUri } from "../../lib/ipfs";
import { formatProposalError, parseSwapError } from "./friendlyProposalError";
import styles from "./SwapPage.module.css";

const APPROVAL_ABI = [
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  "function setApprovalForAll(address operator, bool approved)",
] as const;

type SwapPageProps = {
  myNFTs: OwnedNFT[];
  swapContract: ethers.Contract | null;
  nftContract: ethers.Contract | null;
  signer: ethers.Signer | null;
  account?: string;
  swapAddress?: string;
  onProposalCreated?: () => Promise<void> | void;
  onRewardToast?: (message: string) => void;
  swapRewards: SwapRewardStatus;
  onClose?: () => void;
  resolveUsername?: (address?: string | null) => string | null;
  fetchUsername?: (address: string) => Promise<string | null>;
  lookupAddressByUsername?: (value: string) => Promise<string | null>;
  blockSwapsEnabled?: boolean;
  onToggleSwapBlock?: () => Promise<void> | void;
  blockSwapsLoading?: boolean;
};

// Type guard to check if the swap contract has createProposal method
function hasCreateProposal(
  value: any,
): value is {
  createProposal: (myTokenId: bigint, offeree: string, otherTokenId: bigint) => Promise<any>;
} {
  return !!value && typeof (value as any).createProposal === "function";
}

// SwapPage component allows users to create NFT swap proposals.
export function SwapPage({
  myNFTs,
  swapContract,
  nftContract,
  signer,
  account,
  swapAddress,
  onProposalCreated,
  onRewardToast,
  swapRewards,
  onClose,
  resolveUsername,
  fetchUsername,
  lookupAddressByUsername,
  blockSwapsEnabled = false,
  onToggleSwapBlock,
  blockSwapsLoading = false,
}: SwapPageProps) {
  const [myTokenId, setMyTokenId] = useState("");
  const [offereeAddress, setOffereeAddress] = useState("");
  const [offereeTokenId, setOffereeTokenId] = useState("");
  const [offereeTokens, setOffereeTokens] = useState<string[]>([]);
  const [offereeDetails, setOffereeDetails] = useState<Record<string, { name: string; image?: string }>>({});
  const [loadingOfferee, setLoadingOfferee] = useState(false);
  const [offereeFetchError, setOffereeFetchError] = useState("");
  const [offereeRefreshNonce, setOffereeRefreshNonce] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [offereeUsername, setOffereeUsername] = useState<string | null>(null);
  const [offereeResolvedAddress, setOffereeResolvedAddress] = useState("");
  const [offereeResolutionError, setOffereeResolutionError] = useState("");
  const [resolvingOfferee, setResolvingOfferee] = useState(false);
  const [myDropdownOpen, setMyDropdownOpen] = useState(false);
  const [buddyDropdownOpen, setBuddyDropdownOpen] = useState(false);
  const [bannerMessage, setBannerMessage] = useState("");
  const myDropdownRef = useRef<HTMLDivElement | null>(null);
  const buddyDropdownRef = useRef<HTMLDivElement | null>(null);

  const sortedNFTs = useMemo(
    () => [...myNFTs].sort((a, b) => {
      const aId = BigInt(a.tokenId);
      const bId = BigInt(b.tokenId);
      if (aId === bId) return 0;
      return aId < bId ? 1 : -1; // Latest minted (highest id) first
    }),
    [myNFTs],
  );

  const selectedMyNFT = useMemo(
    () => sortedNFTs.find((nft) => nft.tokenId === myTokenId) ?? null,
    [sortedNFTs, myTokenId],
  );

  const normalizedAccount = useMemo(() => (account ?? "").toLowerCase(), [account]);

  const offereeAddressPreview = useMemo(() => {
    const trimmed = offereeAddress.trim();
    if (!trimmed) return "Swap buddy not set";
    if (ethers.isAddress(trimmed)) {
      return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
    }
    if (offereeResolvedAddress) {
      return `${trimmed} · ${offereeResolvedAddress.slice(0, 6)}...${offereeResolvedAddress.slice(-4)}`;
    }
    return trimmed;
  }, [offereeAddress, offereeResolvedAddress]);

  const offereeDisplayName = offereeUsername ?? offereeAddressPreview;

  const hasResolvedOfferee = useMemo(() => Boolean(offereeResolvedAddress), [offereeResolvedAddress]);

  const handleManualRefreshOfferee = useCallback(() => {
    if (!hasResolvedOfferee || loadingOfferee || submitting || resolvingOfferee) return;
    setOffereeRefreshNonce((nonce) => nonce + 1);
  }, [hasResolvedOfferee, loadingOfferee, submitting, resolvingOfferee]);

  // Auto-dismiss errors after a short delay.
  useEffect(() => {
    if (!errorMessage) return;
    const handle = window.setTimeout(() => setErrorMessage(""), 5000);
    return () => window.clearTimeout(handle);
  }, [errorMessage]);

  const selectMyNFT = useCallback(
    (tokenId: string, event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      setMyTokenId(tokenId);
      setMyDropdownOpen(false);
    },
    [setMyTokenId, setMyDropdownOpen],
  );

  const selectBuddyToken = useCallback(
    (tokenId: string, event: MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      setOffereeTokenId(tokenId);
      setBuddyDropdownOpen(false);
    },
    [setOffereeTokenId, setBuddyDropdownOpen],
  );

  const offereeTokenLabel = useMemo(() => {
    if (!offereeTokenId) return "Token not selected";
    const detail = offereeDetails[offereeTokenId];
    return detail ? `#${offereeTokenId} · ${detail.name}` : `#${offereeTokenId}`;
  }, [offereeTokenId, offereeDetails]);

  const offereeCollectionSummary = useMemo(() => {
    if (!offereeAddress.trim()) {
      return "Add your swap buddy to preview their collection.";
    }
    if (resolvingOfferee) {
      return "Looking up that username...";
    }
    if (!hasResolvedOfferee) {
      return "Enter a valid swap buddy wallet or username to preview their collection.";
    }
    if (loadingOfferee) {
      return "Summoning your buddy's collectibles…";
    }
    if (offereeFetchError) {
      return offereeFetchError;
    }
    if (offereeTokens.length === 0) {
      return "This swap buddy doesn't hold any collectibles from this drop.";
    }
    return `${offereeTokens.length} collectibles detected for your buddy.`;
  }, [offereeAddress, resolvingOfferee, hasResolvedOfferee, loadingOfferee, offereeTokens, offereeFetchError]);

  useEffect(() => {
    let cancelled = false;
    const resolveInput = async () => {
      const trimmed = offereeAddress.trim();
      if (!trimmed) {
        setOffereeResolvedAddress("");
        setOffereeResolutionError("");
        return;
      }
      if (ethers.isAddress(trimmed)) {
        setOffereeResolvedAddress(ethers.getAddress(trimmed));
        setOffereeResolutionError("");
        return;
      }
      if (!lookupAddressByUsername) {
        setOffereeResolvedAddress("");
        setOffereeResolutionError("Enter a valid wallet or username.");
        return;
      }
      setResolvingOfferee(true);
      try {
        const resolved = await lookupAddressByUsername(trimmed);
        if (cancelled) return;
        if (resolved) {
          setOffereeResolvedAddress(resolved);
          setOffereeResolutionError("");
        } else {
          setOffereeResolvedAddress("");
          setOffereeResolutionError("We couldn't find that username.");
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to resolve swap buddy identifier", err);
          setOffereeResolvedAddress("");
          setOffereeResolutionError("We couldn't resolve that username.");
        }
      } finally {
        if (!cancelled) {
          setResolvingOfferee(false);
        }
      }
    };
    void resolveInput();
    return () => {
      cancelled = true;
    };
  }, [offereeAddress, lookupAddressByUsername]);

  useEffect(() => {
    if (!offereeResolvedAddress) {
      setOffereeUsername(null);
      return;
    }
    setOffereeUsername(resolveUsername?.(offereeResolvedAddress) ?? null);
    if (!fetchUsername) return;
    let cancelled = false;
    const syncBuddyName = async () => {
      try {
        const latest = await fetchUsername(offereeResolvedAddress);
        if (!cancelled) {
          setOffereeUsername(latest);
        }
      } catch {
        if (!cancelled) {
          setOffereeUsername((prev) => prev ?? null);
        }
      }
    };
    void syncBuddyName();
    return () => {
      cancelled = true;
    };
  }, [offereeResolvedAddress, resolveUsername, fetchUsername]);

  useEffect(() => {
    if (sortedNFTs.length === 0) {
      setMyTokenId("");
      return;
    }
    setMyTokenId((prev) => {
      if (prev && sortedNFTs.some((nft) => nft.tokenId === prev)) {
        return prev;
      }
      return sortedNFTs[0].tokenId;
    });
  }, [sortedNFTs]);

  useEffect(() => {
    if (myDropdownOpen) {
      setMyDropdownOpen(false);
    }
  }, [myTokenId]);

  useEffect(() => {
    if (buddyDropdownOpen) {
      setBuddyDropdownOpen(false);
    }
  }, [offereeTokenId]);

  useEffect(() => {
    let cancelled = false;

    const fetchOffereeTokens = async () => {
      if (!nftContract || !offereeResolvedAddress) {
        setOffereeTokens([]);
        setOffereeDetails({});
        setOffereeTokenId("");
        setOffereeFetchError("");
        return;
      }

      setLoadingOfferee(true);
      setOffereeFetchError("");
      try {
        const balance: bigint = await nftContract.balanceOf(offereeResolvedAddress);
        const tokens: string[] = [];
        const details: Record<string, { name: string; image?: string }> = {};
        for (let i = 0n; i < balance; i++) {
          const tokenId: bigint = await nftContract.tokenOfOwnerByIndex(offereeResolvedAddress, i);
          const tokenIdStr = tokenId.toString();
          tokens.push(tokenIdStr);
          let entry: { name: string; image?: string } = { name: `Token ${tokenIdStr}` };
          try {
            const tokenUri: string = await nftContract.tokenURI(tokenId);
            const response = await fetch(resolveIpfsUri(tokenUri));
            if (response.ok) {
              const metadata = await response.json();
              const resolvedImage =
                typeof metadata?.image === "string" ? resolveIpfsUri(metadata.image as string) : undefined;
              entry = {
                name: typeof metadata?.name === "string" ? String(metadata.name) : `Token ${tokenIdStr}`,
                image: resolvedImage,
              };
            }
          } catch (err) {
            console.warn(`Failed to load metadata for token ${tokenIdStr}`, err);
          }
          details[tokenIdStr] = entry;
        }
        if (!cancelled) {
          setOffereeTokens(tokens);
          setOffereeDetails(details);
          if (tokens.length > 0) {
            setOffereeTokenId((prev) => (prev && tokens.includes(prev) ? prev : tokens[0]));
          } else {
            setOffereeTokenId("");
            setOffereeFetchError("This swap buddy doesn't hold collectibles from this drop yet.");
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load offeree tokens", err);
          setOffereeTokens([]);
          setOffereeDetails({});
          setOffereeTokenId("");
          setOffereeFetchError("We could not load that swap buddy. Double-check the wallet or username and try again.");
        }
      } finally {
        if (!cancelled) {
          setLoadingOfferee(false);
        }
      }
    };

    void fetchOffereeTokens();
    return () => {
      cancelled = true;
    };
  }, [offereeResolvedAddress, nftContract, offereeRefreshNonce]);

  const getSwapInstance = useCallback(() => {
    if (swapContract) {
      if (signer) {
        try {
          return swapContract.connect(signer);
        } catch (err) {
          console.warn("Failed to connect existing swap contract with signer; using original instance", err);
        }
      }
      return swapContract;
    }
    if (swapAddress && signer) {
      try {
        return new ethers.Contract(swapAddress, swapAbi, signer);
      } catch (err) {
        console.error("Failed to instantiate swap contract from address", err);
      }
    }
    return null;
  }, [swapContract, swapAddress, signer]);

  const ensureSwapApproval = useCallback(async () => {
    if (!signer || !nftContract) {
      setErrorMessage("Connect your wallet before approving the swap.");
      return false;
    }

    try {
      const swapInstance = getSwapInstance();
      if (!swapInstance) {
        setErrorMessage("The swap contract could not be found.");
        return false;
      }

      const operator =
        (typeof swapInstance.getAddress === "function" ? await swapInstance.getAddress() : undefined) ??
        (swapInstance as any)?.target ??
        (swapInstance as any)?.address ??
        swapAddress;

      if (!operator || !ethers.isAddress(operator)) {
        setErrorMessage("Swap contract address unavailable.");
        return false;
      }

      const ownerAddress = await signer.getAddress();
      const nftAddress =
        (typeof nftContract.getAddress === "function" ? await nftContract.getAddress() : undefined) ??
        (nftContract as any)?.target ??
        (nftContract as any)?.address;
      if (!nftAddress || !ethers.isAddress(nftAddress)) {
        setErrorMessage("NFT contract address unavailable.");
        return false;
      }

      const approvalContract = new ethers.Contract(nftAddress, APPROVAL_ABI, signer);

      const alreadyApproved: boolean = await approvalContract.isApprovedForAll(ownerAddress, operator);
      if (alreadyApproved) return true;

      setStatusMessage("Enabling the swap contract (one-time signature)...");
      const approvalTx = await approvalContract.setApprovalForAll(operator, true);
      await approvalTx.wait();
      setStatusMessage("Approval completed. Continue with the operation...");
      return true;
    } catch (err: any) {
      if (err?.code === 4001) {
        setErrorMessage("Approval cancelled by the user.");
      } else {
        const readable = parseSwapError(err);
        setErrorMessage(`We could not approve the swap: ${readable}`);
        console.error("Swap approval failed (proposer)", err);
      }
      setStatusMessage("");
      return false;
    }
  }, [nftContract, signer, getSwapInstance, swapAddress]);

  const handleCreateProposal = async () => {
    if (!signer || !nftContract) {
      setErrorMessage("Connect your wallet to use the swap desk.");
      return;
    }

    setErrorMessage("");
    setStatusMessage("");

    if (!myTokenId) {
      setErrorMessage("Select the NFT you want to offer.");
      return;
    }

    if (!offereeResolvedAddress) {
      setErrorMessage("Enter a valid swap buddy wallet or username.");
      return;
    }

    if (!swapRewards.proposalsReady) {
      setErrorMessage("Swap proposal rewards are on cooldown. You've hit today's limit of 10. Try again in 24 hours.");
      return;
    }

    if (normalizedAccount && offereeResolvedAddress.toLowerCase() === normalizedAccount) {
      setErrorMessage("You cannot trade with yourself. Enter a different swap buddy wallet or username.");
      return;
    }

    if (!offereeTokenId) {
      setErrorMessage("Choose the NFT you want to receive.");
      return;
    }

    let myTokenIdBn: bigint;
    let otherTokenIdBn: bigint;
    try {
      myTokenIdBn = BigInt(myTokenId.trim());
      otherTokenIdBn = BigInt(offereeTokenId.trim());
    } catch {
      setErrorMessage("IDs must be whole numbers.");
      return;
    }

    try {
      setSubmitting(true);
      const approved = await ensureSwapApproval();
      if (!approved) {
        setSubmitting(false);
        return;
      }
      const swapInstance = getSwapInstance();
      if (!swapInstance || !hasCreateProposal(swapInstance)) {
        setErrorMessage("Swap contract unavailable; check the configuration.");
        setSubmitting(false);
        return;
      }
      if (typeof (swapInstance as any).isSwapBlocked === "function") {
        const offereeBlocked: boolean = await (swapInstance as any).isSwapBlocked(offereeResolvedAddress);
        if (offereeBlocked) {
          setErrorMessage("That collector currently blocks swap proposals.");
          setStatusMessage("");
          setSubmitting(false);
          return;
        }
      }

      if (
        typeof (swapInstance as any).hasActiveProposal === "function" &&
        normalizedAccount &&
        normalizedAccount.length > 0
      ) {
        const duplicate: boolean = await (swapInstance as any).hasActiveProposal(
          normalizedAccount,
          myTokenIdBn,
          offereeResolvedAddress,
          otherTokenIdBn,
        );
        if (duplicate) {
          setErrorMessage("You have already made this same proposal. Cancel the previous one or wait for it to finish before creating another.");
          setStatusMessage("");
          setSubmitting(false);
          return;
        }
      }

      setStatusMessage("Confirm the transaction in your wallet...");
      const tx = await swapInstance.createProposal(myTokenIdBn, offereeResolvedAddress, otherTokenIdBn);
      setStatusMessage("Waiting for on-chain confirmation...");
      await tx.wait();
      setStatusMessage("Proposal created successfully.");
      if (onRewardToast) {
        onRewardToast("You earned 1 EPIS for creating this swap proposal.");
      }
      if (onProposalCreated) {
        await onProposalCreated();
      }
    } catch (err: any) {
      if (err?.code === 4001) {
        setErrorMessage("Transaction cancelled by the user.");
      } else {
        const readable = parseSwapError(err);
        if (readable.toLowerCase().includes("cooldown")) {
          setErrorMessage("Swap proposal rewards are on cooldown. You've hit today's limit of 10. Try again in 24 hours.");
        } else {
          setErrorMessage(formatProposalError(err));
        }
        console.error("Create proposal failed", err);
      }
      setStatusMessage("");
    } finally {
      setSubmitting(false);
    }
  };

  const createDisabled =
    submitting ||
    sortedNFTs.length === 0 ||
    !hasResolvedOfferee ||
    !offereeTokenId ||
    loadingOfferee ||
    resolvingOfferee;

  const selectedBuddyDetail = offereeTokenId ? offereeDetails[offereeTokenId] : undefined;

  const renderPreviewCard = (label: string, image: string | undefined, title: string, subtitle?: string) => {
    return (
      <div key={label} className={styles.previewCard}>
        <div 
          className={styles.previewImage} 
          style={image ? { backgroundImage: `url(${image})` } : undefined}
        >
          {!image && <span>Image unavailable</span>}
        </div>
        <p className={styles.previewLabel}>{label}</p>
        <h4 className={styles.previewTitle}>{title}</h4>
        {subtitle && <p className={styles.previewSubtitle}>{subtitle}</p>}
      </div>
    );
  };

  // Close dropdowns when clicking outside them
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (myDropdownRef.current && !myDropdownRef.current.contains(event.target as Node)) {
        setMyDropdownOpen(false);
      }
      if (buddyDropdownRef.current && !buddyDropdownRef.current.contains(event.target as Node)) {
        setBuddyDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  useEffect(() => {
    if (sortedNFTs.length === 0 || submitting) {
      setMyDropdownOpen(false);
    }
  }, [sortedNFTs.length, submitting]);

  useEffect(() => {
    if (offereeTokens.length === 0 || submitting || !hasResolvedOfferee) {
      setBuddyDropdownOpen(false);
    }
  }, [offereeTokens.length, submitting, hasResolvedOfferee]);


  return (
    <div className={styles.container}>
      <div className={styles.topGlow} />
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <p className={styles.headerBadge}>Swap module</p>
          <h1 className={styles.headerTitle}>Create your NFT trade</h1>
          <p className={styles.headerParagraph}>
            Build a bespoke trade: pick the collectible you are offering, add your swap buddy's wallet or username, and select the NFT
            you want in return.
          </p>
          <p className={styles.headerNote}>
            {`Usage today: ${swapRewards.proposalsClaimed}/${swapRewards.proposalsLimit} proposals · ${swapRewards.acceptancesClaimed}/${swapRewards.acceptancesLimit} acceptances (daily cap).`}
          </p>
        </div>
        {onClose && (
          <div className={styles.headerActions}>
            <button
              type="button"
              onClick={onClose}
              className={styles.closeButton}
            >
              Back to gallery
            </button>
            {typeof onToggleSwapBlock === "function" && (
              <div className={styles.blockSwapsWrapper}>
                <button
                  type="button"
                  onClick={() => {
                    void onToggleSwapBlock();
                    if (!blockSwapsEnabled) {
                      setBannerMessage("Now you won't receive new proposals!");
                    } else {
                      setBannerMessage("");
                    }
                  }}
                  className={`${styles.blockSwapsButton} ${
                    blockSwapsEnabled ? styles.blockSwapsButtonActive : ""
                  }`}
                  disabled={blockSwapsLoading}
                  aria-pressed={blockSwapsEnabled}
                >
                  {blockSwapsLoading
                    ? "Updating…"
                    : blockSwapsEnabled
                      ? "Swaps blocked"
                      : "Block swaps"}
                </button>
                {bannerMessage && (
                  <p className={styles.inlineNotice} role="status">
                    {bannerMessage}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      <section className={styles.section}>
        <div className={styles.sectionGlowTop} />
        <div className={styles.sectionGlowBottom} />

        <div className={styles.sectionStack}>
          <div className={styles.formCard}>
            <h2 className={styles.formLabel}>Create proposal</h2>
            <p className={styles.formLead}>
              Select what you are offering, add your swap buddy, and choose the collectible you would like to receive.
            </p>
            <div className={styles.fieldStack}>
              <label className={styles.formLabel}>
                Your NFT
                <div className={styles.selectGlowWrapper} ref={myDropdownRef}>
                  <div className={styles.selectShell} aria-disabled={submitting || sortedNFTs.length === 0}>
                    <button
                      type="button"
                      className={styles.selectTrigger}
                      aria-haspopup="listbox"
                      aria-expanded={myDropdownOpen}
                      disabled={submitting || sortedNFTs.length === 0}
                      onClick={() => {
                        if (sortedNFTs.length === 0 || submitting) return;
                        setMyDropdownOpen((open) => !open);
                      }}
                    >
                      <span className={styles.selectTriggerLabel}>
                        {selectedMyNFT
                          ? `#${selectedMyNFT.tokenId} - ${selectedMyNFT.name}`
                          : sortedNFTs.length === 0
                            ? "You do not have NFTs available"
                            : "Select your NFT"}
                      </span>
                      <span className={styles.selectArrow} aria-disabled={submitting || sortedNFTs.length === 0}>▾</span>
                    </button>
                    {myDropdownOpen && sortedNFTs.length > 0 && (
                      <ul className={styles.selectMenu} role="listbox">
                        {sortedNFTs.map((nft) => (
                          <li key={nft.tokenId}>
                            <button
                              type="button"
                              className={styles.selectOption}
                              onClick={(event) => selectMyNFT(nft.tokenId, event)}
                              aria-selected={nft.tokenId === myTokenId}
                            >
                              #{nft.tokenId} - {nft.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className={styles.selectGlowBackdrop} />
                </div>
              </label>

              <label className={styles.formLabel}>
                Swap buddy (wallet or username)
                <div className={styles.selectGlowWrapper}>
                  <div className={styles.walletWrapper}>
                    <input
                      type="text"
                      value={offereeAddress}
                      onChange={(event) => setOffereeAddress(event.target.value)}
                      placeholder="Wallet or username"
                      className={styles.walletInputField}
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      onClick={handleManualRefreshOfferee}
                      className={styles.walletRefreshButton}
                      disabled={!hasResolvedOfferee || loadingOfferee || submitting || resolvingOfferee}
                      title="Refresh swap buddy NFTs"
                      aria-label="Refresh swap buddy NFTs"
                    >
                      {loadingOfferee ? "…" : "↻"}
                    </button>
                  </div>
                  <div className={styles.selectGlowBackdrop} />
                </div>
                {resolvingOfferee && (
                  <div className={styles.resolvingText}>
                    <span>Resolving…</span>
                  </div>
                )}
                {offereeResolutionError && (
                  <p className={styles.resolutionError}>{offereeResolutionError}</p>
                )}
              </label>

              <label className={styles.formLabel}>
                Swap buddy drop
                <div className={styles.buddyDropContent}>
                  {!hasResolvedOfferee ? (
                    <div className={styles.helperBox}>
                      {offereeAddress.trim()
                        ? offereeResolutionError || "Enter a valid swap buddy wallet or username above to load eligible NFTs."
                        : "Share your buddy's wallet or username to continue."}
                    </div>
                  ) : loadingOfferee ? (
                    <div className={styles.helperBox}>Calling your buddy's collection...</div>
                  ) : offereeFetchError ? (
                    <div className={styles.helperErrorBox}>{offereeFetchError}</div>
                  ) : offereeTokens.length > 0 ? (
                    <div className={styles.selectGlowWrapper} ref={buddyDropdownRef}>
                      <div className={styles.selectShell} aria-disabled={submitting}>
                        <button
                          type="button"
                          className={styles.selectTrigger}
                          aria-haspopup="listbox"
                          aria-expanded={buddyDropdownOpen}
                          disabled={submitting}
                          onClick={() => {
                            if (submitting) return;
                            setBuddyDropdownOpen((open) => !open);
                          }}
                        >
                          <span className={styles.selectTriggerLabel}>
                            {offereeTokenId
                              ? `#${offereeTokenId}${offereeDetails[offereeTokenId]?.name ? ` · ${offereeDetails[offereeTokenId]?.name}` : ""}`
                              : "Choose a buddy token"}
                          </span>
                          <span className={styles.selectArrow} aria-disabled={submitting}>▾</span>
                        </button>
                        {buddyDropdownOpen && offereeTokens.length > 0 && (
                          <ul className={styles.selectMenu} role="listbox">
                            {offereeTokens.map((token) => (
                              <li key={token}>
                                <button
                                  type="button"
                                  className={styles.selectOption}
                                  onClick={(event) => selectBuddyToken(token, event)}
                                  aria-selected={token === offereeTokenId}
                                >
                                  #{token}
                                  {offereeDetails[token]?.name ? ` · ${offereeDetails[token]?.name}` : ""}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className={styles.selectGlowBackdrop} />
                    </div>
                  ) : (
                    <div className={styles.helperBox}>This swap buddy doesn't hold collectibles from this drop yet.</div>
                  )}
            </div>
          </label>

            </div>
          </div>

          <p className={styles.refreshTip}>Tip: tap the refresh button if these aren't your buddy's NFTs.</p>

          <div className={styles.summaryShell}>
            <p className={styles.summaryHeader}>Trade overview</p>
            <div className={styles.previewCardsWrapper}>
              {renderPreviewCard(
                "You send",
                selectedMyNFT?.image,
                selectedMyNFT ? `#${selectedMyNFT.tokenId} · ${selectedMyNFT.name}` : "Select your NFT",
                selectedMyNFT?.album ?? selectedMyNFT?.artist ?? "Pick something from your wallet",
              )}
              {renderPreviewCard(
                "You receive",
                selectedBuddyDetail?.image,
                offereeTokenId
                  ? `#${offereeTokenId} · ${selectedBuddyDetail?.name ?? "Token"}`
                  : "Choose a buddy token",
                offereeTokenId ? offereeCollectionSummary : "Your buddy's NFTs will appear here",
              )}
            </div>
            <div className={styles.summaryFooter}>
              <span className={styles.summaryFooterLabel}>Swap buddy</span>
              <span className={styles.summaryFooterAddress}>
                {offereeDisplayName}
              </span>
              <span>{offereeCollectionSummary}</span>
            </div>
          </div>

          {statusMessage && <div className={styles.status}>{statusMessage}</div>}

          {errorMessage && <div className={styles.error}>{errorMessage}</div>}

          <button
            type="button"
            onClick={handleCreateProposal}
            className={styles.actionButton}
            disabled={createDisabled}
          >
            {submitting ? "Creating proposal..." : "Create proposal"}
          </button>
        </div>
      </section>
    </div>
  );
}
