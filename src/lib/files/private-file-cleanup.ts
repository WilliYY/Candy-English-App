import { clearAvatarUploadTemps } from "@/lib/files/avatar-upload";
import { clearProtectedContractCache } from "@/lib/files/protected-contract-cache";
import { clearProtectedLearningAssetCache } from "@/lib/files/protected-learning-asset-cache";

export async function clearPrivateFiles() {
  const cleanups = [clearProtectedContractCache, clearProtectedLearningAssetCache, clearAvatarUploadTemps];
  let remaining = cleanups;
  for (let attempt = 0; attempt < 2 && remaining.length; attempt += 1) {
    const results = await Promise.allSettled(remaining.map((cleanup) => Promise.resolve().then(cleanup)));
    remaining = remaining.filter((_, index) => results[index]?.status === "rejected");
    if (remaining.length) console.warn("PRIVATE_FILE_CLEANUP_FAILED", { attempt: attempt + 1, failedCount: remaining.length });
  }
  if (remaining.length) throw new Error("Não foi possível limpar os arquivos privados. Tente entrar novamente para repetir a limpeza.");
}
