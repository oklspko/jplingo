<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="community-container">
        <header class="community-header">
          <div>
            <h1>📥 课程下载</h1>
            <p class="community-sub">
              下载、上传社区课程包 · 导入后出现在「课程」页，作者更新后自动同步
            </p>
          </div>
          <div class="community-header-actions">
            <a v-if="communityAdmin" href="/jp-admin" class="c-btn">🛡️ 审核管理</a>
            <button type="button" class="c-btn c-btn--primary" @click="openUpload()">⬆️ 上传课程</button>
          </div>
        </header>

        <div v-if="communityMode === 'local'" class="community-mode-tip">
          当前为<strong>本机模式</strong>（数据只保存在这个浏览器里 · 演示管理员 admin / jplingo-admin）—— 服务器版需先在服务器执行 <code>0002_community_courses.sql</code>
        </div>

        <div v-if="notice" class="community-notice">{{ notice }}</div>

        <div class="community-toolbar">
          <input
            v-model="query"
            class="c-input"
            type="search"
            placeholder="搜索课程名 / 作者 / 简介"
            aria-label="搜索课程"
          />
          <select v-model="levelFilter" class="c-select" aria-label="按等级筛选">
            <option value="">全部等级</option>
            <option v-for="lv in levelOptions" :key="lv" :value="lv">{{ lv }}</option>
          </select>
          <button type="button" class="c-btn" @click="refresh">🔄 刷新 / 检查更新</button>
        </div>

        <section class="course-grid" v-if="visibleCourses.length">
          <article v-for="c in visibleCourses" :key="c.id" class="course-card">
            <div class="course-card-top">
              <span class="course-badge">{{ c.level || "通用" }}</span>
              <span class="course-version">v{{ c.version }}</span>
            </div>
            <h2 class="course-title">{{ c.title }}</h2>
            <p class="course-desc">{{ c.description || "（作者没有填写简介）" }}</p>
            <p class="course-meta">
              👤 {{ c.author }} · {{ c.courseCount }} 课 · {{ c.statementCount }} 句 ·
              更新 {{ fmtDate(c.updatedAt) }} · 导入 {{ c.downloads }}
            </p>
            <div class="course-actions">
              <button type="button" class="c-btn c-btn--primary" @click="doImport(c)">导入到课程</button>
              <button type="button" class="c-btn" @click="doDownload(c)">下载 JSON</button>
              <span v-if="isSubscribed(c.id)" class="sub-tag">已导入 · 自动更新 ✓</span>
            </div>
          </article>
        </section>
        <div v-else class="community-empty">
          <p>还没有符合条件的已上架课程。</p>
          <button type="button" class="c-btn c-btn--primary" @click="openUpload()">上传第一门课程</button>
        </div>

        <section class="my-uploads">
          <h2 class="section-title">我的上传 <span class="section-count">{{ myCourses.length }}</span></h2>
          <p v-if="!myCourses.length" class="my-empty">还没有上传过课程。</p>
          <ul v-else class="my-list">
            <li v-for="c in myCourses" :key="c.id" class="my-item">
              <div class="my-item-main">
                <strong>{{ c.title }}</strong>
                <span class="status-chip" :class="'status-' + c.status">{{ statusLabel(c.status) }}</span>
                <span class="my-ver">v{{ c.version }}</span>
              </div>
              <p class="my-note" v-if="c.status === 'rejected' && c.reviewNote">
                管理员备注：{{ c.reviewNote }}
              </p>
              <p class="my-note" v-if="c.status === 'pending'">提交于 {{ fmtDate(c.updatedAt) }}，等待管理员审核…</p>
              <div class="my-item-actions">
                <button type="button" class="c-btn" @click="openVersion(c)">⬆️ 上传新版本</button>
                <button type="button" class="c-btn c-btn--danger" @click="doDelete(c)">删除</button>
              </div>
            </li>
          </ul>
        </section>

        <p class="admin-entry">
          <a href="/jp-admin">🛡️ 管理员审核入口 →</a>
        </p>
      </div>
    </main>

    <div v-if="uploadOpen" class="modal-backdrop" @click.self="uploadOpen = false">
      <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="upload-title">
        <h2 id="upload-title" class="modal-title">{{ editingId ? "上传新版本" : "上传课程" }}</h2>
        <p class="modal-tip">
          {{ editingId ? "新版本会重新进入待审核；通过后，已导入该课程的用户会自动更新。" : "支持课程包 JSON（coursePacks + courses）或单课 JSON（id + statements）—— 编辑器「导出」的文件即可。" }}
        </p>
        <p v-if="editingId" class="modal-cur">当前课程：{{ editingTitle }}（v{{ editingVersion }} → v{{ editingVersion + 1 }}）</p>

        <label class="modal-file">
          <input type="file" accept=".json,application/json" @change="handleFile" />
          <span>选择课程包 JSON 文件</span>
        </label>
        <p v-if="uploadError" class="modal-error">{{ uploadError }}</p>
        <p v-if="uploadSummary" class="modal-summary">{{ uploadSummary }}</p>

        <label class="modal-field">课程标题
          <input v-model="uploadTitle" class="c-input" placeholder="例如：N5 生活口语 30 句" />
        </label>
        <label class="modal-field">作者
          <input v-model="uploadAuthor" class="c-input" placeholder="你的昵称" />
        </label>
        <div class="modal-row">
          <label class="modal-field">等级
            <select v-model="uploadLevel" class="c-select">
              <option value="">通用</option>
              <option v-for="lv in levelOptions" :key="lv" :value="lv">{{ lv }}</option>
            </select>
          </label>
        </div>
        <label class="modal-field">简介
          <textarea v-model="uploadDesc" class="c-input c-textarea" rows="3" placeholder="一句话介绍这门课"></textarea>
        </label>

        <div class="modal-actions">
          <button type="button" class="c-btn" @click="uploadOpen = false">取消</button>
          <button type="button" class="c-btn c-btn--primary" :disabled="submitting || !uploadPayload" @click="submitUpload">
            {{ submitting ? "提交中…" : editingId ? "提交新版本（待审核）" : "提交审核" }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import {
  checkCommunityUpdates,
  communityAdmin,
  communityMode,
  initCommunity,
  deleteCommunityCourse,
  downloadCommunityCourse,
  importCommunityCourse,
  isCommunitySubscribed,
  listApprovedCommunityCourses,
  listMyCommunityCourses,
  normalizeCommunityPayload,
  reloadCommunity,
  submitCommunityCourse,
  type CommunityCourse,
  type CommunityPayload,
} from "~/composables/jp/useJpCommunity";

const query = ref("");
const levelFilter = ref("");
const notice = ref("");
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
  return [...set];
});
const visibleCourses = computed(() => {
  const q = query.value.trim().toLowerCase();
  return approved.value.filter((c) => {
    if (levelFilter.value && c.level !== levelFilter.value) return false;
    if (!q) return true;
    return [c.title, c.author, c.description].join(" ").toLowerCase().includes(q);
  });
});
const myCourses = computed(() => listMyCommunityCourses());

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
function statusLabel(s: string): string {
  return s === "approved" ? "已通过 ✓" : s === "rejected" ? "未通过 ✗" : "待审核";
}

function resetUploadForm(): void {
  uploadError.value = "";
  uploadSummary.value = "";
  uploadPayload.value = null;
  uploadTitle.value = "";
  uploadAuthor.value = "";
  uploadLevel.value = "";
  uploadDesc.value = "";
  editingId.value = "";
  editingTitle.value = "";
  editingVersion.value = 1;
}

function openUpload(): void {
  resetUploadForm();
  uploadOpen.value = true;
}
function openVersion(c: CommunityCourse): void {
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
async function doDelete(c: CommunityCourse): Promise<void> {
  if (typeof window !== "undefined" && !window.confirm(`删除「${c.title}」？`)) return;
  try {
    await deleteCommunityCourse(c.id);
    showNotice(`已删除「${c.title}」`);
  } catch (err: any) {
    showNotice("删除失败：" + (err?.message || "未知错误"));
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
.jp-page-wrap { min-height: 100vh; background: linear-gradient(135deg, #f8fcff 0%, #f5fbff 40%, #fbfeff 100%); }
.jp-page-main { margin-left: 220px; min-height: 100vh; }
@media (max-width: 768px) { .jp-page-main { margin-left: 0; } }

.community-container {
  max-width: 1080px;
  margin: 0 auto;
  padding: 36px 28px 90px;
}
.community-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}
.community-header h1 {
  font-size: 30px;
  margin: 0;
  color: var(--jp-primary-deep, #075985);
}
.community-sub {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--jp-text-3, #6fa9c8);
}
.community-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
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
.community-mode-tip code {
  background: #fef3c7;
  padding: 1px 6px;
  border-radius: 6px;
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
.community-toolbar {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin: 14px 0 22px;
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
  opacity: 0.5;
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
.c-btn--danger {
  color: #b91c1c;
  border-color: #fecaca;
}
.c-btn--danger:hover {
  background: #fef2f2;
  border-color: #fca5a5;
}
.course-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}
.course-card {
  display: flex;
  flex-direction: column;
  padding: 18px 18px 16px;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 16px;
  background: linear-gradient(180deg, #ffffff 0%, var(--jp-surface-soft, #f8fcff) 100%);
  box-shadow: var(--jp-shadow-sm, 0 2px 12px rgba(125, 211, 252, 0.16));
  transition: transform 0.2s var(--jp-ease-out, ease), box-shadow 0.2s var(--jp-ease-out, ease);
  animation: jp-rise 0.3s var(--jp-ease-out, ease) both;
}
.course-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--jp-shadow-md, 0 8px 24px rgba(56, 189, 248, 0.18));
}
.course-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.course-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--jp-primary-soft, #e0f2fe);
  color: var(--jp-primary-deep, #075985);
}
.course-version {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
}
.course-title {
  font-size: 18px;
  margin: 4px 0 6px;
  color: var(--jp-primary-deep, #075985);
}
.course-desc {
  font-size: 13px;
  color: var(--jp-text-2, #33617a);
  margin: 0 0 10px;
  line-height: 1.6;
  flex: 1;
}
.course-meta {
  font-size: 11px;
  color: var(--jp-text-3, #6fa9c8);
  margin: 0 0 12px;
}
.course-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.sub-tag {
  font-size: 11px;
  color: #059669;
  margin-left: auto;
}
.community-empty {
  text-align: center;
  padding: 40px 10px;
  color: var(--jp-text-3, #6fa9c8);
  font-size: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.my-uploads {
  margin-top: 42px;
  border-top: 1px dashed var(--jp-border, #e3f2fc);
  padding-top: 22px;
}
.section-title {
  font-size: 20px;
  margin: 0 0 12px;
  color: var(--jp-primary-deep, #075985);
}
.section-count {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
  font-weight: 500;
  margin-left: 6px;
}
.my-empty {
  font-size: 13px;
  color: var(--jp-text-3, #6fa9c8);
}
.my-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.my-item {
  padding: 12px 16px;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 14px;
  background: #fff;
}
.my-item-main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 14px;
  color: var(--jp-text, #083b57);
}
.my-ver {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
}
.status-chip {
  font-size: 11px;
  padding: 2px 9px;
  border-radius: 999px;
  font-weight: 600;
}
.status-pending {
  background: #fef3c7;
  color: #92400e;
}
.status-approved {
  background: #d1fae5;
  color: #065f46;
}
.status-rejected {
  background: #fee2e2;
  color: #991b1b;
}
.my-note {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
  margin: 6px 0 0;
}
.my-item-actions {
  margin-top: 8px;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(8, 30, 45, 0.35);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 6vh 16px;
  overflow-y: auto;
}
.modal-card {
  width: 100%;
  max-width: 560px;
  background: #fff;
  border-radius: 20px;
  padding: 22px 24px 20px;
  box-shadow: var(--jp-shadow-lg, 0 18px 44px rgba(2, 132, 199, 0.16));
  animation: jp-rise 0.24s var(--jp-ease-out, ease) both;
}
.modal-title {
  margin: 0 0 6px;
  font-size: 20px;
  color: var(--jp-primary-deep, #075985);
}
.modal-tip {
  margin: 0 0 10px;
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
  line-height: 1.6;
}
.modal-cur {
  margin: 0 0 10px;
  font-size: 12px;
  color: var(--jp-primary-strong, #0284c7);
}
.modal-file {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border: 1px dashed var(--jp-border-strong, #bae6fd);
  border-radius: 12px;
  background: var(--jp-surface-soft, #f8fcff);
  font-size: 13px;
  color: var(--jp-text-2, #33617a);
  margin-bottom: 8px;
}
.modal-error {
  color: #b91c1c;
  font-size: 12px;
  margin: 4px 0 8px;
}
.modal-summary {
  color: #047857;
  font-size: 12px;
  margin: 4px 0 8px;
}
.modal-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--jp-text-2, #33617a);
  margin-bottom: 10px;
}
.modal-field .c-input,
.modal-field .c-select {
  min-width: 0;
  width: 100%;
}
.c-textarea {
  resize: vertical;
  font-family: inherit;
}
.modal-row {
  display: flex;
  gap: 12px;
}
.modal-row .modal-field {
  flex: 1;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 6px;
}
.admin-entry {
  margin-top: 34px;
  text-align: center;
}
.admin-entry a {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
  text-decoration: none;
  transition: color 0.18s var(--jp-ease-out, ease);
}
.admin-entry a:hover {
  color: var(--jp-primary-strong, #0284c7);
  text-decoration: underline;
}
@media (max-width: 768px) {
  .community-container {
    padding: 22px 14px 90px;
  }
  .community-header h1 {
    font-size: 24px;
  }
}
</style>
