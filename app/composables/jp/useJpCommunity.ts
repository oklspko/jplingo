// 社区课程：上传 → 管理员审核 → 上架 → 下载 / 导入 → 后续版本自动更新
//
// 当前部署没有可用的服务端（自托管 Supabase 未开放建表给本机），所以社区数据先存
// 本机 localStorage（同一浏览器多标签共享）。数据形状与后续迁 Supabase 的表
// community_courses（见 self-host/db/0002_community_courses.sql）保持一致。
import { ref } from "vue";
import type { JpCourse, JpCoursePack } from "~/types/jp";
import { importPackFromData } from "~/composables/jp/useJpImportedPacks";
import { buildSingleCoursePack, saveOrShareJson } from "~/composables/jp/useJpExport";

export type CommunityStatus = "pending" | "approved" | "rejected";

export interface CommunityPayload {
  coursePacks: JpCoursePack[];
  courses: Record<string, JpCourse>;
}

export interface CommunityCourse {
  id: string;
  title: string;
  description: string;
  author: string;
  level: string;
  status: CommunityStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  reviewNote: string;
  reviewedAt: string;
  downloads: number;
  courseCount: number;
  statementCount: number;
  packIds: string[];
  payload: CommunityPayload;
}

export interface CommunitySubscription {
  courseId: string;
  version: number;
  title: string;
  importedAt: string;
}

const STORE_KEY = "jp-lingo-community-v1";
const SUBS_KEY = "jp-lingo-community-subs-v1";
const ADMIN_KEY = "jp-lingo-community-admin-v1";

/** 演示管理账号（本机版固定账号；后续接服务器后改成 Supabase 账号 + community_admins 表） */
export const COMMUNITY_ADMIN_ACCOUNT = "admin";
export const COMMUNITY_ADMIN_PASSWORD = "jplingo-admin";

export const communityCourses = ref<CommunityCourse[]>([]);
export const communitySubs = ref<CommunitySubscription[]>([]);
export const communityAdmin = ref(false);
export const communityNotice = ref("");
let loaded = false;

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("写入社区课程数据失败：", err);
  }
}

export function ensureCommunityLoaded(): void {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  communityCourses.value = readJson<CommunityCourse[]>(STORE_KEY, []);
  communitySubs.value = readJson<CommunitySubscription[]>(SUBS_KEY, []);
  try {
    communityAdmin.value = localStorage.getItem(ADMIN_KEY) === "1";
  } catch {}
}

/** 重新从 localStorage 读取（别的标签页改过数据时用） */
export function reloadCommunity(): void {
  loaded = false;
  ensureCommunityLoaded();
}

function persistCourses(): void {
  writeJson(STORE_KEY, communityCourses.value);
}
function persistSubs(): void {
  writeJson(SUBS_KEY, communitySubs.value);
}

export function listApprovedCommunityCourses(): CommunityCourse[] {
  ensureCommunityLoaded();
  return communityCourses.value
    .filter((c) => c.status === "approved")
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export function listMyCommunityCourses(): CommunityCourse[] {
  ensureCommunityLoaded();
  return [...communityCourses.value].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export function listAllCommunityCourses(): CommunityCourse[] {
  ensureCommunityLoaded();
  return [...communityCourses.value].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

// ============ 课程包校验 ============

export interface ParsedCommunityPayload {
  payload: CommunityPayload;
  title: string;
  level: string;
  packIds: string[];
  courseCount: number;
  statementCount: number;
}

export function normalizeCommunityPayload(data: unknown): ParsedCommunityPayload {
  if (!data || typeof data !== "object") throw new Error("不是合法的 JSON");
  const obj = data as Record<string, any>;

  let packs: JpCoursePack[];
  let rawCourses: Record<string, JpCourse>;

  if (obj.courses && typeof obj.courses === "object" && Array.isArray(obj.coursePacks)) {
    packs = obj.coursePacks;
    rawCourses = obj.courses;
  } else if (obj.id && Array.isArray(obj.statements)) {
    const built = buildSingleCoursePack(obj as JpCourse);
    packs = built.coursePacks;
    rawCourses = built.courses as unknown as Record<string, JpCourse>;
  } else {
    throw new Error("格式不对：需要课程包（coursePacks + courses）或单课 JSON（id + statements）");
  }
  if (!packs.length) throw new Error("课程包里没有课程");

  const cleanPacks: JpCoursePack[] = [];
  const courses: Record<string, JpCourse> = {};
  const packIds: string[] = [];
  let courseCount = 0;
  let statementCount = 0;

  for (const p of packs) {
    if (!p || !p.id) throw new Error("课程包缺少 id");
    const ids: string[] = Array.isArray(p.courses) ? p.courses.map(String) : [];
    if (!ids.length) throw new Error(`课程包「${p.title || p.id}」里没有课程`);
    for (const cid of ids) {
      const course = rawCourses[`${p.id}/${cid}`] ?? rawCourses[cid];
      if (!course || !Array.isArray(course.statements)) {
        throw new Error(`缺少课程内容：${p.id}/${cid}`);
      }
      if (!course.statements.length) throw new Error(`课程「${course.title || cid}」是空的（没有句子）`);
      courses[`${p.id}/${cid}`] = course;
      courseCount++;
      statementCount += course.statements.length;
    }
    cleanPacks.push({
      id: String(p.id),
      title: p.title || String(p.id),
      language: p.language || "ja",
      level: p.level || "",
      description: p.description || "",
      courses: ids,
    });
    packIds.push(String(p.id));
  }
  if (!courseCount) throw new Error("没有可用的课程");

  const firstPack = cleanPacks[0];
  return {
    payload: { coursePacks: cleanPacks, courses },
    title: firstPack.title || "",
    level: firstPack.level || "",
    packIds,
    courseCount,
    statementCount,
  };
}

// ============ 上传 / 新版本 ============

export interface SubmitCommunityInput {
  title: string;
  description?: string;
  author?: string;
  level?: string;
  payload: CommunityPayload;
  /** 传入 = 给已有课程上传新版本（version+1，重新进入待审核） */
  existingId?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function submitCommunityCourse(input: SubmitCommunityInput): CommunityCourse {
  ensureCommunityLoaded();
  const title = (input.title || "").trim();
  if (!title) throw new Error("请填写课程标题");
  const stats = normalizeCommunityPayload(input.payload);

  const prev = input.existingId
    ? communityCourses.value.find((c) => c.id === input.existingId)
    : undefined;
  const iso = nowIso();
  if (prev) {
    prev.title = title;
    prev.description = (input.description ?? prev.description ?? "").trim();
    prev.author = (input.author ?? prev.author ?? "").trim();
    prev.level = (input.level ?? prev.level ?? stats.level ?? "").trim();
    prev.payload = stats.payload;
    prev.courseCount = stats.courseCount;
    prev.statementCount = stats.statementCount;
    prev.packIds = stats.packIds;
    prev.version = (prev.version || 1) + 1;
    prev.updatedAt = iso;
    prev.status = "pending";
    prev.reviewNote = "";
    prev.reviewedAt = "";
    persistCourses();
    return prev;
  }

  const course: CommunityCourse = {
    id: "cc-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title,
    description: (input.description || "").trim(),
    author: (input.author || "匿名作者").trim() || "匿名作者",
    level: (input.level ?? stats.level ?? "").trim(),
    status: "pending",
    version: 1,
    createdAt: iso,
    updatedAt: iso,
    reviewNote: "",
    reviewedAt: "",
    downloads: 0,
    courseCount: stats.courseCount,
    statementCount: stats.statementCount,
    packIds: stats.packIds,
    payload: stats.payload,
  };
  communityCourses.value.push(course);
  persistCourses();
  return course;
}

export function deleteCommunityCourse(id: string): void {
  ensureCommunityLoaded();
  communityCourses.value = communityCourses.value.filter((c) => c.id !== id);
  persistCourses();
}

// ============ 管理账号 / 审核 ============

export function loginCommunityAdmin(account: string, password: string): boolean {
  const ok =
    account.trim() === COMMUNITY_ADMIN_ACCOUNT && password === COMMUNITY_ADMIN_PASSWORD;
  if (!ok) return false;
  communityAdmin.value = true;
  try {
    localStorage.setItem(ADMIN_KEY, "1");
  } catch {}
  return true;
}

export function logoutCommunityAdmin(): void {
  communityAdmin.value = false;
  try {
    localStorage.removeItem(ADMIN_KEY);
  } catch {}
}

export function reviewCommunityCourse(
  id: string,
  action: "approve" | "reject",
  note = "",
): CommunityCourse | null {
  ensureCommunityLoaded();
  if (!communityAdmin.value) throw new Error("需要管理员登录");
  const c = communityCourses.value.find((x) => x.id === id);
  if (!c) return null;
  c.status = action === "approve" ? "approved" : "rejected";
  c.reviewNote = action === "reject" ? note.trim() : "";
  c.reviewedAt = nowIso();
  persistCourses();
  return c;
}

/** 下架已通过的课程（回到待审核） */
export function unpublishCommunityCourse(id: string): void {
  ensureCommunityLoaded();
  if (!communityAdmin.value) throw new Error("需要管理员登录");
  const c = communityCourses.value.find((x) => x.id === id);
  if (!c) return;
  c.status = "pending";
  c.reviewedAt = "";
  persistCourses();
}

// ============ 导入 / 下载 / 自动更新 ============

export function getCommunitySubscriptions(): CommunitySubscription[] {
  ensureCommunityLoaded();
  return communitySubs.value;
}

export function isCommunitySubscribed(courseId: string): boolean {
  ensureCommunityLoaded();
  return communitySubs.value.some((s) => s.courseId === courseId);
}

/** 导入课程到本机（写入「导入课程包」→ 首页课程页 / 练习页可直接用）并记下订阅（用于后续自动更新） */
export async function importCommunityCourse(courseId: string): Promise<CommunityCourse> {
  ensureCommunityLoaded();
  const c = communityCourses.value.find((x) => x.id === courseId);
  if (!c) throw new Error("找不到该课程");
  if (c.status !== "approved") throw new Error("该课程尚未通过审核，暂时不能导入");
  await importPackFromData(JSON.parse(JSON.stringify(c.payload)));
  const sub = communitySubs.value.find((s) => s.courseId === courseId);
  if (sub) {
    sub.version = c.version;
    sub.title = c.title;
    sub.importedAt = nowIso();
  } else {
    communitySubs.value.push({
      courseId: c.id,
      version: c.version,
      title: c.title,
      importedAt: nowIso(),
    });
  }
  persistSubs();
  c.downloads = (c.downloads || 0) + 1;
  persistCourses();
  return c;
}

export async function downloadCommunityCourse(courseId: string): Promise<void> {
  ensureCommunityLoaded();
  const c = communityCourses.value.find((x) => x.id === courseId);
  if (!c) throw new Error("找不到该课程");
  if (c.status !== "approved") throw new Error("该课程尚未通过审核");
  const safe = (c.title || "community-course").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
  await saveOrShareJson(c.payload, `jp-lingo-${safe}-v${c.version}.json`);
  c.downloads = (c.downloads || 0) + 1;
  persistCourses();
}

/**
 * 自动更新：已导入的课程如果作者发了新版本并被管理员审核通过 → 自动把新版写回本机导入存储。
 * 由首页 / 课程下载页加载时调用。
 */
export async function checkCommunityUpdates(): Promise<{ updated: string[]; checked: number }> {
  ensureCommunityLoaded();
  const updated: string[] = [];
  if (!communitySubs.value.length) return { updated, checked: 0 };
  for (const sub of communitySubs.value) {
    const c = communityCourses.value.find((x) => x.id === sub.courseId);
    if (!c || c.status !== "approved") continue;
    if (c.version <= (sub.version || 0)) continue;
    try {
      await importPackFromData(JSON.parse(JSON.stringify(c.payload)));
      sub.version = c.version;
      sub.title = c.title;
      updated.push(c.title);
    } catch (err) {
      console.warn("自动更新社区课程失败：", c.title, err);
    }
  }
  if (updated.length) {
    persistSubs();
    communityNotice.value = `已自动更新课程：${updated.join("、")}`;
  }
  return { updated, checked: communitySubs.value.length };
}
