import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ethers } from "ethers";

type UseUsernameOptions = {
  address?: string | null;
  signer?: ethers.Signer | null;
};

const USER_REGISTRY_ADDRESS = (import.meta.env.VITE_USER_REGISTRY_ADDRESS ?? "").toString().trim();
const STORAGE_KEY = "musicnfts:usernames";
const DUPLICATE_USERNAME_MESSAGE = "That username already exists. Please use another.";
const UNKNOWN_USERNAME_MESSAGE =
  "We could not set that username. Check your network and the registry address, then try again.";

const USERNAME_ABI = [
  "function setUsername(string calldata name)",
  "function getAddressForUsername(string calldata name) view returns (address)",
  "function getUsername(address user) view returns (string)",
  "function usernames(address user) view returns (string)",
  "event UsernameRegistered(address indexed user, string name)",
] as const;

// Read stored usernames from localStorage
function readStoredUsernames(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed).reduce<Record<string, string>>((acc, [key, value]) => {
        if (typeof value === "string" && value.trim().length > 0) {
          acc[key.toLowerCase()] = value;
        }
        return acc;
      }, {});
    }
  } catch (err) {
    console.warn("Failed to read cached usernames:", err);
  }
  return {};
}

// Persist usernames to localStorage
function persistUsernames(map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn("Failed to persist usernames:", err);
  }
}

// Normalize Ethereum address to lowercase
function normalizeAddress(value?: string | null): string {
  return value ? value.toLowerCase() : "";
}

// Sanitize and validate desired username
function sanitizeDesiredName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Username cannot be empty.");
  }
  if (trimmed.length >= 32) {
    throw new Error("Username must be under 32 characters.");
  }
  return trimmed;
}

// Clean chain value by trimming and checking length
function cleanChainValue(value?: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// Normalize username for comparison
function normalizeUsernameValue(value?: string | null): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// Try to decode a standard revert string (Error(string)) from hex data
function decodeRevertString(data: unknown): string | null {
  if (typeof data !== "string" || !data.startsWith("0x08c379a0")) return null;
  try {
    const decoded = ethers.AbiCoder.defaultAbiCoder().decode(["string"], `0x${data.slice(10)}`);
    if (typeof decoded === "string") return decoded;
    if (Array.isArray(decoded) && typeof decoded[0] === "string") return decoded[0];
  } catch {
    /* noop */
  }
  return null;
}

// Format error message for username registration
function formatUsernameError(err: unknown): string {
  const fallback = UNKNOWN_USERNAME_MESSAGE;
  if (!err) return fallback;
  if (typeof err === "string" && err.trim().length > 0) {
    return err;
  }
  if (typeof err !== "object") {
    return fallback;
  }

  const source = err as Record<string, any>;
  const candidates = [
    source.shortMessage,
    source.info?.error?.message,
    source.error?.message,
    source.error?.data?.message,
    source.data?.message,
    source.reason,
    source.message,
  ];

  const body = source.error?.body ?? source.body;
  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body);
      candidates.push(parsed?.error?.message, parsed?.message, parsed?.error?.data?.message);
      const decoded = decodeRevertString(parsed?.error?.data);
      if (decoded) candidates.push(decoded);
    } catch {
      /* ignore parse errors */
    }
  }

  const dataFields = [source.data, source.error?.data, source.info?.error?.data, source.data?.data];
  for (const data of dataFields) {
    const decoded = decodeRevertString(data);
    if (decoded) {
      candidates.push(decoded);
    }
  }
  candidates.push(String(err));

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      const lowered = candidate.toLowerCase();
      if (
        lowered.includes("already taken") ||
        lowered.includes("already has this username") ||
        lowered.includes("already exists")
      ) {
        return DUPLICATE_USERNAME_MESSAGE;
      }
      if (lowered.includes("missing revert data")) {
        return fallback;
      }
      return candidate;
    }
  }
  return fallback;
}

type UsernameRegisteredArgs = {
  user: string;
  name: string;
};

// Type guard to check if log is a UsernameRegistered event
function isUsernameEvent(log: ethers.Log | ethers.EventLog): log is ethers.EventLog & { args: UsernameRegisteredArgs } {
  if (!("args" in log)) return false;
  const args = (log as ethers.EventLog).args as Partial<UsernameRegisteredArgs> | undefined;
  return typeof args?.user === "string" && typeof args?.name === "string";
}

// Main hook for username management
export function useUsername(options: UseUsernameOptions = {}) {
  const { address, signer } = options;
  const normalizedAddress = normalizeAddress(address);
  const cacheRef = useRef<Record<string, string>>({});
  const [knownUsernames, setKnownUsernames] = useState<Record<string, string>>(() => {
    const initial = readStoredUsernames();
    cacheRef.current = initial;
    return initial;
  });
  const cachedCurrentUsername = normalizedAddress ? knownUsernames[normalizedAddress] ?? null : null;
  const [username, setUsernameState] = useState<string | null>(cachedCurrentUsername);
  const [isLoading, setIsLoading] = useState(false);
  const [browserProvider, setBrowserProvider] = useState<ethers.BrowserProvider | null>(null);
  const [ready, setReady] = useState(() => !address);

  useEffect(() => {
    if (signer || browserProvider) return;
    if (typeof window === "undefined" || !window.ethereum) return;
    try {
      setBrowserProvider(new ethers.BrowserProvider(window.ethereum));
    } catch (err) {
      console.error("Failed to init BrowserProvider:", err);
    }
  }, [signer, browserProvider]);

  const registryReader = useMemo(() => {
    if (!USER_REGISTRY_ADDRESS) return null;
    const connection = signer ?? browserProvider;
    if (!connection) return null;
    try {
      return new ethers.Contract(USER_REGISTRY_ADDRESS as `0x${string}`, USERNAME_ABI, connection);
    } catch (err) {
      console.error("Failed to connect to UserRegistry:", err);
      return null;
    }
  }, [signer, browserProvider]);

  const registryWriter = useMemo(() => {
    if (!USER_REGISTRY_ADDRESS || !signer) return null;
    try {
      return new ethers.Contract(USER_REGISTRY_ADDRESS as `0x${string}`, USERNAME_ABI, signer);
    } catch (err) {
      console.error("Failed to init signer UserRegistry:", err);
      return null;
    }
  }, [signer]);

  const updateCachedUsername = useCallback(
    (target: string, value: string | null) => {
      if (!target) return;
      const normalized = normalizeAddress(target);
      setKnownUsernames((prev) => {
        const current = prev[normalized];
        if (!value) {
          if (current === undefined) return prev;
          const next = { ...prev };
          delete next[normalized];
          cacheRef.current = next;
          persistUsernames(next);
          return next;
        }
        if (current === value) return prev;
        const next = { ...prev, [normalized]: value };
        cacheRef.current = next;
        persistUsernames(next);
        return next;
      });
    },
    [setKnownUsernames],
  );

  const resolveUsername = useCallback(
    (target?: string | null) => {
      if (!target) return null;
      return knownUsernames[normalizeAddress(target)] ?? null;
    },
    [knownUsernames],
  );

  const fetchUsername = useCallback(
    async (target: string): Promise<string | null> => {
      if (!target || !ethers.isAddress(target)) return null;
      const normalized = normalizeAddress(target);
      const cached = cacheRef.current[normalized] ?? null;
      if (!registryReader) return cached;
      try {
        const raw: string = await registryReader.getUsername(target);
        const cleaned = cleanChainValue(raw);
        updateCachedUsername(target, cleaned);
        return cleaned ?? cached;
      } catch (err) {
        console.warn(`Failed to fetch username for ${target}`, err);
        return cached;
      }
    },
    [registryReader, updateCachedUsername],
  );

  const findAddressByUsername = useCallback(
    (maybeName: string): string | null => {
      const normalizedName = normalizeUsernameValue(maybeName);
      if (!normalizedName) return null;
      for (const [addr, storedName] of Object.entries(knownUsernames)) {
        if (normalizeUsernameValue(storedName) === normalizedName) {
          return addr;
        }
      }
      return null;
    },
    [knownUsernames],
  );

  const lookupAddressByUsername = useCallback(
    async (maybeName: string): Promise<string | null> => {
      const cleanedInput = maybeName.trim();
      const normalizedName = normalizeUsernameValue(cleanedInput);
      if (!normalizedName) return null;

      const cachedAddress = findAddressByUsername(normalizedName);
      if (cachedAddress) {
        return cachedAddress;
      }

      if (registryReader && typeof (registryReader as any).getAddressForUsername === "function") {
        try {
          const owner: string = await (registryReader as any).getAddressForUsername(cleanedInput);
          if (owner && owner !== ethers.ZeroAddress) {
            const latest = await fetchUsername(owner);
            if (normalizeUsernameValue(latest) === normalizedName) {
              return owner;
            }
          }
        } catch (err) {
          console.warn("Direct username lookup failed:", err);
        }
      }

      if (!registryReader || typeof registryReader.queryFilter !== "function") return null;
      try {
        const filter = registryReader.filters?.UsernameRegistered?.();
        if (!filter) return null;
        const events = await registryReader.queryFilter(filter, 0n);
        for (let i = events.length - 1; i >= 0; i -= 1) {
          const evt = events[i];
          if (!isUsernameEvent(evt)) continue;
          const eventName = normalizeUsernameValue(cleanChainValue(evt.args.name));
          if (eventName === normalizedName) {
            const checksum = ethers.getAddress(evt.args.user as `0x${string}`);
            const latest = await fetchUsername(checksum);
            if (normalizeUsernameValue(latest) === normalizedName) {
              return checksum;
            }
          }
        }
      } catch (err) {
        console.warn("Failed to lookup username from registry logs:", err);
      }
      return null;
    },
    [findAddressByUsername, registryReader, fetchUsername],
  );

  useEffect(() => {
    if (!normalizedAddress) {
      setUsernameState(null);
      return;
    }
    setUsernameState(cachedCurrentUsername);
  }, [normalizedAddress, cachedCurrentUsername]);

  useEffect(() => {
    if (!address) {
      setUsernameState(null);
      setReady(true);
      return;
    }
    let cancelled = false;
    const sync = async () => {
      setReady(false);
      setIsLoading(true);
      try {
        const latest = await fetchUsername(address);
        if (!cancelled) {
          setUsernameState(latest);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          setReady(true);
        }
      }
    };
    void sync();
    return () => {
      cancelled = true;
    };
  }, [address, fetchUsername]);

  useEffect(() => {
    if (!registryReader || typeof registryReader.on !== "function") return;
    const handler = (user: string, name: string) => {
      const cleaned = cleanChainValue(name);
      updateCachedUsername(user, cleaned);
      if (normalizedAddress && normalizeAddress(user) === normalizedAddress) {
        setUsernameState(cleaned);
      }
    };
    try {
      registryReader.on("UsernameRegistered", handler);
    } catch (err) {
      console.warn("Failed to subscribe to UsernameRegistered:", err);
    }
    return () => {
      try {
        registryReader.off("UsernameRegistered", handler);
      } catch {
        /* noop */
      }
    };
  }, [registryReader, normalizedAddress, updateCachedUsername]);

  const registerUsername = useCallback(
    async (desiredName: string): Promise<string | null> => {
      if (!USER_REGISTRY_ADDRESS) {
        throw new Error("UserRegistry contract address not configured.");
      }
      if (!registryWriter) {
        throw new Error("Connect your wallet to register a username.");
      }
      if (!signer) {
        throw new Error("Connect your wallet to register a username.");
      }
      const sanitized = sanitizeDesiredName(desiredName);
      const existingOwner = await lookupAddressByUsername(sanitized);
      if (existingOwner && normalizeAddress(existingOwner) !== normalizedAddress) {
        throw new Error(DUPLICATE_USERNAME_MESSAGE);
      }
      setIsLoading(true);
      try {
        const provider = signer.provider;
        if (provider) {
          const code = await provider.getCode(USER_REGISTRY_ADDRESS);
          if (!code || code === "0x") {
            throw new Error("UserRegistry contract not found at the configured address.");
          }
        }

        if (typeof registryWriter.setUsername?.staticCall === "function") {
          try {
            await registryWriter.setUsername.staticCall(sanitized);
          } catch (err: any) {
            const maybeDuplicate = formatUsernameError(err);
            if (maybeDuplicate === DUPLICATE_USERNAME_MESSAGE) {
              throw new Error(maybeDuplicate);
            }
            // Ignore static-call failures and attempt the real tx; providers differ on static support.
          }
        }
        const tx = await registryWriter.setUsername(sanitized);
        await tx.wait();
        if (address) {
          updateCachedUsername(address, sanitized);
          setUsernameState(sanitized);
        }
        setReady(true);
        return sanitized;
      } catch (err: any) {
        const message = formatUsernameError(err);
        throw new Error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [
      registryWriter,
      address,
      updateCachedUsername,
      signer,
      lookupAddressByUsername,
      normalizedAddress,
    ],
  );

  const refreshUsername = useCallback(async () => {
    if (!address) {
      setUsernameState(null);
      return null;
    }
    const latest = await fetchUsername(address);
    setUsernameState(latest);
    setReady(true);
    return latest;
  }, [address, fetchUsername]);

  return {
    username,
    isLoading,
    registerUsername,
    setUsername: registerUsername,
    fetchUsername,
    refreshUsername,
    resolveUsername,
    findAddressByUsername,
    lookupAddressByUsername,
    knownUsernames,
    registryAddress: USER_REGISTRY_ADDRESS,
    ready,
  };
}
