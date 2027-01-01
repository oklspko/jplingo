import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { computed, ref } from "vue";
import {
  applyDataUpdate,
  checkDataUpdate,
  dataChecking,
  dataError,
  dataInfo,
  dataUpdating,
  hasDataUpdate,
  pendingBytes,
} from "~/composables/jp/useJpDataUpdate";
import { formatBytes } from "~/utils/jpFormat";
import {
  buildHotUpdateUrl,
  hotUpdateBaseCandidates,
  hotUpdatePhase,
  parseHotUpdateManifest,
  shortBundleId,
  type HotUpdateManifest,
  type HotUpdatePhase,
} from "~/utils/jpHotUpdate";
import { base64ToBytes } from "~/utils/jpDataPack";

/**
 * 应用内热更新（原生端）：把原来的「课程数据热更新」和新的「页面资源热更新」合并成一次检查/一次点击。
 *
 * - 数据层：复用 useJpDataUpdate（manifest → 只下变化的课程/词库/语法 JSON → 校验 → 写缓存）。
 * - 页面层：Capawesome Live Update（原生端自托管 bundle）：
 *     远端 hot-update/manifest.json → 与当前/内置/待生效 bundle 比较
 *     → downloadBundle({ url, bundleId, checksum }) 下载校验 zip
 *     → setNextBundle() → reload() 切换到新页面资源。
 * - 只检查、不自动下载；在线时由 app/plugins/jp-hot-update.client.ts 自动检查，
 *   用户点击「立即热更新」后先更新数据（如有）、再切换页面资源（如有）。
 * - 所有失败都保留旧数据/旧页面资源；页面资源启动失败由插件的 readyTimeout 回退到内置资源。
 */

const HOT_DIR = "jp-hot-update";

export const webChecking = ref(false);
export const webUpdating = ref(false);
export const webError = ref("");
export const webInfo = ref("");
export const hasWebUpdate = ref(false);
export const remoteWebBundleId = ref("");
export const remoteWebVersion = ref("");
export const webUpdateSize = ref(0);
export const webCurrentBundleId = ref<string | null>(null);
export const webNextBundleId = ref<string | null>(null);
export const builtinWebBundleId = ref<string | null>(null);
/** 这次 manifest 是从哪个热更新目录拿到的（站点 /hot-update 或 GitHub Release 兜底） */
export const hotUpdateBase = ref("");
export const webPhase = ref<HotUpdatePhase>("current");
export const webProgress = ref(0);
export const webManifestChecked = ref(false);

const hotCheckRunning = ref(false);
const hotApplying = ref(false);
const hotChecked = ref(false);
export const hotActionError = ref("");

let latestManifest: HotUpdateManifest | null = null;
let builtinLoaded = false;

function remoteBase(): string {
  try {
    const config = useRuntimeConfig();
    return String(config.public.dataBaseUrl || "").replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

async function ensureHotDir(): Promise<void> {
  try {
    await Filesystem.mkdir({ path: HOT_DIR, directory: Directory.Data, recursive: true });
  } catch {
    /* 目录已存在 */
  }
}

async function fetchRemoteHotManifest(): Promise<HotUpdateManifest> {
  const base = remoteBase();
  await ensureHotDir();
  const target = `${HOT_DIR}/manifest.remote.json`;
  let lastError: unknown = null;
  for (const candidate of hotUpdateBaseCandidates(base)) {
    try {
      const url = buildHotUpdateUrl(candidate, "manifest.json");
      // 线上静态站点不返回 ACAO，必须用原生 Filesystem.downloadFile，不能 fetch（同数据清单）
      await Filesystem.downloadFile({ url, path: target, directory: Directory.Data });
      const res = await Filesystem.readFile({ path: target, directory: Directory.Data });
      if (typeof res.data !== "string") throw new Error("读取热更新清单失败");
      const text = new TextDecoder().decode(base64ToBytes(res.data));
      const manifest = parseHotUpdateManifest(text);
      if (!manifest) throw new Error("热更新清单格式不正确");
      hotUpdateBase.value = candidate;
      return manifest;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    `热更新清单获取失败：${lastError instanceof Error ? lastError.message : String(lastError ?? "未知原因")}`,
  );
}

async function readBuiltinBundleId(): Promise<string | null> {
  if (builtinLoaded) return builtinWebBundleId.value;
  builtinLoaded = true;
  try {
    const res = await fetch("/hot-update/builtin.json", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { bundleId?: unknown };
    if (typeof data?.bundleId === "string") {
      builtinWebBundleId.value = data.bundleId;
      return data.bundleId;
    }
  } catch {
    /* 当前由热更新 bundle 渲染时没有这个文件：只有 currentBundleId=null 才会走到这里 */
  }
  return null;
}

type LiveUpdateModule = typeof import("@capawesome/capacitor-live-update");
let liveUpdatePromise: Promise<LiveUpdateModule | null> | null = null;

async function getLiveUpdate(): Promise<LiveUpdateModule | null> {
  if (!Capacitor.isNativePlatform()) return null;
  if (!liveUpdatePromise) {
    liveUpdatePromise = import("@capawesome/capacitor-live-update").catch(() => null);
  }
  return liveUpdatePromise;
}

/** 只检查页面资源（不下载）；由 checkHotUpdate 统一调用，也可单独调用。 */
export async function checkWebUpdate(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (webChecking.value || webUpdating.value) return;
  webChecking.value = true;
  webError.value = "";
  try {
    if (!isOnline()) {
      webInfo.value = "当前离线，联网后会自动检测热更新";
      return;
    }
    const live = await getLiveUpdate();
    if (!live || !Capacitor.isPluginAvailable("LiveUpdate")) {
      webInfo.value = "当前 App 不支持页面热更新（需要安装带热更新插件的新版本 APK）";
      hasWebUpdate.value = false;
      return;
    }
    const [current, next] = await Promise.all([
      live.LiveUpdate.getCurrentBundle(),
      live.LiveUpdate.getNextBundle(),
    ]);
    webCurrentBundleId.value = current?.bundleId ?? null;
    webNextBundleId.value = next?.bundleId ?? null;
    const builtin = webCurrentBundleId.value ? null : await readBuiltinBundleId();
    const manifest = await fetchRemoteHotManifest();
    latestManifest = manifest;
    remoteWebBundleId.value = manifest.bundleId;
    remoteWebVersion.value = manifest.appVersion || "";
    webUpdateSize.value = manifest.size || 0;
    webPhase.value = hotUpdatePhase(
      manifest.bundleId,
      webCurrentBundleId.value,
      builtin,
      webNextBundleId.value,
    );
    hasWebUpdate.value = webPhase.value !== "current";
    webManifestChecked.value = true;
    if (webPhase.value === "current") {
      webInfo.value = `页面资源已是最新（${shortBundleId(manifest.bundleId)}）`;
    } else if (webPhase.value === "pending") {
      webInfo.value = `页面热更新已下载（${shortBundleId(manifest.bundleId)}），重启 App 后生效`;
    } else {
      webInfo.value = `发现页面热更新${manifest.size ? `（${formatBytes(manifest.size)}）` : ""}`;
    }
  } catch (err) {
    webError.value = `无法获取页面热更新：${err instanceof Error ? err.message : String(err)}`;
    webInfo.value = "";
    hasWebUpdate.value = false;
  } finally {
    webChecking.value = false;
  }
}

/** 统一检查：课程/词库/语法数据 + 页面资源；原生在线时由启动插件自动调用。 */
export async function checkHotUpdate(force = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (hotCheckRunning.value) return;
  hotCheckRunning.value = true;
  hotActionError.value = "";
  try {
    if (!isOnline()) {
      webInfo.value = "当前离线，联网后会自动检测热更新";
      return;
    }
    await Promise.all([checkDataUpdate(force), checkWebUpdate()]);
    hotChecked.value = true;
  } catch (err) {
    hotActionError.value = `检查热更新失败：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    hotCheckRunning.value = false;
  }
}

/**
 * 下载并切换页面资源。已有 nextBundleId === manifest.bundleId 时（上次已下载未重启）
 * 只 reload；否则先 downloadBundle（插件校验 sha256）→ setNextBundle → reload。
 */
async function applyWebUpdate(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (webUpdating.value) return false;
  const live = await getLiveUpdate();
  if (!live || !Capacitor.isPluginAvailable("LiveUpdate")) {
    webError.value = "当前 App 不支持页面热更新，请先安装新版 APK";
    return false;
  }
  let manifest = latestManifest;
  if (!manifest) {
    await checkWebUpdate();
    manifest = latestManifest;
  }
  if (!manifest) return false;
  webUpdating.value = true;
  webError.value = "";
  webProgress.value = 0;
  let progressHandle: { remove: () => Promise<void> } | null = null;
  try {
    try {
      progressHandle = await live.LiveUpdate.addListener("downloadBundleProgress", (event) => {
        const percent = Number((event as { percent?: number }).percent);
        if (Number.isFinite(percent)) webProgress.value = Math.max(0, Math.min(1, percent));
      });
    } catch {
      /* 进度监听不是必需的 */
    }
    const next = await live.LiveUpdate.getNextBundle();
    if (next?.bundleId !== manifest.bundleId) {
      if (!hotUpdateBase.value) throw new Error("还没有拿到热更新清单，请先检查热更新");
      const url = buildHotUpdateUrl(hotUpdateBase.value, manifest.path);
      webInfo.value = `正在下载页面资源${manifest.size ? `（${formatBytes(manifest.size)}）` : ""}…`;
      try {
        await live.LiveUpdate.downloadBundle({
          url,
          bundleId: manifest.bundleId,
          checksum: manifest.checksum,
        });
      } catch (err) {
        // 之前下载过同一 id（比如上次没切换成功）就直接继续设置
        if ((err as { code?: string })?.code !== "BUNDLE_ALREADY_EXISTS") throw err;
      }
      await live.LiveUpdate.setNextBundle({ bundleId: manifest.bundleId });
      webNextBundleId.value = manifest.bundleId;
    }
    webInfo.value = "页面资源已准备好，正在重启应用…";
    await live.LiveUpdate.reload();
    return true;
  } catch (err) {
    webError.value = `页面热更新失败：${err instanceof Error ? err.message : String(err)}`;
    webInfo.value = "";
    return false;
  } finally {
    webUpdating.value = false;
    webProgress.value = 0;
    try {
      await progressHandle?.remove();
    } catch {
      /* 忽略 */
    }
  }
}

/** 点击「立即热更新」：先应用有更新的数据，再切换有更新的页面资源。 */
export async function applyHotUpdate(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (hotApplying.value || hotUpdating.value) return false;
  hotApplying.value = true;
  hotActionError.value = "";
  try {
    if (!hasDataUpdate.value && !hasWebUpdate.value) {
      await checkHotUpdate(true);
    }
    if (!hasDataUpdate.value && !hasWebUpdate.value) return false;
    let didData = false;
    if (hasDataUpdate.value) {
      didData = await applyDataUpdate();
      if (!didData) {
        hotActionError.value = dataError.value || "课程数据更新失败";
        return false;
      }
    }
    if (hasWebUpdate.value) {
      const ok = await applyWebUpdate();
      if (!ok) {
        hotActionError.value = webError.value || "页面资源热更新失败";
        return false;
      }
      return true;
    }
    if (didData) {
      webInfo.value = "数据已更新，正在重新加载…";
      if (typeof window !== "undefined") window.location.reload();
      return true;
    }
    return false;
  } finally {
    hotApplying.value = false;
  }
}

/* ===================== 给页面用的展示状态 ===================== */

export const hotSupported = computed(() => Capacitor.isNativePlatform());
export const hotChecking = computed(() => hotCheckRunning.value || dataChecking.value || webChecking.value);
export const hotUpdating = computed(() => hotApplying.value || dataUpdating.value || webUpdating.value);
export const hotBusy = computed(() => hotChecking.value || hotUpdating.value);
export const hotHasUpdate = computed(() => hasDataUpdate.value || hasWebUpdate.value);
export const hotError = computed(
  () => hotActionError.value || webError.value || dataError.value || "",
);
export const hotPendingBytes = computed(
  () => pendingBytes.value + (hasWebUpdate.value && webPhase.value !== "pending" ? webUpdateSize.value : 0),
);
export const hotPendingText = computed(() => formatBytes(hotPendingBytes.value));
export const hotAvailableText = computed(() => {
  const parts: string[] = [];
  if (hasDataUpdate.value) parts.push("课程/词库/语法数据");
  if (hasWebUpdate.value) {
    parts.push(webPhase.value === "pending" ? "页面资源已下载（重启生效）" : "页面资源");
  }
  return parts.length ? `发现热更新：${parts.join(" + ")}` : "";
});
export const hotButtonText = computed(() => {
  if (hotUpdating.value) return "热更新中…";
  if (hotChecking.value) return "检查中…";
  if (hotHasUpdate.value) {
    if (webPhase.value === "pending" && !hasDataUpdate.value) return "立即重启生效";
    return `立即热更新${hotPendingBytes.value > 0 ? `（${hotPendingText.value}）` : ""}`;
  }
  return "检查热更新";
});
export const hotStatusText = computed(() => {
  if (hotBusy.value) return "正在检查/更新热更新…";
  if (hotError.value) return "热更新检查未完成";
  if (hotHasUpdate.value) return hotAvailableText.value;
  if (hotChecked.value) return "热更新已是最新 ✅";
  return "联网后会自动检测热更新";
});
export const hotDataLine = computed(() => dataInfo.value || (hasDataUpdate.value ? "有新的课程数据" : ""));
export const hotWebLine = computed(() => webInfo.value || "");
export const hotProgressPercent = computed(() => {
  if (webUpdating.value && webProgress.value > 0) return Math.round(webProgress.value * 100);
  return 0;
});

export function useJpHotUpdate() {
  return {
    hotSupported,
    hotChecking,
    hotUpdating,
    hotBusy,
    hotHasUpdate,
    hotError,
    hotChecked,
    hotPendingText,
    hotAvailableText,
    hotButtonText,
    hotStatusText,
    hotDataLine,
    hotWebLine,
    hotProgressPercent,
    webCurrentBundleId,
    webNextBundleId,
    remoteWebBundleId,
    remoteWebVersion,
    webManifestChecked,
    checkHotUpdate,
    applyHotUpdate,
  };
}
