import { createMobileApiClient } from "@/lib/api/mobile-api-client";
import type { AuthSession } from "@/lib/auth/auth-session";

const session: AuthSession = {
  tokens: { accessToken: "test-access", refreshToken: "test-refresh", tokenType: "Bearer", accessExpiresAt: "2026-11-22T13:00:00.000Z", refreshExpiresAt: "2026-12-22T12:00:00.000Z" },
  user: { id: "test-user", name: "Test", email: "test@candy.example", role: "ADMIN" },
};

it("removes old tokens before a delayed server logout and preserves a later login", async () => {
  let stored: AuthSession | null = session;
  let finishLogout!: (response: Response) => void;
  let markCleared!: () => void;
  const cleared = new Promise<void>((resolve) => { markCleared = resolve; });
  const remoteLogout = new Promise<Response>((resolve) => { finishLogout = resolve; });
  const next = { ...session, user: { ...session.user, id: "next-user" } };
  const success = (body: unknown) => ({ ok: true, status: 200, headers: new Headers(), json: async () => body }) as Response;
  const client = createMobileApiClient({
    baseUrl: "https://candy.example",
    fetcher: async (url) => url.endsWith("/auth/logout") ? remoteLogout : success({ ok: true, ...next }),
    getDeviceIdentity: async () => ({ installationId: "test-device", platform: "ANDROID" }),
    sessionStore: { get: async () => stored, save: async (value) => { stored = value; }, clear: async () => { stored = null; markCleared(); } },
    onSessionCleared: async () => undefined,
  });
  const logout = client.signOut();
  await cleared;
  expect(stored).toBeNull();
  await client.signIn("next@candy.example", "test-password");
  finishLogout(success({ ok: true }));
  await logout;
  expect(stored).toMatchObject({ user: { id: "next-user" } });
});

it("clears credentials on logout failure and blocks another account until private cleanup recovers", async () => {
  let stored: AuthSession | null = session;
  let privateFilesRemain = true;
  let failCleanup = true;
  const cleanup = jest.fn(async () => {
    if (failCleanup) throw new Error("Cleanup unavailable");
    privateFilesRemain = false;
  });
  const fetcher = jest.fn(async (url: string) => {
    if (url.endsWith("/auth/logout")) throw new Error("offline");
    expect(privateFilesRemain).toBe(false);
    return { ok: true, status: 200, headers: new Headers(), json: async () => ({ ok: true, ...session }) } as Response;
  });
  const invalidated = jest.fn();
  const client = createMobileApiClient({
    baseUrl: "https://candy.example", fetcher,
    getDeviceIdentity: async () => ({ installationId: "test-device", platform: "ANDROID" }),
    sessionStore: { get: async () => stored, save: async (value) => { stored = value; }, clear: async () => { stored = null; } },
    onSessionInvalidated: invalidated, onSessionCleared: cleanup,
  });
  await expect(client.signOut()).rejects.toThrow();
  expect(stored).toBeNull();
  expect(invalidated).toHaveBeenCalledTimes(1);
  await expect(client.signIn("next@candy.example", "test-password")).rejects.toThrow("Cleanup unavailable");
  expect(fetcher).toHaveBeenCalledTimes(1);
  failCleanup = false;
  await expect(client.signIn("next@candy.example", "test-password")).resolves.toMatchObject({ id: "test-user" });
  expect(privateFilesRemain).toBe(false);
  expect(stored).not.toBeNull();
});
