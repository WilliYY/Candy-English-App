import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const lock = JSON.parse(readFileSync(resolve(root, "package-lock.json"), "utf8"));
const upstreamHash = "caa3f2c8b45dfe1e91db22ae10743af68de8d96f26515132bb52485ec0f037fa";
const patchedHash = "efb139e9b99e952f35ef682b35ea5de302aa74926b84d1e47446997e0273a0be";
const original = "const decodeComponent = require('decode-uri-component');";
const replacement = "const {default: decodeComponent} = require('decode-uri-component');";
const checkOnly = process.argv.includes("--check");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function validateOrigin(key, name, version) {
  const entry = lock.packages[key];
  assert.equal(entry?.version, version, `Review the compatibility patch: unexpected ${name} version.`);
  assert.ok(entry.resolved === `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`, `Review the compatibility patch: unexpected ${name} origin.`);
  assert.match(entry.integrity ?? "", /^sha512-/, `Missing integrity for ${name}.`);
}

function checkDeepLinks(queryString) {
  assert.deepEqual({ ...queryString.parse("studentProfileId=student-1&teacherProfileId=teacher-1") }, { studentProfileId: "student-1", teacherProfileId: "teacher-1" });
  assert.deepEqual({ ...queryString.parse("message=Ol%C3%A1+Teacher&tag=one&tag=two") }, { message: "Olá Teacher", tag: ["one", "two"] });
  assert.deepEqual({ ...queryString.parse("flag&empty=") }, { empty: "", flag: null });
  const parsed = queryString.parseUrl("candyenglish://chat?studentProfileId=student-1&message=Hello%20Teacher");
  assert.equal(parsed.url, "candyenglish://chat");
  assert.deepEqual({ ...parsed.query }, { message: "Hello Teacher", studentProfileId: "student-1" });
  assert.equal(queryString.stringify({ studentProfileId: "student-1", message: "Hello Teacher" }), "message=Hello%20Teacher&studentProfileId=student-1");
}

const [major, minor] = process.versions.node.split(".").map(Number);
assert.ok(major > 22 || (major === 22 && minor >= 13), "SDK 57 compatibility requires Node.js 22.13 or newer.");
let checked = 0;
for (const [key, entry] of Object.entries(lock.packages)) {
  if (!key.endsWith("node_modules/query-string") || entry.version !== "7.1.3") continue;
  assert.ok(key.startsWith("node_modules/") && !key.includes("\\") && !key.includes(":") && !key.split("/").includes(".."), "Unexpected package path in lockfile.");
  const packageDirectory = resolve(root, key);
  if (!existsSync(packageDirectory)) continue;
  validateOrigin(key, "query-string", "7.1.3");
  const manifest = JSON.parse(readFileSync(resolve(packageDirectory, "package.json"), "utf8"));
  assert.equal(manifest.name, "query-string");
  assert.equal(manifest.version, "7.1.3");
  const require = createRequire(resolve(packageDirectory, "package.json"));
  const decoderDirectory = dirname(require.resolve("decode-uri-component"));
  const decoderManifest = JSON.parse(readFileSync(resolve(decoderDirectory, "package.json"), "utf8"));
  assert.equal(decoderManifest.name, "decode-uri-component");
  assert.equal(decoderManifest.version, "0.5.1");
  assert.equal(decoderManifest.type, "module");
  validateOrigin(relative(root, decoderDirectory).split(sep).join("/"), "decode-uri-component", "0.5.1");
  const sourcePath = resolve(packageDirectory, "index.js");
  const source = readFileSync(sourcePath, "utf8");
  const hash = sha256(source);
  if (hash === upstreamHash) {
    assert.ok(!checkOnly, "The reviewed query-string patch is missing. Run npm run patch:dependency-compat.");
    assert.equal(source.split(original).length, 2, "Unexpected query-string decoder import.");
    const patched = source.replace(original, replacement);
    assert.equal(sha256(patched), patchedHash, "Unexpected compatibility patch result.");
    writeFileSync(sourcePath, patched, "utf8");
  } else {
    assert.equal(hash, patchedHash, "Unexpected query-string source. Review the compatibility patch before installing.");
  }
  checkDeepLinks(require(sourcePath));
  checked += 1;
}
assert.ok(checked > 0, "The reviewed query-string 7.1.3 consumer was not found.");
console.log(`Dependency compatibility verified: ${checked} query-string consumer(s), patched upstream decoder and normal deep links.`);
