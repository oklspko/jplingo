#!/usr/bin/env node
/**
 * 生成 App 的「页面资源热更新包」：
 *   .output/public/hot-update/web-<内容哈希>.zip     ← 整站 Web 产物（zip 根目录就是 index.html）
 *   .output/public/hot-update/manifest.json          ← bundleId / path / sha256 / size
 *   .output/public/hot-update/builtin.json           ← 仅 bundleId，给新装 APK 判断「内置资源是否已等于远端」
 *
 * 由 package.json 的 postgenerate 钩子在 `pnpm generate` 之后自动运行；
 * 产物在 .output/public 里随站点一起部署（EdgeOne 等），不需要改服务器。
 * APK 构建会在 cap sync 前删掉 zip/manifest（只留 builtin.json），避免把整包再塞进 APK。
 *
 * bundleId 取「所有文件相对路径 + 各自 sha256」的哈希 → 内容相同就是同一个 id；
 * zip 自身的 sha256 放在 checksum 里，由 App 的 Capawesome Live Update 插件校验。
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const archiver = require("archiver");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, ".output", "public");
const HOT_DIR = path.join(PUBLIC_DIR, "hot-update");

function sha256(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function collectFiles(dir, prefix = "", out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".DS_Store" || entry.name === "Thumbs.db") continue;
    const abs = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    // 热更新产物自身不进入热更新包（否则 zip 会递归变大，manifest 也会自引用）
    if (rel === "hot-update" || rel.startsWith("hot-update/")) continue;
    if (entry.isDirectory()) collectFiles(abs, rel, out);
    else if (entry.isFile()) out.push({ abs, rel });
  }
  return out;
}

function zipFiles(files, zipPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });
    output.on("close", () => resolve(archive.pointer()));
    output.on("error", reject);
    archive.on("error", reject);
    archive.on("warning", (err) => {
      if (err.code === "ENOENT") console.warn("[hot-update] zip warning:", err.message);
      else reject(err);
    });
    archive.pipe(output);
    // 固定时间戳，尽量让同内容构建产出稳定的 zip（至少 checksum 不会因 mtime 变化）
    const fixedDate = new Date("2000-01-01T00:00:00Z");
    for (const file of files) {
      archive.file(file.abs, { name: file.rel, date: fixedDate });
    }
    archive.finalize();
  });
}

async function main() {
  if (!fs.existsSync(path.join(PUBLIC_DIR, "index.html"))) {
    console.error(`[hot-update] 找不到 ${path.join(PUBLIC_DIR, "index.html")}，先跑 nuxi generate`);
    process.exit(1);
  }
  // 每次构建都重新生成，避免上一次的旧 bundle 留在产物里
  fs.rmSync(HOT_DIR, { recursive: true, force: true });
  fs.mkdirSync(HOT_DIR, { recursive: true });

  const files = collectFiles(PUBLIC_DIR).sort((a, b) => a.rel.localeCompare(b.rel));
  const fingerprintParts = [];
  for (const file of files) {
    const bytes = fs.readFileSync(file.abs);
    file.bytes = bytes.length;
    fingerprintParts.push(`${file.rel}\0${sha256(bytes)}`);
  }
  const contentHash = sha256(Buffer.from(fingerprintParts.join("\n"), "utf8")).slice(0, 12);
  const bundleId = `web-${contentHash}`;
  const zipName = `${bundleId}.zip`;
  const zipPath = path.join(HOT_DIR, zipName);
  const zipBytes = await zipFiles(files, zipPath);
  const checksum = sha256(fs.readFileSync(zipPath));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = {
    schema: 1,
    bundleId,
    appVersion: typeof pkg.version === "string" ? pkg.version : "",
    // 相对「热更新目录」的路径：站点上是 /hot-update/web-*.zip，
    // GitHub Release 兜底通道上是 .../download/hot-update/web-*.zip（同名资产）。
    path: zipName,
    checksum,
    size: fs.statSync(zipPath).size,
    builtAt: new Date().toISOString(),
    notes: "页面与功能热更新（课程、词库、语法、交互与修复，无需安装 APK）",
  };
  // manifest 最后写：App 看到 manifest 时 zip 一定已经完整存在
  fs.writeFileSync(path.join(HOT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(HOT_DIR, "builtin.json"), JSON.stringify({ bundleId }, null, 2));
  console.log(
    `[hot-update] ${bundleId} · ${files.length} files · zip ${(zipBytes / 1048576).toFixed(2)} MB · ` +
      `sha256 ${checksum.slice(0, 12)}…`,
  );
  console.log(`[hot-update] 已写入 ${path.relative(ROOT, HOT_DIR)}/{manifest.json,builtin.json,${zipName}}`);
}

main().catch((err) => {
  console.error("[hot-update] 生成失败:", err && err.stack ? err.stack : err);
  // 失败不阻断整个站点发布（热更新只是增量能力；页面仍可用旧机制）。
  // 把错误留在构建产物里，线上可直接看为什么没有生成热更新包。
  try {
    fs.mkdirSync(HOT_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(HOT_DIR, "build-error.txt"),
      `${new Date().toISOString()}\n${err && err.stack ? err.stack : String(err)}\n`,
    );
  } catch {
    /* 连错误文件都写不了也只能放弃 */
  }
  process.exit(0);
});
