<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="community-container">
        <header class="dl-hero">
          <div class="dl-hero-text">
            <p class="dl-eyebrow">COMMUNITY · 教材 &amp; 单词课程</p>
            <h1>📥 课程下载</h1>
            <p class="community-sub">
              下载社区分享的日语课程包 · 导入后出现在「课程」页，作者更新后自动同步
            </p>
            <a v-if="!isNative && communityAdmin" href="/jp-admin" class="dl-admin-link">🛡️ 审核管理</a>
          </div>
          <div class="dl-stats">
            <div class="dl-stat"><b>{{ approved.length }}</b><span>册课程包</span></div>
            <div class="dl-stat"><b>{{ totalCourses }}</b><span>课</span></div>
            <div class="dl-stat"><b>{{ totalStatements }}</b><span>词</span></div>
          </div>
        </header>

        <div v-if="communityMode === 'local'" class="community-mode-tip">
          当前为<strong>本机模式</strong>（数据只保存在这个浏览器里）
        </div>

        <div v-if="notice" class="community-notice">{{ notice }}</div>

        <div class="community-toolbar">
          <div class="dl-search">
            <span class="dl-search-ico" aria-hidden="true">🔍</span>
            <input
              v-model="query"
              class="c-input"
              type="search"
              placeholder="搜索课程名 / 作者 / 简介"
              aria-label="搜索课程"
            />
          </div>
          <select v-model="levelFilter" class="c-select" aria-label="按等级筛选">
            <option value="">全部等级</option>
            <option v-for="lv in levelOptions" :key="lv" :value="lv">{{ lv }}</option>
          </select>
          <button type="button" class="c-btn" @click="refresh">🔄 刷新 / 检查更新</button>
          <button v-if="!isNative" type="button" class="c-btn c-btn--upload" @click="openUpload()">⬆️ 上传我的课程</button>
        </div>

        <!-- ===== 系列收纳（同一教材的分册归为一组，依次展开） ===== -->
        <section v-if="groups.length" class="series-list">
          <article
            v-for="g in groups"
            :key="g.key"
            class="series-card"
            :class="{ 'is-open': openSeries === g.key }"
          >
            <button
              type="button"
              class="series-head"
              :aria-expanded="openSeries === g.key"
              @click="toggleSeries(g.key)"
            >
              <span class="series-icon" aria-hidden="true">{{ g.icon }}</span>
              <span class="series-name">{{ g.label }}</span>
              <span class="series-meta">{{ g.courses.length }} 册 · {{ g.courseCount }} 课 · {{ g.statementCount }} 词</span>
              <span class="series-arrow" aria-hidden="true">{{ openSeries === g.key ? "▾" : "▸" }}</span>
            </button>

            <div v-if="openSeries === g.key" class="series-body">
              <div
                v-for="c in g.courses"
                :key="c.id"
                class="course-item"
                :class="{ 'is-open': openCourseId === c.id }"
              >
                <button
                  type="button"
                  class="course-row"
                  :aria-expanded="openCourseId === c.id"
                  @click="toggleCourse(c)"
                >
                  <span class="row-title">{{ c.title }}</span>
                  <span class="row-tag">{{ c.level || "通用" }}</span>
                  <span class="row-sub">{{ c.courseCount }} 课 · {{ c.statementCount }} 词</span>
                  <span class="row-arrow" aria-hidden="true">{{ openCourseId === c.id ? "▾" : "▸" }}</span>
                </button>

                <div v-if="openCourseId === c.id" class="course-detail">
                  <p class="course-desc">{{ c.description || "（作者没有填写简介）" }}</p>
                  <div class="course-meta">
                    <span>👤 {{ c.author }}</span>
                    <span>🕒 {{ fmtDate(c.updatedAt) }}</span>
                    <span>v{{ c.version }} · 导入 {{ c.downloads }} 人次</span>
                  </div>
                  <div class="course-actions">
                    <button type="button" class="c-btn c-btn--primary" @click="doImport(c)">📥 导入到课程</button>
                    <button type="button" class="c-btn c-btn--ghost" @click="doDownload(c)">下载 JSON</button>
                    <button v-if="!isNative && isOwner(c)" type="button" class="c-btn" @click="openManage(c)">
                      ✏️ 命名 / 分级
                    </button>
                    <span v-if="isSubscribed(c.id)" class="sub-tag">已导入 · 自动更新 ✓</span>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </section>
        <div v-else class="community-empty">
          <div class="empty-emoji">📭</div>
          <p>还没有符合条件的已上架课程。</p>
          <button v-if="!isNative" type="button" class="c-btn c-btn--primary empty-upload-btn" @click="openUpload()">⬆️ 上传第一门课程</button>
        </div>

        <!-- ===== 我的上传（含待审核 / 未通过）：上传者命名 / 分级管理 ===== -->
        <section v-if="!isNative && myCourses.length" id="my-uploads" class="my-uploads">
          <h2 class="my-title">📤 我的上传 <span class="my-count">{{ myCourses.length }}</span></h2>
          <ul class="my-list">
            <li v-for="c in myCourses" :key="c.id" class="my-item">
              <div class="my-main">
                <strong class="my-name">{{ c.title }}</strong>
                <span class="status-chip" :class="'st-' + c.status">{{ statusLabel(c.status) }}</span>
                <span class="my-meta">{{ c.level || "未分级" }} · v{{ c.version }} · {{ c.courseCount }} 课</span>
                <button
                  v-if="manageId !== c.id"
                  type="button"
                  class="c-btn my-manage-btn"
                  @click="openManage(c)"
                >✏️ 命名 / 分级</button>
                <button type="button" class="c-btn my-ver-btn" @click="openVersion(c)">⬆️ 上传新版本</button>
              </div>
              <p v-if="c.status === 'rejected' && c.reviewNote" class="my-note">管理员备注：{{ c.reviewNote }}</p>
              <p v-else-if="c.status === 'pending'" class="my-note">等待管理员审核通过后重新上架…</p>

              <div v-if="manageId === c.id" class="owner-panel">
                <div class="owner-grid">
                  <label class="owner-field">课程名称
                    <input v-model="editTitle" class="o-input" maxlength="80" placeholder="课程名称" />
                  </label>
                  <label class="owner-field">分级
                    <select v-model="editLevel" class="o-input">
                      <option value="">未分级</option>
                      <option v-for="lv in editLevelOptions" :key="lv" :value="lv">{{ lv }}</option>
                    </select>
                  </label>
                </div>
                <label class="owner-field">简介
                  <input v-model="editDesc" class="o-input" maxlength="200" placeholder="一句话简介" />
                </label>
                <div class="owner-actions">
                  <button type="button" class="c-btn c-btn--primary" :disabled="saving" @click="saveManage(c)">
                    {{ saving ? "保存中…" : "保存修改" }}
                  </button>
                  <button type="button" class="c-btn c-btn--ghost" @click="resetEdit(c)">还原</button>
                  <button type="button" class="c-btn c-btn--ghost" @click="closeManage">取消</button>
                  <span class="owner-tip">{{ ownerTip }}</span>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <p v-if="!isNative" class="admin-entry">
          <a href="/jp-admin">🛡️ 管理员审核入口 →</a>
        </p>
      </div>
    </main>

    <!-- ===== 上传我的课程 / 上传新版本（2026-12-31 补回） ===== -->
    <div v-if="uploadOpen" class="upload-overlay" @click.self="uploadOpen = false">
      <section class="upload-card" role="dialog" aria-modal="true" aria-labelledby="upload-title">
        <div class="upload-head">
          <h2 id="upload-title" class="upload-title">{{ editingId ? "⬆️ 上传新版本" : "⬆️ 上传我的课程" }}</h2>
          <button type="button" class="upload-close" aria-label="关闭" @click="uploadOpen = false">×</button>
        </div>
        <p class="upload-tip">
          {{ editingId ? "新版本会重新进入待审核；通过后，已导入该课程的用户会自动更新。" : "支持课程包 JSON（coursePacks + courses）或单课 JSON（id + statements）—— 在 /jp-editor/ 编辑后「导出」的文件即可。" }}
        </p>
        <p v-if="editingId" class="upload-cur">当前课程：{{ editingTitle }}（v{{ editingVersion }} → v{{ editingVersion + 1 }}）</p>

        <label class="upload-file">
          <input type="file" accept=".json,application/json" @change="handleFile" />
          <span class="upload-file-ico" aria-hidden="true">📄</span>
          <span>{{ uploadPayload ? "已选择 — 可重新选择 JSON 文件" : "选择课程包 JSON 文件" }}</span>
        </label>
        <p v-if="uploadError" class="upload-error">{{ uploadError }}</p>
        <p v-if="uploadSummary" class="upload-summary">{{ uploadSummary }}</p>

        <label class="upload-field">课程名称
          <input v-model="uploadTitle" class="o-input" placeholder="例如：N5 生活口语 30 句" />
        </label>
        <div class="upload-row">
          <label class="upload-field">作者
            <input v-model="uploadAuthor" class="o-input" placeholder="你的昵称" />
          </label>
          <label class="upload-field">分级
            <select v-model="uploadLevel" class="o-input">
              <option value="">未分级</option>
              <option v-for="lv in uploadLevelOptions" :key="lv" :value="lv">{{ lv }}</option>
            </select>
          </label>
        </div>
        <label class="upload-field">简介
          <textarea v-model="uploadDesc" class="o-input upload-textarea" rows="2" placeholder="一句话介绍这门课"></textarea>
        </label>

        <div class="upload-actions">
          <button type="button" class="c-btn c-btn--ghost" :disabled="submitting" @click="uploadOpen = false">取消</button>
          <button type="button" class="c-btn c-btn--primary" :disabled="submitting || !uploadPayload" @click="submitUpload">
            {{ submitting ? "提交中…" : editingId ? "提交新版本（待审核）" : "提交审核" }}
          </button>
        </div>
        <p class="upload-foot-tip">上传需要登录（右上角 登录 / 注册）· 提交后等待管理员审核通过才会上架</p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { Capacitor } from "@capacitor/core";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import { useJpAuth } from "~/composables/jp/useJpAuth";
import {
  checkCommunityUpdates,
  communityAdmin,
  communityMode,
  initCommunity,
  downloadCommunityCourse,
  importCommunityCourse,
  isCommunitySubscribed,
  listApprovedCommunityCourses,
  listMyCommunityCourses,
  normalizeCommunityPayload,
  submitCommunityCourse,
  updateOwnCommunityCourse,
  type CommunityCourse,
  type CommunityPayload,
} from "~/composables/jp/useJpCommunity";

const { user: authUser } = useJpAuth();
// 2026-12-31：APK（原生端）不提供上传 / 审核 / 我的上传管理（只读下载）；网页端不变
const isNative = Capacitor.isNativePlatform();
const query = ref("");
const levelFilter = ref("");
const notice = ref("");

let noticeTimer: ReturnType<typeof setTimeout> | null = null;
function showNotice(text: string): void {
  notice.value = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ""), 6000);
}

const approved = computed(() => listApprovedCommunityCourses());
const levelOptions = computed(() => {
  const set = new Set<string>();
  for (const c of approved.value) if (c.level) set.add(c.level);
  for (const lv of ["入门", "初级", "中级", "高级"]) set.add(lv);
  return [...set];
});
const totalCourses = computed(() => approved.value.reduce((n, c) => n + (c.courseCount || 0), 0));
const totalStatements = computed(() =>
  approved.value.reduce((n, c) => n + (c.statementCount || 0), 0),
);
const visibleCourses = computed(() => {
  const q = query.value.trim().toLowerCase();
  return approved.value.filter((c) => {
    if (levelFilter.value && c.level !== levelFilter.value) return false;
    if (!q) return true;
    return [c.title, c.author, c.description].join(" ").toLowerCase().includes(q);
  });
});

function coverIcon(title: string): string {
  if (title.includes("标日")) return "📕";
  if (title.includes("大家")) return "📘";
  if (title.includes("新起点")) return "📗";
  return "📙";
}

// ===== 系列收纳：同一教材（新标日 / 大家的日语 / 新起点日语）的分册归为一组 =====
interface CourseGroup {
  key: string;
  label: string;
  icon: string;
  courses: CommunityCourse[];
  courseCount: number;
  statementCount: number;
}

function seriesKeyOf(c: CommunityCourse): string {
  const base = (c.title || "").split("·")[0].trim();
  const m = base.match(/^(新标日|大家的日语|新起点日语)/);
  return m ? m[1] : base || c.title;
}

const groups = computed<CourseGroup[]>(() => {
  const map = new Map<string, CourseGroup>();
  for (const c of visibleCourses.value) {
    const key = seriesKeyOf(c);
    let g = map.get(key);
    if (!g) {
      g = { key, label: key, icon: coverIcon(c.title), courses: [], courseCount: 0, statementCount: 0 };
      map.set(key, g);
    }
    g.courses.push(c);
    g.courseCount += c.courseCount || 0;
    g.statementCount += c.statementCount || 0;
  }
  return [...map.values()];
});

const openSeries = ref<string | null>(null);
const openCourseId = ref<string | null>(null);

function toggleSeries(key: string): void {
  if (openSeries.value === key) {
    openSeries.value = null;
    openCourseId.value = null;
  } else {
    openSeries.value = key;
    openCourseId.value = null;
  }
}
function toggleCourse(c: CommunityCourse): void {
  openCourseId.value = openCourseId.value === c.id ? null : c.id;
}

// ===== 上传者管理：命名 / 分级 / 简介 =====
function isOwner(c: CommunityCourse): boolean {
  return !!authUser.value && !!c.ownerId && c.ownerId === authUser.value.id;
}

const myCourses = computed(() => {
  const uid = authUser.value?.id;
  if (!uid) return [];
  return listMyCommunityCourses().filter((c) => c.ownerId === uid);
});

const BASE_LEVELS = ["入门", "初级", "中级", "高级"];
const manageId = ref<string | null>(null);
const editTitle = ref("");
const editLevel = ref("");
const editDesc = ref("");
const saving = ref(false);
// 管理员（含既是上传者又是管理员的 lsp）改元数据即时生效（guard 触发器对 admin 跳过）；
// 普通上传者保存后会被 guard 置为 pending，需管理员审核通过后重新上架。
const ownerTip = computed(() =>
  communityAdmin.value
    ? "你是管理员：保存后立即生效（无需审核）"
    : "保存后进入待审核，管理员通过后重新上架",
);
const editLevelOptions = computed(() => {
  const set = new Set<string>(BASE_LEVELS);
  if (editLevel.value) set.add(editLevel.value);
  return [...set];
});

function fillEdit(c: CommunityCourse): void {
  editTitle.value = c.title || "";
  editLevel.value = c.level || "";
  editDesc.value = c.description || "";
}

function openManage(c: CommunityCourse): void {
  manageId.value = c.id;
  fillEdit(c);
  if (typeof document !== "undefined") {
    nextTick(() => {
      document.getElementById("my-uploads")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
}
function closeManage(): void {
  manageId.value = null;
}
function resetEdit(c: CommunityCourse): void {
  fillEdit(c);
}

async function saveManage(c: CommunityCourse): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  try {
    const updated = await updateOwnCommunityCourse(c.id, {
      title: editTitle.value,
      level: editLevel.value,
      description: editDesc.value,
    });
    manageId.value = null;
    if (updated.status === "approved") {
      showNotice(`已保存「${updated.title || c.title}」✓`);
    } else {
      showNotice(`已保存「${updated.title || c.title}」→ 已进入待审核，管理员通过后重新上架 ✓`);
    }
  } catch (err: any) {
    showNotice("保存失败：" + (err?.message || "未知错误"));
  } finally {
    saving.value = false;
  }
}

// ===== 上传我的课程 / 上传新版本 =====
const uploadOpen = ref(false);
const submitting = ref(false);
const uploadError = ref("");
const uploadSummary = ref("");
const uploadPayload = ref<CommunityPayload | null>(null);
const uploadTitle = ref("");
const uploadAuthor = ref("");
const uploadLevel = ref("");
const uploadDesc = ref("");
const editingId = ref("");
const editingTitle = ref("");
const editingVersion = ref(1);

const uploadLevelOptions = computed(() => {
  const set = new Set<string>(["入门", "初级", "中级", "高级"]);
  if (uploadLevel.value) set.add(uploadLevel.value);
  return [...set];
});

function resetUploadForm(): void {
  uploadError.value = "";
  uploadSummary.value = "";
  uploadPayload.value = null;
  uploadTitle.value = "";
  uploadAuthor.value = authUser.value?.user_metadata?.display_name || authUser.value?.user_metadata?.name || "";
  uploadLevel.value = "";
  uploadDesc.value = "";
  editingId.value = "";
  editingTitle.value = "";
  editingVersion.value = 1;
}

function openUpload(): void {
  if (!authUser.value) {
    showNotice("请先登录后再上传（右上角 登录 / 注册）");
    return;
  }
  resetUploadForm();
  uploadOpen.value = true;
}

function openVersion(c: CommunityCourse): void {
  if (!authUser.value) {
    showNotice("请先登录后再上传（右上角 登录 / 注册）");
    return;
  }
  resetUploadForm();
  editingId.value = c.id;
  editingTitle.value = c.title;
  editingVersion.value = c.version;
  uploadTitle.value = c.title;
  uploadAuthor.value = c.author;
  uploadLevel.value = c.level;
  uploadDesc.value = c.description;
  uploadOpen.value = true;
}

async function handleFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  uploadError.value = "";
  uploadSummary.value = "";
  uploadPayload.value = null;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("文件太大（上限 5MB）");
    const text = await file.text();
    const data = JSON.parse(text);
    const parsed = normalizeCommunityPayload(data);
    uploadPayload.value = parsed.payload;
    if (!editingId.value && !uploadTitle.value.trim()) uploadTitle.value = parsed.title;
    if (!uploadLevel.value) uploadLevel.value = parsed.level;
    uploadSummary.value = `✓ 已解析：${parsed.courseCount} 课 · ${parsed.statementCount} 句 · 课程包 ${parsed.packIds.join(" / ")}`;
  } catch (err: any) {
    uploadError.value = err?.message || "解析课程包失败";
  }
}

async function submitUpload(): Promise<void> {
  if (!uploadPayload.value) {
    uploadError.value = "请先选择课程包 JSON 文件";
    return;
  }
  submitting.value = true;
  uploadError.value = "";
  try {
    const c = await submitCommunityCourse({
      title: uploadTitle.value,
      description: uploadDesc.value,
      author: uploadAuthor.value || "匿名作者",
      level: uploadLevel.value,
      payload: uploadPayload.value,
      existingId: editingId.value || undefined,
    });
    uploadOpen.value = false;
    showNotice(
      editingId.value
        ? `已提交「${c.title}」v${c.version}，等待管理员审核`
        : `已上传「${c.title}」，等待管理员审核`,
    );
  } catch (err: any) {
    uploadError.value = err?.message || "提交失败";
  } finally {
    submitting.value = false;
  }
}

function statusLabel(s: string): string {
  return s === "approved" ? "已通过 ✓" : s === "rejected" ? "未通过 ✗" : "待审核";
}

function isSubscribed(id: string): boolean {
  return isCommunitySubscribed(id);
}

function fmtDate(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  } catch {
    return "";
  }
}

async function doImport(c: CommunityCourse): Promise<void> {
  try {
    await importCommunityCourse(c.id);
    showNotice(`已导入「${c.title}」→ 去「课程」页查看，后续版本会自动更新 ✓`);
  } catch (err: any) {
    showNotice("导入失败：" + (err?.message || "未知错误"));
  }
}
async function doDownload(c: CommunityCourse): Promise<void> {
  try {
    await downloadCommunityCourse(c.id);
    showNotice(`已下载「${c.title}」JSON`);
  } catch (err: any) {
    showNotice("下载失败：" + (err?.message || "未知错误"));
  }
}

async function refresh(): Promise<void> {
  await initCommunity(true);
  const r = await checkCommunityUpdates();
  if (r.updated.length) showNotice(`已自动更新课程：${r.updated.join("、")}`);
  else showNotice("已刷新课程列表（没有需要更新的课程）");
}

onMounted(async () => {
  await initCommunity();
  const r = await checkCommunityUpdates();
  if (r.updated.length) showNotice(`已自动更新课程：${r.updated.join("、")}`);
});
</script>

<style scoped>
.jp-page-wrap {
  min-height: 100vh;
  background: linear-gradient(135deg, #f8fcff 0%, #f5fbff 40%, #fbfeff 100%);
}
.jp-page-main {
  margin-left: 220px;
  min-height: 100vh;
}
@media (max-width: 768px) {
  .jp-page-main {
    margin-left: 0;
  }
}

.community-container {
  max-width: 1120px;
  margin: 0 auto;
  padding: 34px 28px 90px;
}

/* ===== 顶部渐变 hero ===== */
.dl-hero {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  padding: 28px 30px;
  border-radius: 22px;
  background: linear-gradient(120deg, #0ea5e9 0%, #38bdf8 48%, #7dd3fc 100%);
  color: #ffffff;
  box-shadow: 0 16px 40px rgba(14, 165, 233, 0.22);
  margin-bottom: 18px;
}
.dl-hero::after {
  content: "";
  position: absolute;
  right: -70px;
  top: -90px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0) 65%);
  pointer-events: none;
}
.dl-hero-text {
  position: relative;
  z-index: 1;
}
.dl-eyebrow {
  margin: 0 0 6px;
  font-size: 11px;
  letter-spacing: 0.18em;
  opacity: 0.85;
  font-weight: 600;
}
.dl-hero h1 {
  font-size: 31px;
  margin: 0;
  letter-spacing: 1px;
  line-height: 1.25;
}
.community-sub {
  margin: 8px 0 0;
  font-size: 13px;
  opacity: 0.93;
}
.dl-admin-link {
  display: inline-block;
  margin-top: 10px;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.45);
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  text-decoration: none;
  transition: background 0.18s;
}
.dl-admin-link:hover {
  background: rgba(255, 255, 255, 0.32);
}
.dl-stats {
  position: relative;
  z-index: 1;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.dl-stat {
  min-width: 76px;
  padding: 10px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.32);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  text-align: center;
}
.dl-stat b {
  display: block;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
}
.dl-stat span {
  font-size: 11px;
  opacity: 0.9;
}

.community-mode-tip {
  margin: 0 0 12px;
  padding: 8px 14px;
  border-radius: 12px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 12px;
  line-height: 1.7;
}
.community-notice {
  margin: 12px 0;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--jp-primary-soft, #e0f2fe);
  color: var(--jp-primary-deep, #075985);
  font-size: 13px;
  border: 1px solid var(--jp-border-strong, #bae6fd);
  animation: jp-rise 0.24s var(--jp-ease-out, ease) both;
}

/* ===== 工具栏 ===== */
.community-toolbar {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin: 16px 0 20px;
}
.dl-search {
  position: relative;
  flex: 1;
  min-width: 210px;
  display: flex;
  align-items: center;
}
.dl-search-ico {
  position: absolute;
  left: 12px;
  font-size: 14px;
  opacity: 0.55;
  pointer-events: none;
}
.dl-search .c-input {
  width: 100%;
  padding-left: 34px;
}
.c-input {
  flex: 1;
  min-width: 200px;
  padding: 10px 14px;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 12px;
  font-size: 14px;
  color: var(--jp-text, #083b57);
  background: #fff;
  box-sizing: border-box;
}
.c-input:focus {
  outline: none;
  border-color: var(--jp-primary, #0ea5e9);
  box-shadow: 0 0 0 3px rgba(14, 165, 233, 0.12);
}
.c-select {
  padding: 10px 12px;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 12px;
  font-size: 14px;
  background: #fff;
  color: var(--jp-text, #083b57);
}
.c-btn {
  padding: 9px 16px;
  border: 1px solid var(--jp-border-strong, #bae6fd);
  border-radius: 12px;
  background: #fff;
  color: var(--jp-primary-deep, #075985);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s var(--jp-ease-out, ease);
  white-space: nowrap;
}
.c-btn:hover {
  background: var(--jp-primary-softer, #f0f9ff);
  border-color: var(--jp-primary, #0ea5e9);
}
.c-btn:active {
  transform: scale(0.97);
}
.c-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.c-btn--primary {
  background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%);
  border-color: transparent;
  color: #fff;
}
.c-btn--primary:hover {
  background: linear-gradient(135deg, #38bdf8 0%, #0ea5e9 100%);
  color: #fff;
}
.c-btn--ghost {
  background: transparent;
}

/* ===== 系列折叠卡 ===== */
.series-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.series-card {
  background: #ffffff;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 16px;
  box-shadow: 0 2px 10px rgba(125, 211, 252, 0.14);
  transition: border-color 0.18s, box-shadow 0.18s;
  overflow: hidden;
}
.series-card.is-open {
  border-color: #7dd3fc;
  box-shadow: 0 8px 24px rgba(56, 189, 248, 0.18);
}
.series-head {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
  border: none;
  background: transparent;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: background 0.15s;
}
.series-head:hover {
  background: #f5fbff;
}
.series-icon {
  font-size: 24px;
  line-height: 1;
}
.series-name {
  font-size: 17px;
  font-weight: 700;
  color: #075985;
  letter-spacing: 0.5px;
}
.series-meta {
  margin-left: auto;
  font-size: 12px;
  color: #7ba7bd;
  white-space: nowrap;
}
.series-arrow {
  flex-shrink: 0;
  width: 20px;
  text-align: center;
  color: #38bdf8;
  font-size: 14px;
}
.series-body {
  padding: 0 12px 12px;
  border-top: 1px dashed #e0f2fe;
  animation: jp-rise 0.2s var(--jp-ease-out, ease) both;
}

/* ===== 组内课程行 ===== */
.course-item {
  border: 1px solid #eaf7ff;
  border-radius: 12px;
  margin-top: 8px;
  background: #fbfeff;
  overflow: hidden;
  transition: border-color 0.18s, background 0.18s;
}
.course-item.is-open {
  border-color: #bae6fd;
  background: #ffffff;
}
.course-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  border: none;
  background: transparent;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: background 0.15s;
}
.course-row:hover {
  background: #f0f9ff;
}
.row-title {
  font-size: 14.5px;
  font-weight: 600;
  color: #0c4a6e;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-tag {
  flex-shrink: 0;
  padding: 2px 9px;
  border-radius: 999px;
  background: #e0f2fe;
  color: #0369a1;
  font-size: 11px;
  font-weight: 700;
}
.row-sub {
  flex-shrink: 0;
  font-size: 11.5px;
  color: #7ba7bd;
}
.row-arrow {
  margin-left: auto;
  flex-shrink: 0;
  color: #38bdf8;
  font-size: 13px;
}

.course-detail {
  padding: 6px 16px 16px;
  animation: jp-rise 0.2s var(--jp-ease-out, ease) both;
}
.course-desc {
  margin: 0 0 8px;
  font-size: 12.5px;
  line-height: 1.65;
  color: #5b7a8c;
}
.course-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  font-size: 11.5px;
  color: #7ba7bd;
  margin-bottom: 12px;
}
.course-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.sub-tag {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 999px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #047857;
  font-size: 11.5px;
  font-weight: 600;
}

.community-empty {
  text-align: center;
  padding: 60px 0 40px;
  color: #7ba7bd;
  font-size: 14px;
}
.empty-emoji {
  font-size: 44px;
  margin-bottom: 8px;
}

/* ===== 我的上传（管理） ===== */
.my-uploads {
  margin-top: 30px;
  padding: 18px 20px;
  border: 1px solid #e0f2fe;
  border-radius: 16px;
  background: #ffffff;
}
.my-title {
  margin: 0 0 10px;
  font-size: 16px;
  color: #075985;
  display: flex;
  align-items: center;
  gap: 8px;
}
.my-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  background: #e0f2fe;
  color: #0369a1;
  font-size: 12px;
  font-weight: 700;
}
.my-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.my-item {
  padding: 10px 12px;
  border: 1px solid #eaf7ff;
  border-radius: 12px;
  background: #fbfeff;
}
.my-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.my-name {
  font-size: 14px;
  color: #0c4a6e;
}
.status-chip {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: #fef3c7;
  color: #92400e;
}
.status-chip.st-approved {
  background: #dcfce7;
  color: #166534;
}
.status-chip.st-rejected {
  background: #fee2e2;
  color: #b91c1c;
}
.my-meta {
  font-size: 11.5px;
  color: #7ba7bd;
}
.my-manage-btn {
  margin-left: auto;
  padding: 5px 11px;
  font-size: 12px;
}
.my-ver-btn {
  padding: 5px 11px;
  font-size: 12px;
}
.c-btn--upload {
  background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%);
  border-color: transparent;
  color: #fff;
}
.c-btn--upload:hover {
  background: linear-gradient(135deg, #38bdf8 0%, #0ea5e9 100%);
  color: #fff;
}
.empty-upload-btn {
  margin-top: 10px;
}

/* ===== 上传弹窗 ===== */
.upload-overlay {
  position: fixed;
  inset: 0;
  z-index: 720;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: rgba(8, 47, 73, 0.42);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  overflow-y: auto;
}
.upload-card {
  width: min(560px, 100%);
  max-height: calc(100vh - 36px);
  overflow-y: auto;
  background: #ffffff;
  border-radius: 18px;
  box-shadow: 0 18px 50px rgba(8, 47, 73, 0.28);
  padding: 20px 22px 18px;
  animation: jp-rise 0.22s var(--jp-ease-out, ease) both;
}
.upload-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.upload-title {
  margin: 0;
  font-size: 19px;
  color: #075985;
}
.upload-close {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 9px;
  background: #f0f9ff;
  color: #0369a1;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.upload-close:hover {
  background: #e0f2fe;
}
.upload-tip {
  margin: 8px 0 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: #5b7a8c;
}
.upload-cur {
  margin: 6px 0 0;
  font-size: 12.5px;
  color: #0369a1;
  font-weight: 600;
}
.upload-file {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px dashed #7dd3fc;
  border-radius: 12px;
  background: #f5fbff;
  color: #0369a1;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  position: relative;
}
.upload-file input[type="file"] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
.upload-file-ico {
  font-size: 18px;
}
.upload-error {
  margin: 8px 0 0;
  font-size: 12.5px;
  color: #dc2626;
}
.upload-summary {
  margin: 8px 0 0;
  font-size: 12.5px;
  color: #047857;
  font-weight: 600;
}
.upload-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 10px;
  font-size: 11.5px;
  font-weight: 600;
  color: #5b7a8c;
  flex: 1;
  min-width: 0;
}
.upload-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.upload-textarea {
  resize: vertical;
}
.upload-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
.upload-foot-tip {
  margin: 10px 0 0;
  font-size: 11px;
  color: #7ba7bd;
  text-align: right;
}
.my-note {
  margin: 6px 0 0;
  font-size: 12px;
  color: #b45309;
}

/* ===== 上传者编辑面板 ===== */
.owner-panel {
  margin-top: 12px;
  padding: 14px 16px;
  border: 1px solid #bae6fd;
  border-radius: 12px;
  background: #f5fbff;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.owner-grid {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.owner-field {
  flex: 1;
  min-width: 170px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  color: #5b7a8c;
  font-weight: 600;
}
.o-input {
  padding: 8px 10px;
  border: 1px solid #bae6fd;
  border-radius: 10px;
  font-size: 13px;
  color: #0c4a6e;
  background: #ffffff;
  box-sizing: border-box;
  width: 100%;
  font-family: inherit;
}
.o-input:focus {
  outline: none;
  border-color: #0ea5e9;
  box-shadow: 0 0 0 3px rgba(14, 165, 233, 0.1);
}
.owner-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 2px;
}
.owner-tip {
  font-size: 11px;
  color: #7ba7bd;
}

.admin-entry {
  text-align: center;
  margin: 30px 0 0;
}
.admin-entry a {
  font-size: 13px;
  color: #7ba7bd;
  text-decoration: none;
}
.admin-entry a:hover {
  color: #0284c7;
  text-decoration: underline;
}

@media (max-width: 768px) {
  .community-container {
    padding: 20px 14px 90px;
  }
  .dl-hero {
    padding: 22px 20px;
    border-radius: 18px;
  }
  .dl-hero h1 {
    font-size: 26px;
  }
  .series-meta,
  .row-sub {
    display: none;
  }
  .series-meta {
    display: none;
  }
}
</style>
