// 应用内热更新：纯逻辑 + 构建产物 + 引擎（课程数据 + 页面资源统一检查/点击应用）
// 运行：node tests/offline-tts/run.cjs
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mockState } from "@capacitor/core";
import { fsState } from "@capacitor/filesystem";
import { liveUpdateState, resetLiveUpdateMock } from "@capawesome/capacitor-live-update";
import {
  buildHotUpdateUrl,
  effectiveWebBundleId,
  hotUpdateBaseCandidates,
  hotUpdatePhase,
  parseHotUpdateManifest,
  shortBundleId,
  type HotUpdateManifest,
} from "../../app/utils/jpHotUpdate";
import {
  applyHotUpdate,
  checkHotUpdate,
  hasWebUpdate,
  hotButtonText,
  hotError,
  hotHasUpdate,
  webPhase,
} from "../../app/composables/jp/useJpHotUpdate";
import { hasDataUpdate } from "../../app/composables/jp/useJpDataUpdate";
import { readAppliedManifest } from "../../app/composables/jp/useJpData";
import { sha256Hex, type DataManifest } from "../../app/utils/jpDataPack";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${detail && !ok ? "  -> " + detail : ""}`);
}
function eq(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `实际 ${a}，期望 ${e}`);
}

const BASE = "https://www.jplingo.cn";
const ROOT = process.env.JPLINGO_ROOT || process.cwd();
const HOT_URL = `${BASE}/hot-update/manifest.json`;

let builtinId = "web-current";
let bundledData: DataManifest = { version: "sha256:v1", files: [] };

function stageData(manifest: DataManifest) {
  fsState.downloadContents.set(`${BASE}/data/manifest.json`, JSON.stringify(manifest));
}

function stageHot(manifest: HotUpdateManifest) {
  fsState.downloadContents.set(HOT_URL, JSON.stringify(manifest));
}

function manifestFor(bundleId: string): HotUpdateManifest {
  return {
    schema: 1,
    bundleId,
    appVersion: "1.2.89",
    path: `${bundleId}.zip`,
    checksum: "a".repeat(64),
    size: 20 * 1024 * 1024,
    builtAt: "2027-01-01T00:00:00.000Z",
    notes: "页面与功能热更新",
  };
}

function resetFs() {
  fsState.files.clear();
  fsState.contents.clear();
  fsState.downloads.length = 0;
  fsState.failUrls.clear();
  fsState.truncateTo.clear();
  fsState.downloadContents.clear();
}

function installFetchStub() {
  (globalThis as unknown as { fetch: (url: string) => Promise<unknown> }).fetch = async (url: string) => {
    const u = String(url);
    let body: unknown;
    if (u.includes("hot-update/builtin.json")) body = { bundleId: builtinId };
    else if (u.includes("data/manifest.json")) body = bundledData;
    else throw new Error(`测试不认识的 fetch：${u}`);
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(body)) };
  };
}

async function stageRemoteDataV2() {
  const text = JSON.stringify({ id: "hot-x" });
  const bytes = new TextEncoder().encode(text);
  fsState.downloadContents.set(`${BASE}/courses/hot-x.json`, text);
  const manifest: DataManifest = {
    version: "sha256:v2",
    generatedAt: "2027-01-01T00:00:00.000Z",
    base: BASE,
    files: [{ path: "courses/hot-x.json", size: bytes.length, sha256: await sha256Hex(bytes) }],
  };
  stageData(manifest);
  return manifest;
}

async function main() {
  console.log("\n[1] 纯逻辑：清单校验 / 状态判断 / URL");
  {
    const ok = parseHotUpdateManifest(manifestFor("web-abc123"));
    check("合法清单可解析", ok?.bundleId === "web-abc123");
    check("schema 不对拒绝", parseHotUpdateManifest({ ...manifestFor("web-a"), schema: 2 }) === null);
    check("path 越权拒绝", parseHotUpdateManifest({ ...manifestFor("web-a"), path: "../evil.zip" }) === null);
    check("checksum 不对拒绝", parseHotUpdateManifest({ ...manifestFor("web-a"), checksum: "xyz" }) === null);
    check("非 JSON 字符串拒绝", parseHotUpdateManifest("not-json") === null);
    eq("current 优先", effectiveWebBundleId("web-cur", "web-builtin"), "web-cur");
    eq("current=null 用内置判断", effectiveWebBundleId(null, "web-builtin"), "web-builtin");
    eq("相同即 current", hotUpdatePhase("web-a", "web-a", "web-builtin", null), "current");
    eq("内置相同也算 current", hotUpdatePhase("web-a", null, "web-a", null), "current");
    eq("next=manifest 是待重启", hotUpdatePhase("web-a", "web-old", "web-builtin", "web-a"), "pending");
    eq("否则有更新", hotUpdatePhase("web-a", "web-old", "web-builtin", null), "available");
    eq("URL 拼接去重斜杠", buildHotUpdateUrl("https://www.jplingo.cn/", "/hot-update/manifest.json"), "https://www.jplingo.cn/hot-update/manifest.json");
    eq("空 base 用根路径", buildHotUpdateUrl("", "hot-update/x.zip"), "/hot-update/x.zip");
    const bases = hotUpdateBaseCandidates("https://www.jplingo.cn/");
    eq("兜底顺序：自有站点优先", bases[0], "https://www.jplingo.cn/hot-update");
    check("兜底包含 GitHub 镜像", bases.some((b) => b.includes("gh-proxy.com/https://github.com/oklspko/jplingo/releases/download/hot-update")));
    eq("候选去重且无自有站点时也能兜底", new Set(hotUpdateBaseCandidates("")).size, hotUpdateBaseCandidates("").length);
    eq("path 不接受目录穿越/嵌套目录", parseHotUpdateManifest({ ...manifestFor("web-a"), path: "../x.zip" }) === null, true);
    eq("短 id 便于展示", shortBundleId("web-1234567890abcdef"), "web-1234567890ab…");
  }

  console.log("\n[2] 构建产物：hot-update 清单 / zip / builtin 一致");
  {
    const hotDir = path.join(ROOT, ".output", "public", "hot-update");
    const manifestPath = path.join(hotDir, "manifest.json");
    if (fs.existsSync(manifestPath)) {
      const manifest = parseHotUpdateManifest(fs.readFileSync(manifestPath, "utf8"));
      check("构建产物 manifest 可解析", !!manifest);
      if (manifest) {
        const zipPath = path.join(hotDir, manifest.path);
        check("zip 存在", fs.existsSync(zipPath));
        if (fs.existsSync(zipPath)) {
          const bytes = fs.readFileSync(zipPath);
          const got = crypto.createHash("sha256").update(bytes).digest("hex");
          eq("manifest.checksum = zip 的 sha256", got, manifest.checksum);
          eq("manifest.size = zip 字节数", bytes.length, manifest.size);
          check(
            "bundleId 由内容哈希组成（web-12 位）",
            /^web-[0-9a-f]{12}$/.test(manifest.bundleId),
            manifest.bundleId,
          );
          check("zip 根目录含 index.html", bytes.includes(Buffer.from("index.html")));
          check("zip 不含 hot-update 自身（不递归）", !bytes.includes(Buffer.from("hot-update/")));
        }
        const builtin = JSON.parse(fs.readFileSync(path.join(hotDir, "builtin.json"), "utf8")) as { bundleId?: string };
        eq("builtin.json 与 manifest bundleId 一致", builtin.bundleId, manifest.bundleId);
      }
    } else {
      console.log("  [skip] 还没有 .output/public/hot-update（先 pnpm generate）");
    }
  }

  console.log("\n[3] 引擎：内置相同不提示；有更新时点击下载并切换；数据与页面一起更新；失败保留旧版");
  (globalThis as unknown as Record<string, unknown>).useRuntimeConfig = () => ({
    public: { dataBaseUrl: BASE, buildId: "test" },
  });
  mockState.native = true;
  mockState.pluginAvailable = true;
  installFetchStub();
  resetFs();
  stageData(bundledData);
  builtinId = "web-current";

  // A. 新装 APK：current=null，但内置 bundleId 与远端一致 → 不提示更新
  resetLiveUpdateMock();
  stageHot(manifestFor("web-current"));
  await checkHotUpdate();
  eq("内置页面资源已是最新：无页面更新", hasWebUpdate.value, false);
  eq("无数据更新", hasDataUpdate.value, false);
  eq("整体无热更新", hotHasUpdate.value, false);
  eq("状态为 current", webPhase.value, "current");

  // B. 有页面更新：check → 点击 → downloadBundle(checksum) → setNextBundle → reload
  resetLiveUpdateMock();
  liveUpdateState.currentBundleId = "web-old";
  stageHot(manifestFor("web-new"));
  await checkHotUpdate();
  eq("发现页面更新", hasWebUpdate.value, true);
  eq("状态为 available", webPhase.value, "available");
  check("按钮显示立即热更新并带大小", hotButtonText.value.includes("立即热更新"), hotButtonText.value);
  const okB = await applyHotUpdate();
  eq("应用成功", okB, true);
  eq("下载了一次页面资源", liveUpdateState.downloads.length, 1);
  eq("下载 URL 正确", liveUpdateState.downloads[0]?.url, `${BASE}/hot-update/web-new.zip`);
  eq("下载的 bundleId 正确", liveUpdateState.downloads[0]?.bundleId, "web-new");
  eq("下载时带 checksum", liveUpdateState.downloads[0]?.checksum, "a".repeat(64));
  eq("setNextBundle 了正确 id", liveUpdateState.setNextCalls, ["web-new"]);
  eq("reload 一次", liveUpdateState.reloads, 1);

  // C. 上次已下载但没重启：next=manifest → 点击只 reload，不重新下载
  resetLiveUpdateMock();
  liveUpdateState.currentBundleId = "web-old";
  liveUpdateState.nextBundleId = "web-pending";
  stageHot(manifestFor("web-pending"));
  await checkHotUpdate();
  eq("待重启状态", webPhase.value, "pending");
  eq("按钮改为立即重启生效", hotButtonText.value, "立即重启生效");
  const okC = await applyHotUpdate();
  eq("应用成功", okC, true);
  eq("没有重新下载", liveUpdateState.downloads.length, 0);
  eq("没有重复 setNextBundle", liveUpdateState.setNextCalls.length, 0);
  eq("只 reload 一次", liveUpdateState.reloads, 1);

  // D. 数据和页面都有更新：点击一次，先更新数据，再下载/切换页面
  resetLiveUpdateMock();
  liveUpdateState.currentBundleId = "web-old";
  const remoteData = await stageRemoteDataV2();
  stageHot(manifestFor("web-new2"));
  await checkHotUpdate();
  eq("同时发现数据更新", hasDataUpdate.value, true);
  eq("同时发现页面更新", hasWebUpdate.value, true);
  eq("整体有热更新", hotHasUpdate.value, true);
  const okD = await applyHotUpdate();
  eq("应用成功", okD, true);
  eq("数据更新到远端版本", (await readAppliedManifest())?.version, remoteData.version);
  eq("数据更新后已无待更新", hasDataUpdate.value, false);
  eq("页面资源下载一次", liveUpdateState.downloads.length, 1);
  eq("页面资源下载 id 正确", liveUpdateState.downloads[0]?.bundleId, "web-new2");
  eq("最后 reload 生效", liveUpdateState.reloads, 1);

  // E. 页面下载失败：保留旧版，不 setNextBundle，不 reload
  resetLiveUpdateMock();
  liveUpdateState.currentBundleId = "web-old";
  stageHot(manifestFor("web-fail"));
  await checkHotUpdate();
  eq("发现页面更新", hasWebUpdate.value, true);
  liveUpdateState.downloadError = { code: "REQUEST_FAILED", message: "network down" };
  const okE = await applyHotUpdate();
  eq("应用失败返回 false", okE, false);
  eq("失败时没有 setNextBundle", liveUpdateState.setNextCalls.length, 0);
  eq("失败时没有 reload", liveUpdateState.reloads, 0);
  check("错误信息可见", hotError.value.includes("页面热更新失败"), hotError.value);

  // F. 同 id 已下载（BUNDLE_ALREADY_EXISTS）：忽略该错，仍能 setNextBundle/reload
  resetLiveUpdateMock();
  liveUpdateState.currentBundleId = "web-old";
  stageHot(manifestFor("web-exists"));
  await checkHotUpdate();
  liveUpdateState.downloadError = { code: "BUNDLE_ALREADY_EXISTS", message: "already exists" };
  const okF = await applyHotUpdate();
  eq("已存在的 bundle 也能继续应用", okF, true);
  eq("setNextBundle 被调用", liveUpdateState.setNextCalls, ["web-exists"]);
  eq("reload 一次", liveUpdateState.reloads, 1);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail ?? ""}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
