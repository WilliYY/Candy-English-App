import { createMobileApiClient } from "@/lib/api/mobile-api-client";

const mockFiles = new Map<string, number>();
const mockDirectories = new Set<string>();
let mockDeleteFails = false;
let mockSequence = 0;
const originalUri = "file:///photos/original.jpg";
const mockCreateOptimized = async () => {
  const uri = `file:///cache/ImageManipulator/optimized-${++mockSequence}.jpg`;
  mockFiles.set(uri, 512);
  return { uri };
};
const mockSaveAsync = jest.fn(mockCreateOptimized);

jest.mock("expo-crypto", () => ({ randomUUID: () => `avatar-${++mockSequence}` }));
jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: "file:///photos/original.jpg", width: 1500, height: 1200 }] }),
}));
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  ImageManipulator: { manipulate: () => ({ resize: jest.fn(), renderAsync: async () => ({ saveAsync: mockSaveAsync }) }) },
}));
jest.mock("expo-file-system", () => {
  const uriFor = (parts: (string | { uri: string })[]) => parts.map((part) => typeof part === "string" ? part : part.uri).map((part, index) => index === 0 ? part.replace(/\/$/, "") : part.replace(/^\//, "")).join("/");
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = uriFor(parts); }
    get exists() { return mockDirectories.has(this.uri); }
    create() { mockDirectories.add(this.uri); }
    delete() {
      if (mockDeleteFails) throw new Error("private-avatar.jpg is locked");
      for (const uri of mockFiles.keys()) if (uri.startsWith(`${this.uri}/`)) mockFiles.delete(uri);
      mockDirectories.delete(this.uri);
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = uriFor(parts); }
    get exists() { return mockFiles.has(this.uri); }
    get size() { return mockFiles.get(this.uri) ?? 0; }
    delete() { mockFiles.delete(this.uri); }
    move(destination: File) { mockFiles.set(destination.uri, this.size); mockFiles.delete(this.uri); this.uri = destination.uri; }
  }
  return { Directory, File, Paths: { cache: { uri: "file:///cache" } } };
});

function reloadAvatar() {
  jest.resetModules();
  return jest.requireActual<typeof import("@/lib/files/avatar-upload")>("@/lib/files/avatar-upload");
}

beforeEach(() => {
  mockFiles.clear(); mockDirectories.clear(); mockDeleteFails = false;
  mockFiles.set(originalUri, 4096);
  mockSaveAsync.mockReset().mockImplementation(mockCreateOptimized);
});

it("creates only an owned optimized copy and never removes the selected original", async () => {
  const avatar = reloadAvatar();
  const upload = await avatar.pickAvatarForUpload();
  expect(upload?.uri).toContain("/protected-avatar-uploads/");
  expect(upload?.sizeBytes).toBe(512);
  expect(mockFiles.has(originalUri)).toBe(true);
  await avatar.removeAvatarUploadTemp(originalUri);
  expect(mockFiles.has(originalUri)).toBe(true);
  await avatar.removeAvatarUploadTemp(upload!.uri);
  expect(mockFiles.has(upload!.uri)).toBe(false);
  expect([...mockFiles.keys()]).toEqual([originalUri]);
});

it("retries failed avatar deletion after a process restart before a subsequent login", async () => {
  const avatar = reloadAvatar();
  const upload = await avatar.pickAvatarForUpload();
  mockDeleteFails = true;
  await expect(avatar.clearAvatarUploadTemps()).rejects.toThrow();
  expect(mockFiles.has(upload!.uri)).toBe(true);
  const restarted = reloadAvatar();
  mockDeleteFails = false;
  const user = { id: "next-user", email: "next@candy.example", name: "Next", role: "ADMIN" as const };
  const fetcher = jest.fn(async () => {
    expect(mockFiles.has(upload!.uri)).toBe(false);
    return { ok: true, status: 200, headers: new Headers(), json: async () => ({ ok: true, user, tokens: { accessToken: "test-access", refreshToken: "test-refresh", tokenType: "Bearer", accessExpiresAt: "2026-11-22T23:00:00.000Z", refreshExpiresAt: "2026-12-22T23:00:00.000Z" } }) } as Response;
  });
  const api = createMobileApiClient({ baseUrl: "https://candy.example", fetcher, getDeviceIdentity: async () => ({ installationId: "test-device", platform: "ANDROID" }), sessionStore: { get: async () => null, save: async () => undefined, clear: async () => undefined }, onSessionCleared: restarted.clearAvatarUploadTemps });
  await expect(api.signIn("next@candy.example", "test-password")).resolves.toEqual(user);
  expect(mockFiles.has(originalUri)).toBe(true);
});

it("waits for an optimization in progress during logout and leaves no owned copy", async () => {
  const avatar = reloadAvatar();
  let markSaving!: () => void;
  const saving = new Promise<void>((resolve) => { markSaving = resolve; });
  let finishSaving!: (value: { uri: string }) => void;
  mockSaveAsync.mockImplementationOnce(() => { markSaving(); return new Promise((resolve) => { finishSaving = resolve; }); });
  const picked = avatar.pickAvatarForUpload().then(() => null, (error: unknown) => error);
  await saving;
  let cleared = false;
  const cleanup = avatar.clearAvatarUploadTemps().then(() => { cleared = true; });
  await Promise.resolve();
  expect(cleared).toBe(false);
  const uri = "file:///cache/ImageManipulator/delayed.jpg";
  mockFiles.set(uri, 512);
  finishSaving({ uri });
  expect(await picked).toBeInstanceOf(Error);
  await cleanup;
  expect([...mockFiles.keys()]).toEqual([originalUri]);
});

it("refuses to treat the selected original as an optimized temporary", async () => {
  const avatar = reloadAvatar();
  mockSaveAsync.mockResolvedValueOnce({ uri: originalUri });
  await expect(avatar.pickAvatarForUpload()).rejects.toThrow();
  await avatar.clearAvatarUploadTemps();
  expect(mockFiles.has(originalUri)).toBe(true);
});
