import {
  ImageManipulator,
  SaveFormat,
} from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_AVATAR_DIMENSION = 1024;
const AVATAR_CACHE_DIRECTORY = "protected-avatar-uploads";

export type AvatarUploadFile = {
  mimeType: "image/jpeg";
  name: string;
  sizeBytes: number;
  uri: string;
};

export class AvatarUploadError extends Error {}

const activeAvatarPicks = new Set<Promise<AvatarUploadFile | null>>();
let isClearingAvatarTemps = false;
let cleanupEpoch = 0;

export function isValidAvatarUploadMetadata(
  file: Pick<AvatarUploadFile, "mimeType" | "sizeBytes" | "uri">,
) {
  return (
    file.uri.length > 0 &&
    file.mimeType === "image/jpeg" &&
    Number.isInteger(file.sizeBytes) &&
    file.sizeBytes > 0 &&
    file.sizeBytes <= MAX_AVATAR_BYTES
  );
}

function removeFile(uri: string) {
  const file = new File(uri);

  if (file.exists) {
    file.delete();
  }
}

function getAvatarCacheDirectory() {
  return new Directory(Paths.cache, AVATAR_CACHE_DIRECTORY);
}

function isOwnedAvatarTemp(uri: string) {
  const prefix = `${getAvatarCacheDirectory().uri.replace(/\/+$/, "")}/`;
  return uri.startsWith(prefix) && /^[a-zA-Z0-9-]+\.jpg$/.test(uri.slice(prefix.length));
}

export function pickAvatarForUpload(): Promise<AvatarUploadFile | null> {
  const pending = pickAvatarForUploadInternal();
  activeAvatarPicks.add(pending);
  const finish = () => { activeAvatarPicks.delete(pending); };
  void pending.then(finish, finish);
  return pending;
}

async function pickAvatarForUploadInternal(): Promise<AvatarUploadFile | null> {
  if (isClearingAvatarTemps) {
    throw new AvatarUploadError(
      "Aguarde a limpeza segura da sessao antes de escolher outra foto.",
    );
  }

  const startedAtEpoch = cleanupEpoch;
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    throw new AvatarUploadError(
      "Permita o acesso as fotos para escolher seu avatar.",
    );
  }

  if (startedAtEpoch !== cleanupEpoch || isClearingAvatarTemps) {
    throw new AvatarUploadError("A sessao foi encerrada antes do envio da foto.");
  }

  const selection = await ImagePicker.launchImageLibraryAsync({
    allowsEditing: true,
    aspect: [1, 1],
    mediaTypes: ["images"],
    quality: 1,
  });

  if (selection.canceled) {
    return null;
  }

  const selected = selection.assets[0];

  if (!selected) {
    throw new AvatarUploadError("Nao foi possivel ler a foto selecionada.");
  }

  if (startedAtEpoch !== cleanupEpoch || isClearingAvatarTemps) {
    throw new AvatarUploadError("A sessao foi encerrada antes do envio da foto.");
  }

  const context = ImageManipulator.manipulate(selected.uri);
  const longestSide = Math.max(selected.width, selected.height);

  if (longestSide > MAX_AVATAR_DIMENSION) {
    context.resize(
      selected.width >= selected.height
        ? { height: null, width: MAX_AVATAR_DIMENSION }
        : { height: MAX_AVATAR_DIMENSION, width: null },
    );
  }

  const rendered = await context.renderAsync();
  const optimized = await rendered.saveAsync({
    compress: 0.82,
    format: SaveFormat.JPEG,
  });
  const cachePrefix = `${Paths.cache.uri.replace(/\/+$/, "")}/`;
  if (optimized.uri === selected.uri || !optimized.uri.startsWith(cachePrefix)) {
    throw new AvatarUploadError("Nao foi possivel criar uma copia temporaria segura da foto.");
  }
  const directory = getAvatarCacheDirectory();
  directory.create({ idempotent: true, intermediates: true });
  const file = new File(directory, `${Crypto.randomUUID()}.jpg`);
  try {
    await new File(optimized.uri).move(file);
  } catch {
    try { removeFile(optimized.uri); } catch { /* The native cache remains owned by the operating system. */ }
    throw new AvatarUploadError("Nao foi possivel preparar a foto temporaria.");
  }
  const upload = {
    mimeType: "image/jpeg" as const,
    name: "avatar.jpg",
    sizeBytes: file.size,
    uri: file.uri,
  };

  if (!isValidAvatarUploadMetadata(upload)) {
    await removeAvatarUploadTemp(file.uri);
    throw new AvatarUploadError(
      "A foto otimizada precisa ter no maximo 2 MB.",
    );
  }

  if (startedAtEpoch !== cleanupEpoch || isClearingAvatarTemps) {
    await removeAvatarUploadTemp(file.uri);
    throw new AvatarUploadError(
      "A sessao foi encerrada antes do envio da foto.",
    );
  }

  return upload;
}

export async function removeAvatarUploadTemp(uri: string) {
  if (!isOwnedAvatarTemp(uri)) return;
  try {
    removeFile(uri);
  } catch {
    // The owned directory keeps failed deletions discoverable after restarting.
  }
}

export async function clearAvatarUploadTemps() {
  isClearingAvatarTemps = true;
  cleanupEpoch += 1;

  try {
    await Promise.allSettled([...activeAvatarPicks]);
    const directory = getAvatarCacheDirectory();
    if (directory.exists) directory.delete();
  } catch {
    throw new AvatarUploadError("Não foi possível limpar as fotos temporárias.");
  } finally {
    isClearingAvatarTemps = false;
  }
}
