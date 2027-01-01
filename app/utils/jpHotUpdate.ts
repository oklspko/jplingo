// 页面资源热更新（Capacitor Live Update）的清单与纯逻辑。
// 构建期由 scripts/build-hot-update.cjs 生成 hot-update/manifest.json + zip；
// 这里只做校验/比较/URL 拼接，方便在 Node 测试里直接验证。

export interface HotUpdateManifest {
  schema: 1;
  /** 内容哈希：同一份页面资源得到同一个 id（web-xxxxxxxxxxxx） */
  bundleId: string;
  /** 生成这份资源时的 package.json 版本（仅用于展示/排查） */
  appVersion?: string;
  /** 相对热更新目录的 zip 路径，例如 web-xxxxxxxxxxxx.zip（GitHub Release 兜底通道同名） */
  path: string;
  /** zip 的 SHA-256（hex），下载后由原生插件校验 */
  checksum: string;
  size?: number;
  builtAt?: string;
  notes?: string;
}

export type HotUpdatePhase = "current" | "pending" | "available";

const BUNDLE_ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
const PATH_RE = /^[A-Za-z0-9._-]+\.zip$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

/** 解析并校验远端 hot-update/manifest.json；非法清单一律返回 null。 */
export function parseHotUpdateManifest(raw: unknown): HotUpdateManifest | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if (o.schema !== 1) return null;
  if (typeof o.bundleId !== "string" || !BUNDLE_ID_RE.test(o.bundleId)) return null;
  if (typeof o.path !== "string" || !PATH_RE.test(o.path)) return null;
  if (typeof o.checksum !== "string" || !SHA256_RE.test(o.checksum)) return null;
  if (
    o.size !== undefined &&
    (typeof o.size !== "number" || !Number.isFinite(o.size) || o.size <= 0)
  ) {
    return null;
  }
  const manifest: HotUpdateManifest = {
    schema: 1,
    bundleId: o.bundleId,
    path: o.path,
    checksum: o.checksum.toLowerCase(),
  };
  if (typeof o.appVersion === "string") manifest.appVersion = o.appVersion;
  if (typeof o.builtAt === "string") manifest.builtAt = o.builtAt;
  if (typeof o.notes === "string") manifest.notes = o.notes;
  if (typeof o.size === "number") manifest.size = o.size;
  return manifest;
}

/** 把 dataBaseUrl 与相对路径拼成绝对 URL（base 为空时退回同源根路径）。 */
export function buildHotUpdateUrl(baseUrl: string, relativePath: string): string {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  const rel = String(relativePath || "").replace(/^\/+/, "");
  return `${base}/${rel}`;
}

/**
 * GitHub Release 兜底通道：build-apk 工作流每次 push main 后把页面热更新资源
 * 上传到名为 `hot-update` 的滚动 prerelease（manifest.json 与 web-*.zip 同名资产）。
 * 站点（www.jplingo.cn）暂时不可用/还没部署最新构建时，App 仍能从 GitHub 镜像拿到。
 * 顺序：自有站点的 /hot-update → 镜像前缀 → GitHub 直连。
 */
export const GITHUB_HOT_UPDATE_BASE =
  "https://github.com/oklspko/jplingo/releases/download/hot-update";
export const HOT_UPDATE_MIRROR_PREFIXES = [
  "https://gh-proxy.com/",
  "https://ghfast.top/",
  "https://ghproxy.net/",
];

export function hotUpdateBaseCandidates(dataBaseUrl: string): string[] {
  const out: string[] = [];
  const push = (s: string) => {
    if (s && !out.includes(s)) out.push(s);
  };
  const own = String(dataBaseUrl || "").replace(/\/+$/, "");
  if (own) push(`${own}/hot-update`);
  for (const prefix of HOT_UPDATE_MIRROR_PREFIXES) {
    push(`${prefix}${GITHUB_HOT_UPDATE_BASE}`);
  }
  push(GITHUB_HOT_UPDATE_BASE);
  return out;
}

/**
 * 当前生效的页面资源 id。
 * Capawesome 原生插件在运行内置（APK 自带）资源时 currentBundleId 为 null；
 * 这时用包内的 hot-update/builtin.json 判断内置资源是否已经等于远端 manifest，
 * 避免刚装好 APK 就无意义地再下载一遍同一份内容。
 */
export function effectiveWebBundleId(
  currentBundleId: string | null,
  builtinBundleId: string | null,
): string | null {
  return currentBundleId || builtinBundleId || null;
}

/** 远端资源相对本机当前资源处于什么状态。 */
export function hotUpdatePhase(
  manifestBundleId: string,
  currentBundleId: string | null,
  builtinBundleId: string | null,
  nextBundleId: string | null,
): HotUpdatePhase {
  if (effectiveWebBundleId(currentBundleId, builtinBundleId) === manifestBundleId) {
    return "current";
  }
  if (nextBundleId === manifestBundleId) return "pending";
  return "available";
}

/** 仅用于 UI 的短 id（web-abcdef123456 → web-abcdef12）。 */
export function shortBundleId(id: string | null | undefined): string {
  if (!id) return "";
  return id.length > 16 ? `${id.slice(0, 16)}…` : id;
}
