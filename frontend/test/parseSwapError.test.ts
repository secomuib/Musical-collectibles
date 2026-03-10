import { describe, expect, test } from "vitest";
import { parseSwapError } from "../src/components/swap/friendlyProposalError";
import { ethersRevert, walletError } from "./helpers";

describe("parseSwapError", () => {
  test("extracts revert reason", () => {
    const parsed = parseSwapError(ethersRevert("Caller must own offered token"));
    expect(parsed.toLowerCase()).toContain("caller must own offered token");
  });

  test("reads nested error message", () => {
    const nested = {
      error: { message: "Execution reverted: Offeree blocks swaps" },
    };
    const parsed = parseSwapError(nested);
    expect(parsed.toLowerCase()).toContain("offeree blocks swaps");
  });

  test("handles wallet rejection code", () => {
    const parsed = parseSwapError(walletError(4001, "ACTION_REJECTED"));
    expect(parsed.toLowerCase()).toContain("action_rejected");
  });

  test("falls back to stringify on unknown", () => {
    const parsed = parseSwapError({ foo: "bar" });
    expect(parsed.toLowerCase()).toContain("foo");
  });
});
