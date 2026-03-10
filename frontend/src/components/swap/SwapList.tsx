import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { SelectedNFT, SwapCelebrationView, SwapCancellationView, SwapProposalView, SwapRewardStatus } from "../../types";
import swapAbi from "../../abi/NFTSwap.min.json";
import { friendlyProposalError, parseSwapError } from "./friendlyProposalError";
import styles from "./SwapList.module.css";

type SwapListProps = {
  proposals: SwapProposalView[];
  loading: boolean;
  account?: string;
  signer: ethers.Signer | null;
  swapContract: ethers.Contract | null;
  nftContract: ethers.Contract | null;
  swapAddress?: string;
  onUpdated?: () => Promise<void> | void;
  onInspectNFT?: (nft: SelectedNFT) => void;
  resolveUsername?: (address?: string | null) => string | null;
  fetchUsername?: (address: string) => Promise<string | null>;
  onRewardToast?: (message: string) => void;
  swapRewards: SwapRewardStatus;
  onSwapCelebration?: (celebration: SwapCelebrationView) => void | Promise<void>;
  onSwapCancellation?: (cancellation: SwapCancellationView) => void | Promise<void>;
};

// Shortens an Ethereum address for display (e.g., 0x1234...abcd).
function shorten(addr: string) {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

// Main component to display and manage a list of swap proposals.
export function SwapList({
  proposals,
  loading,
  account,
  swapContract,
  nftContract,
  signer,
  swapAddress,
  onUpdated,
  onInspectNFT,
  resolveUsername,
  fetchUsername,
  onRewardToast,
  swapRewards,
  onSwapCelebration,
  onSwapCancellation,
}: SwapListProps) {
  const [pending, setPending] = useState<{ id: number; action: string } | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const handleInspect = useCallback(
    (nft?: SelectedNFT) => {
      if (!nft || !onInspectNFT) return;
      onInspectNFT(nft);
    },
    [onInspectNFT],
  );

  const hasProposals = useMemo(() => proposals.length > 0, [proposals]);
  const normalizedAccount = useMemo(() => (account ? account.toLowerCase() : ""), [account]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(""), 4000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!fetchUsername) return;
    const addresses = new Set<string>();
    proposals.forEach((proposal) => {
      if (ethers.isAddress(proposal.proposer)) {
        addresses.add(proposal.proposer);
      }
      if (ethers.isAddress(proposal.offeree)) {
        addresses.add(proposal.offeree);
      }
    });
    addresses.forEach((addr) => {
      void fetchUsername(addr);
    });
  }, [proposals, fetchUsername]);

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
      setError("Connect your wallet to run swap actions.");
      return false;
    }

    try {
      const swapInstance = getSwapInstance();
      if (!swapInstance) {
        setError("The swap contract could not be found.");
        return false;
      }

      const operator =
        (typeof swapInstance.getAddress === "function" ? await swapInstance.getAddress() : undefined) ??
        (swapInstance as any)?.target ??
        (swapInstance as any)?.address ??
        swapAddress;

      if (!operator || !ethers.isAddress(operator)) {
        setError("Swap contract address unavailable.");
        return false;
      }

      const signerAddress = await signer.getAddress();
      const nftAddress =
        (typeof nftContract.getAddress === "function" ? await nftContract.getAddress() : undefined) ??
        (nftContract as any)?.target ??
        (nftContract as any)?.address;
      if (!nftAddress || !ethers.isAddress(nftAddress)) {
        setError("NFT contract address unavailable.");
        return false;
      }

      const approvalContract = new ethers.Contract(
        nftAddress,
        [
          "function isApprovedForAll(address owner, address operator) view returns (bool)",
          "function setApprovalForAll(address operator, bool approved)",
        ] as const,
        signer,
      );

      const alreadyApproved: boolean = await approvalContract.isApprovedForAll(signerAddress, operator);
      if (alreadyApproved) return true;

      setFeedback("Enabling the swap contract (firma 1 de 2)...");
      const approvalTx = await approvalContract.setApprovalForAll(operator, true);
      await approvalTx.wait();
      setFeedback("Approval confirmed. We'll now finalize the swap (2 de 2)...");
      return true;
    } catch (err: any) {
      if (err?.code === 4001) {
        setError("Approval cancelled by the user.");
      } else {
        const readable = parseSwapError(err);
        setError(`We could not approve the swap: ${readable}`);
        console.error("Swap approval failed (acceptor)", err);
      }
      return false;
    }
  }, [nftContract, signer, getSwapInstance, swapAddress]);

  const handleAction = async (proposal: SwapProposalView, action: "accept" | "reject" | "cancel") => {
    if (!signer || !nftContract) {
      setError("Connect your wallet to run swap actions.");
      return;
    }

    try {
      setError("");

      if (action === "accept") {
        if (!swapRewards.acceptancesReady) {
          setError("Swap acceptance rewards are on cooldown. You've hit today's limit of 5. Try again in 24 hours.");
          return;
        }
        const approved = await ensureSwapApproval();
        if (!approved) return;
      }

      const swapInstance = getSwapInstance();
      if (!swapInstance) {
        setError("Swap contract unavailable.");
        return;
      }

      setPending({ id: proposal.id, action });
      setFeedback(action === "accept" ? "Signing the swap..." : "Updating proposal...");

      let tx;
      if (action === "accept") {
        tx = await (swapInstance as any).acceptProposal(BigInt(proposal.id));
      } else if (action === "reject") {
        tx = await (swapInstance as any).rejectProposal(BigInt(proposal.id));
      } else {
        tx = await (swapInstance as any).cancelProposal(BigInt(proposal.id));
      }
      await tx.wait();
      setFeedback(action === "accept" ? "Swap executed successfully. You earned 3 EPIS." : "Proposal updated.");
      if (action === "accept") {
        if (onRewardToast) {
          onRewardToast("You earned 3 EPIS for completing this swap.");
        }
        if (onSwapCelebration) {
          onSwapCelebration({
            proposalId: proposal.id,
            proposer: proposal.proposer,
            proposerTokenId: proposal.proposerTokenId,
            proposerMeta: proposal.proposerMeta,
            offeree: proposal.offeree,
            offereeTokenId: proposal.offereeTokenId,
            offereeMeta: proposal.offereeMeta,
            viewerRole: "offeree",
          });
        }
      }
      if (action === "cancel" && onSwapCancellation) {
        await onSwapCancellation({
          proposalId: proposal.id,
          proposer: proposal.proposer,
          proposerTokenId: proposal.proposerTokenId,
          proposerMeta: proposal.proposerMeta,
          offeree: proposal.offeree,
          offereeTokenId: proposal.offereeTokenId,
          offereeMeta: proposal.offereeMeta,
          viewerRole: "proposer",
          reason: "cancelled",
        });
      }
      if (onUpdated) {
        await onUpdated();
      }
    } catch (err: any) {
      if (err?.code === 4001) {
        setError("Action cancelled by the user.");
      } else {
        const readable = parseSwapError(err);
        if (readable.toLowerCase().includes("cooldown")) {
          setError("Swap acceptance rewards are on cooldown. You've hit today's limit of 5. Try again in 24 hours.");
        } else {
          const friendly = friendlyProposalError(readable);
          setError(`We could not complete the action: ${friendly}`);
        }
        console.error("Swap action failed", err);
      }
    } finally {
      setPending(null);
      setTimeout(() => setFeedback(""), 2500);
    }
  };

  return (
    <div className={styles.wrapper}>
      <section className={styles.container}>
        <div className={styles.backgroundTop} />
        <div className={styles.backgroundBottom} />

        <div className={styles.topBar}>
          <div>
            <p className={styles.badge}>Live trades</p>
            <h2 className={styles.title}>Active proposals</h2>
          </div>
          {loading && (
            <span className={styles.loadingText}>
              Loading...
            </span>
          )}
        </div>

        {feedback && <div className={styles.statusNotice}>{feedback}</div>}
        {error && <div className={styles.errorNotice}>{error}</div>}

        {!hasProposals && !loading ? (
          <div className={styles.emptyState}>
            You do not have active proposals yet. Create one or wait for another collector to reach out.
          </div>
        ) : (
          <div className={styles.proposalStack}>
            {proposals.map((proposal) => {
              const proposerIsUser = proposal.proposer.toLowerCase() === normalizedAccount;
              const offereeIsUser = proposal.offeree.toLowerCase() === normalizedAccount;
              const isPending = pending?.id === proposal.id;
              const proposerUserName = resolveUsername?.(proposal.proposer) ?? null;
              const offereeUserName = resolveUsername?.(proposal.offeree) ?? null;
              const proposerDisplay = proposerUserName ?? shorten(proposal.proposer);
              const offereeDisplay = offereeUserName ?? shorten(proposal.offeree);
              const proposerNftName = proposal.proposerMeta?.name;
              const offereeNftName = proposal.offereeMeta?.name;
              const proposerLinkEnabled = Boolean(proposerNftName && proposal.proposerNft && onInspectNFT);
              const offereeLinkEnabled = Boolean(offereeNftName && proposal.offereeNft && onInspectNFT);

              const offerLabel = proposerIsUser ? "You offer" : `${proposerDisplay}'s offer`;
              const expectLabel = offereeIsUser ? "You send" : `${offereeDisplay} sends`;
              
              const statusChipClassName = proposal.active 
                ? `${styles.statusChip} ${styles.statusChipActive}` 
                : `${styles.statusChip} ${styles.statusChipInactive}`;

              return (
                <div key={proposal.id} className={styles.proposalCard}>
                  <div className={styles.proposalHeader}>
                    <span>Proposal #{proposal.id}</span>
                    <span className={statusChipClassName}>
                      {proposal.active ? "Active" : "Inactive"}
                    </span>
                  </div>

                  <div className={styles.previewLayout}>
                    <div className={styles.previewShell}>
                      <p className={styles.previewLabel}>{offerLabel}</p>
                      <div 
                        className={styles.previewThumb}
                        style={{
                          backgroundImage: proposal.proposerMeta?.image ? `url(${proposal.proposerMeta.image})` : undefined
                        }}
                      />
                      <h4 className={styles.previewTitle}>#{proposal.proposerTokenId}</h4>
                      {proposerNftName && (
                        <button
                          type="button"
                          className={`${styles.previewLink} ${!proposerLinkEnabled ? styles.previewLinkDisabled : ""}`}
                          onClick={() => proposerLinkEnabled && proposal.proposerNft && handleInspect(proposal.proposerNft)}
                          disabled={!proposerLinkEnabled}
                        >
                          {proposerNftName}
                        </button>
                      )}
                    </div>

                    <div className={styles.previewShell}>
                      <p className={styles.previewLabel}>{expectLabel}</p>
                      <div 
                        className={styles.previewThumb}
                        style={{
                          backgroundImage: proposal.offereeMeta?.image ? `url(${proposal.offereeMeta.image})` : undefined
                        }}
                      />
                      <h4 className={styles.previewTitle}>#{proposal.offereeTokenId}</h4>
                      {offereeNftName && (
                        <button
                          type="button"
                          className={`${styles.previewLink} ${!offereeLinkEnabled ? styles.previewLinkDisabled : ""}`}
                          onClick={() => offereeLinkEnabled && proposal.offereeNft && handleInspect(proposal.offereeNft)}
                          disabled={!offereeLinkEnabled}
                        >
                          {offereeNftName}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={styles.actionRow}>
                    {offereeIsUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAction(proposal, "accept")}
                          className={`${styles.actionButton} ${styles.actionButtonAccept}`}
                          disabled={isPending}
                        >
                          {isPending && pending?.action === "accept" ? "Accepting..." : "Accept"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(proposal, "reject")}
                          className={`${styles.actionButton} ${styles.actionButtonReject}`}
                          disabled={isPending}
                        >
                          {isPending && pending?.action === "reject" ? "Declining..." : "Decline"}
                        </button>
                      </>
                    )}

                    {proposerIsUser && (
                      <button
                        type="button"
                        onClick={() => handleAction(proposal, "cancel")}
                        className={`${styles.actionButton} ${styles.actionButtonCancel}`}
                        disabled={isPending}
                      >
                        {isPending && pending?.action === "cancel" ? "Cancelling..." : "Cancel"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
