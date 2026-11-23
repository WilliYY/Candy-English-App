import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const lock = JSON.parse(readFileSync(resolve(root, "package-lock.json"), "utf8"));
const upstreamHash = "caa3f2c8b45dfe1e91db22ae10743af68de8d96f26515132bb52485ec0f037fa";
const patchedHash = "efb139e9b99e952f35ef682b35ea5de302aa74926b84d1e47446997e0273a0be";
const digest = (value) => createHash("sha256").update(value).digest("hex");

test("the reviewed consumer patch is idempotent, verifies normal deep links and rejects drift", () => {
  const temp = mkdtempSync(join(tmpdir(), "candy-dependency-compat-"));
  try {
    const queryDirectory = dirname(require.resolve("query-string/package.json"));
    const queryRequire = createRequire(join(queryDirectory, "package.json"));
    const fixtureLock = { lockfileVersion: 3, packages: {} };
    const queryManifest = JSON.parse(readFileSync(join(queryDirectory, "package.json"), "utf8"));
    const packages = ["query-string", ...Object.keys(queryManifest.dependencies)];
    for (const name of packages) {
      const directory = name === "query-string" ? queryDirectory : dirname(queryRequire.resolve(name));
      const destination = join(temp, "node_modules", name);
      cpSync(directory, destination, { recursive: true });
      const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
      const sourceEntry = Object.entries(lock.packages).find(([key, entry]) => key.endsWith(`node_modules/${name}`) && entry.version === manifest.version)?.[1];
      assert.ok(sourceEntry, `Missing locked fixture: ${name}`);
      fixtureLock.packages[`node_modules/${name}`] = sourceEntry;
    }
    mkdirSync(join(temp, "scripts"));
    cpSync(resolve(root, "scripts/patch-query-string-decoder.mjs"), join(temp, "scripts/patch-query-string-decoder.mjs"));
    writeFileSync(join(temp, "package-lock.json"), JSON.stringify(fixtureLock));
    const consumer = join(temp, "node_modules/query-string/index.js");
    const upstream = readFileSync(consumer, "utf8").replace("const {default: decodeComponent} = require('decode-uri-component');", "const decodeComponent = require('decode-uri-component');");
    assert.equal(digest(upstream), upstreamHash);
    writeFileSync(consumer, upstream);
    const run = (...args) => spawnSync(process.execPath, [join(temp, "scripts/patch-query-string-decoder.mjs"), ...args], { encoding: "utf8", windowsHide: true });
    assert.notEqual(run("--check").status, 0);
    assert.equal(readFileSync(consumer, "utf8"), upstream);
    const applied = run();
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(digest(readFileSync(consumer)), patchedHash);
    assert.equal(run().status, 0);
    assert.equal(run("--check").status, 0);
    const tampered = `${readFileSync(consumer, "utf8")}\n// drift\n`;
    writeFileSync(consumer, tampered);
    const rejected = run();
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /Unexpected query-string source/);
    assert.equal(readFileSync(consumer, "utf8"), tampered);
    writeFileSync(consumer, upstream);
    fixtureLock.packages["node_modules/query-string"].resolved = "https://example.invalid/query-string.tgz";
    writeFileSync(join(temp, "package-lock.json"), JSON.stringify(fixtureLock));
    assert.notEqual(run().status, 0);
    assert.equal(readFileSync(consumer, "utf8"), upstream);
  } finally {
    const ownedTemp = resolve(temp);
    assert.equal(dirname(ownedTemp), resolve(tmpdir()));
    assert.ok(basename(ownedTemp).startsWith("candy-dependency-compat-"));
    rmSync(ownedTemp, { recursive: true, force: true });
  }
});

test("the real fingerprint consumer preserves path matching with Minimatch 11", () => {
  const packageDirectory = dirname(require.resolve("@expo/fingerprint/package.json"));
  const fingerprint = require(join(packageDirectory, "build/utils/Path.js"));
  const fingerprintRequire = createRequire(join(packageDirectory, "package.json"));
  const minimatch = fingerprintRequire("minimatch");
  const patterns = ["**/node_modules/**", "!**/node_modules/keep/**", "**/.DS_Store", ".expo/**", "assets/**/*.{png,jpg}"];
  const cases = [
    ["node_modules/pkg/index.js", true],
    ["node_modules/keep/index.js", false],
    ["../node_modules/pkg/index.js", true],
    ["src/index.ts", false],
    [".expo/cache/file", true],
    ["assets/icons/icon.png", true],
    ["assets/photo.jpg", true],
    [".DS_Store", true],
  ];
  for (const [path, expected] of cases) assert.equal(fingerprint.isIgnoredPath(path, patterns), expected, path);
  const objects = fingerprint.buildPathMatchObjects(patterns);
  assert.ok(objects.every((value) => typeof value.pattern === "string" && typeof value.negate === "boolean" && typeof value.match === "function"));
  assert.ok(Array.isArray(fingerprint.buildDirMatchObjects(objects)));
  assert.equal(typeof minimatch.Minimatch, "function");
});
