import { describe, expect, test } from "vitest";
import { friendlyProposalError, parseSwapError } from "../src/components/swap/friendlyProposalError";
import { ethersRevert, walletError } from "./helpers";

function format(err: unknown) {
  return friendlyProposalError(parseSwapError(err));
}

describe("friendlyProposalError", () => {
  test("duplicate swap proposal", () => {
    const msg = format(ethersRevert("Duplicate proposal"));
    expect(msg.toLowerCase()).toContain("already");
  });

  test("self-trade attempt", () => {
    const msg = format(ethersRevert("Cannot target yourself"));
    expect(msg.toLowerCase()).toContain("yourself");
  });

  test("proposer no longer owns NFT", () => {
    const msg = format(ethersRevert("Caller must own offered token"));
    expect(msg.toLowerCase()).toContain("no longer own");
  });

  test("offeree no longer owns NFT", () => {
    const msg = format(ethersRevert("Offeree must own requested token"));
    expect(msg.toLowerCase()).toContain("no longer holds");
  });

  test("proposer NFT not approved", () => {
    const msg = format(ethersRevert("Proposer token not approved"));
    expect(msg.toLowerCase()).toContain("approve your nft");
  });

  test("offeree NFT not approved", () => {
    const msg = format(ethersRevert("Offeree token not approved"));
    expect(msg.toLowerCase()).toContain("must approve their nft");
  });

  test("role errors - only offeree can accept", () => {
    const msg = format(ethersRevert("Only offeree can accept"));
    expect(msg.toLowerCase()).toContain("only");
    expect(msg.toLowerCase()).toContain("accept");
  });

  test("swap proposal reward cooldown", () => {
    const msg = format(ethersRevert("Swap proposal rewards on cooldown"));
    expect(msg.toLowerCase()).toContain("cooldown");
    expect(msg.toLowerCase()).toContain("proposal");
  });

  test("swap acceptance reward cooldown", () => {
    const msg = format(ethersRevert("Swap acceptance rewards on cooldown"));
    expect(msg.toLowerCase()).toContain("cooldown");
    expect(msg.toLowerCase()).toContain("acceptance");
  });

  test("wallet rejection (code 4001)", () => {
    const msg = format(walletError(4001, "ACTION_REJECTED"));
    expect(msg.toLowerCase()).toContain("cancelled");
  });

  test("nonce too low", () => {
    const msg = format({ message: "Nonce too low for transaction" });
    expect(msg.toLowerCase()).toContain("nonce");
  });

  test("unknown revert reason falls back to safe message", () => {
    const msg = format(ethersRevert("Some unexpected revert"));
    expect(msg.toLowerCase()).toContain("confirm approvals");
    expect(msg.toLowerCase()).not.toContain("some unexpected revert");
  });
});
