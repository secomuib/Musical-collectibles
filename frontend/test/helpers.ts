// Helpers to mimic common ethers/provider error shapes for tests.

export function ethersRevert(reason: string) {
  return {
    code: "CALL_EXCEPTION",
    reason,
    message: `execution reverted: ${reason}`,
  };
}

export function walletError(code: number, message: string) {
  return {
    code,
    message,
  };
}
