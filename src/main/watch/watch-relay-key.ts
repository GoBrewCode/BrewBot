import { isDynamicRecord, isNumber } from "@brewbot/contracts/runtime-values";
import { createBrewBotLogger } from "@brewbot/logging";
import type { SecretCipher } from "../credentials/provider-credential-store";
import { loadStoredP256Key, type StoredP256Key } from "../credentials/stored-p256-key";
import { PreferenceStore } from "../preferences/preference-file";

const logger = createBrewBotLogger("watch-relay-key");

export type WatchRelayKey = StoredP256Key;

export function loadWatchRelayKey(path: string, cipher: SecretCipher) {
  return loadStoredP256Key(path, cipher, {
    cannotEncrypt: "The watch key cannot be encrypted. The Apple Watch uses the iPhone to reach this host.",
    cannotSave: "The watch key could not be saved. The Apple Watch uses the iPhone to reach this host.",
    warn: (message) => logger.warn(message),
  });
}

export interface WatchRelayWanted {
  wantedUntil: number;
}

export function createWatchRelayWantedStore(path: string): PreferenceStore<WatchRelayWanted> {
  return new PreferenceStore<WatchRelayWanted>({
    path,
    defaultValue: { wantedUntil: 0 },
    decode: (parsed) =>
      isDynamicRecord(parsed) &&
      parsed.version === 1 &&
      isNumber(parsed.wantedUntil) &&
      Number.isSafeInteger(parsed.wantedUntil)
        ? { wantedUntil: parsed.wantedUntil }
        : null,
  });
}
