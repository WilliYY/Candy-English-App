import { getApiBaseUrl } from "@/config/env";
import { createMobileApiClient } from "@/lib/api/mobile-api-client";
import { secureSessionStore } from "@/lib/auth/secure-session-store";
import { getDeviceIdentity } from "@/lib/device/device-identity";
import { clearPrivateFiles } from "@/lib/files/private-file-cleanup";

let mobileApi: ReturnType<typeof createMobileApiClient> | null = null;
const sessionInvalidatedListeners = new Set<() => void>();

export function subscribeSessionInvalidated(listener: () => void) {
  sessionInvalidatedListeners.add(listener);
  return () => { sessionInvalidatedListeners.delete(listener); };
}

export function getMobileApi() {
  mobileApi ??= createMobileApiClient({
    baseUrl: getApiBaseUrl(),
    getDeviceIdentity,
    onSessionInvalidated: () => {
      sessionInvalidatedListeners.forEach((listener) => listener());
    },
    onSessionCleared: clearPrivateFiles,
    sessionStore: secureSessionStore,
  });

  return mobileApi;
}
