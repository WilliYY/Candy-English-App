import { clearAvatarUploadTemps } from "@/lib/files/avatar-upload";
import { clearProtectedContractCache } from "@/lib/files/protected-contract-cache";
import { clearProtectedLearningAssetCache } from "@/lib/files/protected-learning-asset-cache";
import { clearPrivateFiles } from "@/lib/files/private-file-cleanup";

jest.mock("@/lib/files/avatar-upload", () => ({ clearAvatarUploadTemps: jest.fn() }));
jest.mock("@/lib/files/protected-contract-cache", () => ({ clearProtectedContractCache: jest.fn() }));
jest.mock("@/lib/files/protected-learning-asset-cache", () => ({ clearProtectedLearningAssetCache: jest.fn() }));

afterEach(() => { jest.resetAllMocks(); jest.restoreAllMocks(); });

it("retries only failed cleanup and never logs private error details", async () => {
  const warning = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.mocked(clearProtectedContractCache).mockRejectedValueOnce(new Error("private-file.pdf")).mockResolvedValueOnce(undefined);
  await expect(clearPrivateFiles()).resolves.toBeUndefined();
  expect(clearProtectedContractCache).toHaveBeenCalledTimes(2);
  expect(clearProtectedLearningAssetCache).toHaveBeenCalledTimes(1);
  expect(clearAvatarUploadTemps).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(warning.mock.calls)).not.toContain("private-file.pdf");
});

it("reports persistent cleanup failure and can retry before another account", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.mocked(clearAvatarUploadTemps).mockRejectedValue(new Error("private"));
  await expect(clearPrivateFiles()).rejects.toThrow("Não foi possível limpar");
  jest.mocked(clearAvatarUploadTemps).mockResolvedValue(undefined);
  await expect(clearPrivateFiles()).resolves.toBeUndefined();
});
