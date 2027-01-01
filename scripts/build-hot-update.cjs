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
const zlib = require("node:zlib");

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

// 自己写 ZIP，不依赖 archiver/第三方包（EdgeOne 等构建环境的依赖安装不可控，
// 少一个依赖就少一种构建失败；Node 自带 zlib 足够，ZIP 结构也很小）。
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 极简 ZIP（deflate，固定时间戳）：只支持 <4GB、<65535 个文件，本项目足够。 */
function zipFiles(files, zipPath) {
  const fixedDate = new Date("2000-01-01T00:00:00Z");
  const dosTime = 0;
  const dosDate =
    ((fixedDate.getUTCFullYear() - 1980) << 9) |
    ((fixedDate.getUTCMonth() + 1) << 5) |
    fixedDate.getUTCDate();
  const fd = fs.openSync(zipPath, "w");
  const entries = [];
  let offset = 0;
  try {
    for (const file of files) {
      const data = fs.readFileSync(file.abs);
      let method = 8;
      let compressed = zlib.deflateRawSync(data, { level: 6 });
      if (compressed.length >= data.length) {
        method = 0;
        compressed = data;
      }
      const crc = crc32(data);
      const nameBuf = Buffer.from(file.rel, "utf8");
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0x0800, 6); // UTF-8 文件名
      local.writeUInt16LE(method, 8);
      local.writeUInt16LE(dosTime, 10);
      local.writeUInt16LE(dosDate, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(compressed.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(nameBuf.length, 26);
      local.writeUInt16LE(0, 28);
      fs.writeSync(fd, local);
      fs.writeSync(fd, nameBuf);
      fs.writeSync(fd, compressed);
      entries.push({
        nameBuf,
        crc,
        compressedSize: compressed.length,
        size: data.length,
        method,
        offset,
      });
      offset += local.length + nameBuf.length + compressed.length;
    }
    const cdStart = offset;
    let cdSize = 0;
    for (const e of entries) {
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(0x0800, 8);
      central.writeUInt16LE(e.method, 10);
      central.writeUInt16LE(dosTime, 12);
      central.writeUInt16LE(dosDate, 14);
      central.writeUInt32LE(e.crc, 16);
      central.writeUInt32LE(e.compressedSize, 20);
      central.writeUInt32LE(e.size, 24);
      central.writeUInt16LE(e.nameBuf.length, 28);
      central.writeUInt16LE(0, 30);
      central.writeUInt16LE(0, 32);
      central.writeUInt16LE(0, 34);
      central.writeUInt16LE(0, 36);
      central.writeUInt32LE(0, 38);
      central.writeUInt32LE(e.offset, 42);
      fs.writeSync(fd, central);
      fs.writeSync(fd, e.nameBuf);
      cdSize += central.length + e.nameBuf.length;
    }
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdStart, 16);
    eocd.writeUInt16LE(0, 20);
    fs.writeSync(fd, eocd);
    return offset + cdSize + eocd.length;
  } finally {
    fs.closeSync(fd);
  }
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
  const zipBytes = zipFiles(files, zipPath);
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
