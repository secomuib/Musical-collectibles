// Resolves an IPFS URI to a full HTTP URL using the default gateway.
export function resolveIpfsUri(uri?: string): string {
  if (!uri) return "";
  if (uri.startsWith("ipfs://")) {
    const gateway = ((import.meta.env.VITE_IPFS_GATEWAY ?? "https://ipfs.io/ipfs/") as string)
      .trim()
      .replace(/\/?$/, "/");
    return `${gateway}${uri.slice(7)}`;
  }
  return uri;
}
