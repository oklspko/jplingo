// 社区课程：上传 → 管理员审核 → 上架 → 下载 / 导入 → 后续版本自动更新
//
// 双模式（自动）：
//   · 服务器模式：线上 Supabase（api.jplingo.cn）里有 community_courses 表 → 走服务端（真·跨用户）
//   · 本机模式：表还没建（没跑 self-host/db/0002_community_courses.sql）→ 回退 localStorage
// initCommunity() 会探测表是否存在并切换；页面 onMounted 时调用。
import { ref } from "vue";
import type { JpCourse, JpCoursePack } from "~/types/jp";
import { importPackFromData } from "~/composables/jp/useJpImportedPacks";
import { buildSingleCoursePack, saveOrShareJson } from "~/composables/jp/useJpExport";
import { useJpSupabaseClient } from "~/composables/jp/useJpAuth";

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
  ownerId?: string;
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

/** 本机模式回退用的管理账号（服务器模式：Supabase 账号 + community_admins 表 —— 审核账号绑定为 lsp / 1661769641@qq.com） */
export const COMMUNITY_ADMIN_ACCOUNT = "admin";
export const COMMUNITY_ADMIN_PASSWORD = "jplingo-admin";

export const communityCourses = ref<CommunityCourse[]>([]);
export const communitySubs = ref<CommunitySubscription[]>([]);
export const communityAdmin = ref(false);
export const communityNotice = ref("");
/** "server" = Supabase 服务端（跨用户）；"local" = 本机 localStorage 回退 */
export const communityMode = ref<"local" | "server">("local");
let loaded = false;
let serverChecked = false;

function sb() {
  return useJpSupabaseClient();
}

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

/** 只重新读本机存储（本机模式用） */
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

// ============ 服务端 ============

function rowToCourse(row: any): CommunityCourse {
  return {
    id: String(row.id),
    title: row.title || "",
    description: row.description || "",
    author: row.author || "匿名作者",
    level: row.level || "",
    status: (row.status || "pending") as CommunityStatus,
    version: Number(row.version) || 1,
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || row.created_at || "",
    reviewNote: row.review_note || "",
    reviewedAt: row.reviewed_at || "",
    downloads: Number(row.downloads) || 0,
    courseCount: Number(row.course_count) || 0,
    statementCount: Number(row.statement_count) || 0,
    packIds: Array.isArray(row.pack_ids) ? row.pack_ids : [],
    payload: row.payload as CommunityPayload,
    ownerId: row.owner_id || undefined,
  };
}

async function loadServerCourses(): Promise<void> {
  try {
    const { data, error } = await sb()
      .from("community_courses")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) {
      console.warn("[community] 读取课程失败：", error.message);
      return;
    }
    communityCourses.value = (data || []).map(rowToCourse);
    loaded = true;
  } catch (err) {
    console.warn("[community] 读取课程异常：", err);
  }
}

async function restoreAdminSession(): Promise<void> {
  try {
    const { data } = await sb().auth.getSession();
    const user = data.session?.user;
    if (!user) {
      communityAdmin.value = false;
      return;
    }
    const { data: row } = await sb()
      .from("community_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    communityAdmin.value = !!row;
  } catch {
    communityAdmin.value = false;
  }
}

/**
 * 探测并初始化社区数据：能用服务端就用服务端（communityMode = "server"），否则本机模式。
 * 页面 onMounted 时调用（传 force=true 可强制刷新）。
 */
export async function initCommunity(force = false): Promise<void> {
  ensureCommunityLoaded();
  if (typeof window === "undefined") return;
  if (serverChecked && !force) return;
  serverChecked = true;
  try {
    const { error } = await sb().from("community_courses").select("id").limit(1);
    if (error) {
      communityMode.value = "local";
      return;
    }
    communityMode.value = "server";
    await loadServerCourses();
    await restoreAdminSession();
  } catch (err) {
    console.warn("[community] 探测服务端失败，使用本机模式：", err);
    communityMode.value = "local";
  }
}

// ============ 列表 ============

export function listApprovedCommunityCourses(): CommunityCourse[] {
  ensureCommunityLoaded();
  return communityCourses.value
    .filter((c) => c.status === "approved")
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

/** 我的上传：本机模式=全部（都是本机传的）；服务端模式=只算自己的 */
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
  existingId?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function submitCommunityCourse(input: SubmitCommunityInput): Promise<CommunityCourse> {
  ensureCommunityLoaded();
  const title = (input.title || "").trim();
  if (!title) throw new Error("请填写课程标题");
  const stats = normalizeCommunityPayload(input.payload);
  const iso = nowIso();

  if (communityMode.value === "server") {
    const { data: sess } = await sb().auth.getSession();
    const user = sess.session?.user;
    if (!user) throw new Error("请先登录后再上传（右上角 登录 / 注册）");
    if (input.existingId) {
      const prev = communityCourses.value.find((c) => c.id === input.existingId);
      const { data, error } = await sb()
        .from("community_courses")
        .update({
          title,
          description: (input.description ?? prev?.description ?? "").trim(),
          author: (input.author ?? prev?.author ?? "").trim(),
          level: (input.level ?? prev?.level ?? stats.level ?? "").trim(),
          payload: stats.payload,
          version: (prev?.version || 1) + 1,
          status: "pending",
          review_note: "",
          reviewed_by: null,
          reviewed_at: null,
          course_count: stats.courseCount,
          statement_count: stats.statementCount,
          pack_ids: stats.packIds,
          updated_at: iso,
        })
        .eq("id", input.existingId)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("没有权限更新这门课程");
      await loadServerCourses();
      return rowToCourse(data);
    }
    const { data, error } = await sb()
      .from("community_courses")
      .insert({
        owner_id: user.id,
        owner_email: user.email || "",
        title,
        description: (input.description || "").trim(),
        author: (input.author || "匿名作者").trim() || "匿名作者",
        level: (input.level ?? stats.level ?? "").trim(),
        payload: stats.payload,
        version: 1,
        status: "pending",
        course_count: stats.courseCount,
        statement_count: stats.statementCount,
        pack_ids: stats.packIds,
      })
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("上传失败");
    await loadServerCourses();
    return rowToCourse(data);
  }

  // ---- 本机模式 ----
  const prev = input.existingId
    ? communityCourses.value.find((c) => c.id === input.existingId)
    : undefined;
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

export async function deleteCommunityCourse(id: string): Promise<void> {
  ensureCommunityLoaded();
  if (communityMode.value === "server") {
    const { error } = await sb().from("community_courses").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await loadServerCourses();
    return;
  }
  communityCourses.value = communityCourses.value.filter((c) => c.id !== id);
  persistCourses();
}

/** 上传者管理自己的课程元数据：命名 / 分级 / 简介（2026-12-31） */
export interface OwnCourseMetaPatch {
  title?: string;
  level?: string;
  description?: string;
}

/**
 * 上传者修改自己上传课程的 名称 / 分级 / 简介。
 * 服务端：直接 update 该行（RLS: owner_id = auth.uid() 可改）；guard 触发器会把 status 重置为 pending（审核通过后重新上架）。
 */
export async function updateOwnCommunityCourse(
  id: string,
  patch: OwnCourseMetaPatch,
): Promise<CommunityCourse> {
  ensureCommunityLoaded();
  const prev = communityCourses.value.find((c) => c.id === id);
  if (!prev) throw new Error("课程不存在或无权修改");
  const title = (patch.title ?? prev.title).trim();
  if (!title) throw new Error("请填写课程名称");
  const level = (patch.level ?? prev.level).trim();
  const description = (patch.description ?? prev.description).trim();

  if (communityMode.value === "server") {
    const { data: sess } = await sb().auth.getSession();
    if (!sess.session?.user) throw new Error("请先登录后再管理课程");
    const { data, error } = await sb()
      .from("community_courses")
      .update({ title, level, description, updated_at: nowIso() })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("没有权限修改这门课程（只有上传者本人可以）");
    await loadServerCourses();
    return rowToCourse(data);
  }

  prev.title = title;
  prev.level = level;
  prev.description = description;
  prev.updatedAt = nowIso();
  persistCourses();
  return prev;
}

// ============ 管理账号 / 审核 ============

export async function loginCommunityAdmin(account: string, password: string): Promise<boolean> {
  ensureCommunityLoaded();
  if (communityMode.value === "server") {
    try {
      const { data, error } = await sb().auth.signInWithPassword({
        email: account.trim(),
        password,
      });
      if (error || !data.user) return false;
      const { data: row } = await sb()
        .from("community_admins")
        .select("user_id")
        .eq("user_id", data.user.id)
        .maybeSingle();
      if (!row) {
        await sb().auth.signOut();
        return false;
      }
      communityAdmin.value = true;
      await loadServerCourses();
      return true;
    } catch (err) {
      console.warn("[community] 管理员登录失败：", err);
      return false;
    }
  }
  const ok = account.trim() === COMMUNITY_ADMIN_ACCOUNT && password === COMMUNITY_ADMIN_PASSWORD;
  if (!ok) return false;
  communityAdmin.value = true;
  try {
    localStorage.setItem(ADMIN_KEY, "1");
  } catch {}
  return true;
}

export async function logoutCommunityAdmin(): Promise<void> {
  communityAdmin.value = false;
  if (communityMode.value === "server") {
    try {
      await sb().auth.signOut();
    } catch {}
    await loadServerCourses();
    return;
  }
  try {
    localStorage.removeItem(ADMIN_KEY);
  } catch {}
}

export async function reviewCommunityCourse(
  id: string,
  action: "approve" | "reject",
  note = "",
): Promise<CommunityCourse | null> {
  ensureCommunityLoaded();
  if (communityMode.value === "server") {
    if (!communityAdmin.value) throw new Error("需要管理员登录");
    const { data: sess } = await sb().auth.getSession();
    const { error } = await sb()
      .from("community_courses")
      .update({
        status: action === "approve" ? "approved" : "rejected",
        review_note: action === "reject" ? note.trim() : "",
        reviewed_by: sess.session?.user?.id ?? null,
        reviewed_at: nowIso(),
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await loadServerCourses();
    return communityCourses.value.find((c) => c.id === id) ?? null;
  }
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
export async function unpublishCommunityCourse(id: string): Promise<void> {
  ensureCommunityLoaded();
  if (communityMode.value === "server") {
    if (!communityAdmin.value) throw new Error("需要管理员登录");
    const { error } = await sb()
      .from("community_courses")
      .update({ status: "pending", reviewed_at: null })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await loadServerCourses();
    return;
  }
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

async function serverPayloadOf(id: string): Promise<{ payload: CommunityPayload; c: CommunityCourse }> {
  const { data, error } = await sb()
    .from("community_courses")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("找不到该课程");
  const c = rowToCourse(data);
  return { payload: c.payload, c };
}

async function bumpDownloads(id: string, c?: CommunityCourse): Promise<void> {
  if (communityMode.value === "server") {
    try {
      await sb().rpc("increment_community_download", { cid: id });
      const local = communityCourses.value.find((x) => x.id === id);
      if (local) local.downloads = (local.downloads || 0) + 1;
    } catch {}
    return;
  }
  const local = c || communityCourses.value.find((x) => x.id === id);
  if (local) {
    local.downloads = (local.downloads || 0) + 1;
    persistCourses();
  }
}

/** 导入课程到本机（写入「导入课程包」→ 首页课程页 / 练习页可直接用）并记下订阅（用于后续自动更新） */
export async function importCommunityCourse(courseId: string): Promise<CommunityCourse> {
  ensureCommunityLoaded();
  let c: CommunityCourse | undefined;
  let payload: CommunityPayload | undefined;
  if (communityMode.value === "server") {
    const got = await serverPayloadOf(courseId);
    c = got.c;
    payload = got.payload;
  } else {
    c = communityCourses.value.find((x) => x.id === courseId);
    payload = c?.payload;
  }
  if (!c || !payload) throw new Error("找不到该课程");
  if (c.status !== "approved") throw new Error("该课程尚未通过审核，暂时不能导入");
  await importPackFromData(JSON.parse(JSON.stringify(payload)));
  // 2026-12-31：导入后立即做词库检索更新（导入课程单词 chinese 用词库释义刷新 + dictId）
  try {
    const m = await import("~/composables/jp/useJpImportedPacks");
    await m.refreshImportedCoursesFromDict();
  } catch {}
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
  await bumpDownloads(courseId, c);
  return c;
}

export async function downloadCommunityCourse(courseId: string): Promise<void> {
  ensureCommunityLoaded();
  let c: CommunityCourse | undefined;
  let payload: CommunityPayload | undefined;
  if (communityMode.value === "server") {
    const got = await serverPayloadOf(courseId);
    c = got.c;
    payload = got.payload;
  } else {
    c = communityCourses.value.find((x) => x.id === courseId);
    payload = c?.payload;
  }
  if (!c || !payload) throw new Error("找不到该课程");
  if (c.status !== "approved") throw new Error("该课程尚未通过审核");
  const safe = (c.title || "community-course").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
  await saveOrShareJson(payload, `jp-lingo-${safe}-v${c.version}.json`);
  await bumpDownloads(courseId, c);
}

/**
 * 自动更新：已导入的课程如果作者发了新版本并被管理员审核通过 → 自动把新版写回本机导入存储。
 * 由首页 / 课程下载页加载时调用（先 initCommunity()）。
 */
export async function checkCommunityUpdates(): Promise<{ updated: string[]; checked: number }> {
  ensureCommunityLoaded();
  const updated: string[] = [];
  const subs = [...communitySubs.value];
  if (!subs.length) return { updated, checked: 0 };

  let pool: CommunityCourse[] = communityCourses.value;
  if (communityMode.value === "server") {
    try {
      const ids = subs.map((s) => s.courseId);
      const { data, error } = await sb()
        .from("community_courses")
        .select("*")
        .in("id", ids)
        .eq("status", "approved");
      if (error) {
        console.warn("[community] 检查更新失败：", error.message);
        return { updated, checked: subs.length };
      }
      pool = (data || []).map(rowToCourse);
    } catch (err) {
      console.warn("[community] 检查更新异常：", err);
      return { updated, checked: subs.length };
    }
  }

  for (const sub of subs) {
    const c = pool.find((x) => x.id === sub.courseId);
    if (!c || c.status !== "approved") continue;
    if (c.version <= (sub.version || 0)) continue;
    try {
      const payload: CommunityPayload = JSON.parse(JSON.stringify(c.payload));
      await importPackFromData(payload);
      sub.version = c.version;
      sub.title = c.title;
      const local = communityCourses.value.find((x) => x.id === c.id);
      if (local) {
        local.version = c.version;
        local.title = c.title;
        local.payload = payload;
      }
      updated.push(c.title);
    } catch (err) {
      console.warn("自动更新社区课程失败：", c.title, err);
    }
  }
  if (updated.length) {
    persistSubs();
    communityNotice.value = `已自动更新课程：${updated.join("、")}`;
  }
  return { updated, checked: subs.length };
}
