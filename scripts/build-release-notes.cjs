#!/usr/bin/env node
/**
 * 从 CHANGELOG.md 取当前版本（或指定 tag）的小节，生成 .release-notes.md
 * → 供 GitHub Actions 的 softprops/action-gh-release 作为 Release body（body_path）。
 *
 * 用法：node scripts/build-release-notes.cjs [tag]   # 默认用 package.json 的 version
 * 约定：CHANGELOG.md 里每次发版有一个 `## vX.Y.Z` 小节（顶部最新）。
 */
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = String(process.argv[2] || pkg.version || "").replace(/^v/i, "").trim();
const md = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8").replace(/\r\n/g, "\n");
const lines = md.split("\n");
const isHead = (l) => /^##\s+v?\d/.test(l);
const re = new RegExp("^##\\s+v?" + version.replace(/\./g, "\\.") + "(\\s|$|[—–-])");
let start = -1;
for (let i = 0; i < lines.length; i++) {
  if (re.test(lines[i])) { start = i; break; }
}
let body = "";
if (start >= 0) {
  let end = lines.length;
  for (let j = start + 1; j < lines.length; j++) if (isHead(lines[j])) { end = j; break; }
  body = lines.slice(start, end).join("\n").trim();
}
if (!body) {
  body = `## v${version} 更新说明\n\n（本次未填写更新说明，请查看 CHANGELOG.md）`;
  console.warn(`[release-notes] 未在 CHANGELOG.md 找到 v${version} 小节，使用占位说明`);
}
const out = body + `\n\n---\n📄 完整更新说明：https://github.com/oklspko/jplingo/blob/main/CHANGELOG.md\n`;
fs.writeFileSync(path.join(root, ".release-notes.md"), out, "utf8");
console.log(`[release-notes] wrote .release-notes.md for v${version} (${out.length} chars)`);
