import { ethers } from "ethers";

const GENERIC_DETAIL =
  "Confirm approvals and token ownership, make sure your swap buddy still holds the requested NFT, and tap refresh to update their NFTs.";

const EXACT_PROPOSAL_ERROR_MAP: Record<string, string> = {
  // NFTSwap
  "duplicate proposal":
    "You've already made this proposal. Cancel the previous one or wait for it to finish before creating another.",
  "offeree required": "Add your swap buddy's wallet before creating the proposal.",
  "cannot target yourself": "You can't create a swap with yourself.",
  "caller must own offered token": "You no longer own the NFT you're offering.",
  "offeree must own requested token": "Your swap buddy no longer holds that NFT. Pick another one.",
  "proposer token not approved": "Approve your NFT for the swap contract before continuing.",
  "offeree token not approved": "Your swap buddy must approve their NFT for the swap contract.",
  "proposer no longer owns token": "The proposer no longer owns that NFT. Refresh and try again.",
  "offeree no longer owns token": "That NFT changed owners. Ask your buddy to choose another.",
  "offeree blocks swaps": "This account is blocking swap proposals.",
  "only offeree can accept": "Only the invited swap buddy can accept this proposal.",
  "only offeree can reject": "Only the invited swap buddy can decline this proposal.",
  "only proposer can cancel": "Only the original proposer can cancel this swap.",
  "proposal does not exist": "This proposal is no longer available.",
  "proposal inactive": "This proposal is no longer available.",
  // EPISRewards
  "swap proposal rewards on cooldown":
    "Swap proposal rewards are on cooldown. You've hit today's limit of 10. Try again in 24 hours.",
  "swap acceptance rewards on cooldown":
    "Swap acceptance rewards are on cooldown. You've hit today's limit of 5. Try again in 24 hours.",
  // Wallet / provider
  action_rejected: "Action cancelled in your wallet.",
  "action rejected": "Action cancelled in your wallet.",
  "user rejected action": "Action cancelled in your wallet.",
  "user rejected the request.": "Action cancelled in your wallet.",
  "user denied transaction signature": "Action cancelled in your wallet.",
  "missing revert data": GENERIC_DETAIL,
};

const PARTIAL_PROPOSAL_MATCHES: Array<{ needle: string; friendly: string }> = [
  {
    needle: "nonce too low",
    friendly: "Your wallet nonce is out of sync. Retry the transaction.",
  },
  {
    needle: "insufficient funds",
    friendly: "Your wallet doesn't have enough ETH to cover gas for this swap.",
  },
  {
    needle: "erc721: caller is not token owner or approved",
    friendly: "Approve the NFT for the swap contract or switch to the correct owner wallet.",
  },
  {
    needle: "caller is not token owner or approved",
    friendly: "Approve the NFT for the swap contract or switch to the correct owner wallet.",
  },
  {
    needle: "transfer caller is not owner nor approved",
    friendly: "Approve the NFT for the swap contract or switch to the correct owner wallet.",
  },
  {
    needle: "erc721: transfer caller is not owner nor approved",
    friendly: "Approve the NFT for the swap contract or switch to the correct owner wallet.",
  },
  {
    needle: "erc721: approve caller is not owner nor approved for all",
    friendly: "Approve the NFT for the swap contract or switch to the correct owner wallet.",
  },
];

// Attempts to decode a standard Error(string) revert reason from raw hex data.
function decodeRevertReason(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("0x")) return null;
  try {
    const data = raw.startsWith("0x08c379a0") ? `0x${raw.slice(10)}` : raw;
    const decoded = ethers.AbiCoder.defaultAbiCoder().decode(["string"], data)[0];
    return typeof decoded === "string" && decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

function normalizeMessage(value: string | null): string | null {
  if (!value) return null;
  let msg = value.trim();
  msg = msg.replace(/^execution reverted:?/i, "").trim();
  msg = msg.replace(/^VM Exception while processing transaction: reverted with reason string\s*/i, "").trim();
  msg = msg.replace(/^Error\s*/i, "").trim();
  if (msg.toLowerCase().startsWith("error:")) msg = msg.slice(6).trim();
  if (msg.length === 0) return null;
  return msg;
}

// Returns the most informative raw error message we can find.
export function parseSwapError(err: unknown): string {
  if (!err) return "Unknown error";
  const pick = (value: unknown): string | null =>
    typeof value === "string" && value.trim().length > 0 ? value : null;

  const direct =
    pick((err as any)?.shortMessage) ?? pick((err as any)?.reason) ?? pick((err as any)?.message);
  const normalizedDirect = normalizeMessage(direct);
  if (normalizedDirect) return normalizedDirect;

  const nestedCandidates = [
    pick((err as any)?.error?.reason),
    pick((err as any)?.error?.message),
    pick((err as any)?.error?.data?.message),
    pick((err as any)?.error?.data?.reason),
    pick((err as any)?.info?.error?.message),
    pick((err as any)?.info?.error?.data?.message),
    pick((err as any)?.cause?.reason),
    pick((err as any)?.cause?.message),
    pick((err as any)?.data?.message),
  ];
  for (const candidate of nestedCandidates) {
    const normalized = normalizeMessage(candidate);
    if (normalized) return normalized;
  }

  const rawDataCandidates = [
    (err as any)?.data,
    (err as any)?.error?.data,
    (err as any)?.error?.data?.data,
    (err as any)?.info?.error?.data,
    (err as any)?.info?.error?.data?.data,
    (err as any)?.cause?.data,
    (err as any)?.error?.error?.data,
  ];
  for (const raw of rawDataCandidates) {
    const decoded = decodeRevertReason(raw);
    const normalized = normalizeMessage(decoded);
    if (normalized) return normalized;
  }

  if ((err as any)?.errorName === "Error" && Array.isArray((err as any)?.errorArgs)) {
    const [firstArg] = (err as any).errorArgs;
    const asString = pick(firstArg);
    const normalized = normalizeMessage(asString);
    if (normalized) return normalized;
  }

  const body = pick((err as any)?.error?.body);
  if (body) {
    try {
      const parsed = JSON.parse(body);
      const bodyMessage =
        pick(parsed?.error?.message) ??
        pick(parsed?.error?.data?.message) ??
        pick(parsed?.error?.data?.reason);
      const normalized = normalizeMessage(bodyMessage);
      if (normalized) return normalized;
    } catch {
      // ignore parse errors
    }
  }

  try {
    return JSON.stringify(err);
  } catch {
    return "Unknown error";
  }
}

// Maps low-level errors to user-friendly, detail-only messages.
export function friendlyProposalError(message: string): string {
  const normalized = (normalizeMessage(message) ?? "").trim().toLowerCase();
  if (!normalized) return GENERIC_DETAIL;

  if (EXACT_PROPOSAL_ERROR_MAP[normalized]) {
    return EXACT_PROPOSAL_ERROR_MAP[normalized];
  }

  for (const { needle, friendly } of PARTIAL_PROPOSAL_MATCHES) {
    if (normalized.includes(needle)) {
      return friendly;
    }
  }

  return GENERIC_DETAIL;
}

// Formats a complete error string ready for UI display.
export function formatProposalError(err: unknown): string {
  // Log raw error for debugging while keeping the UI friendly.
  console.error("Swap proposal error", err);
  const base = "We could not create the proposal";
  const readable = parseSwapError(err);
  const friendly = friendlyProposalError(readable);
  const trimmed = friendly.trim();
  if (!trimmed) return `${base}.`;
  if (trimmed.toLowerCase().startsWith(base.toLowerCase())) return trimmed;
  return `${base}: ${trimmed}`;
}
