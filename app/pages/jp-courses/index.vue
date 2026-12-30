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
            <a v-if="communityAdmin" href="/jp-admin" class="dl-admin-link">🛡️ 审核管理</a>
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
        </div>

        <section v-if="visibleCourses.length" class="course-grid">
          <article v-for="(c, ci) in visibleCourses" :key="c.id" class="course-card">
            <div class="course-cover" :class="'tone-' + (ci % 5)">
              <span class="cover-icon">{{ coverIcon(c.title) }}</span>
              <span class="cover-level">{{ c.level || "通用" }}</span>
              <span class="cover-ver">v{{ c.version }}</span>
            </div>
            <div class="course-body">
              <h2 class="course-title">{{ c.title }}</h2>
              <p class="course-desc">{{ c.description || "（作者没有填写简介）" }}</p>

              <div class="course-stats">
                <div class="stat"><b>{{ c.courseCount }}</b><span>课</span></div>
                <div class="stat"><b>{{ c.statementCount }}</b><span>词</span></div>
                <div class="stat"><b>{{ c.downloads }}</b><span>人次导入</span></div>
              </div>

              <div class="course-meta">
                <span class="meta-author">👤 {{ c.author }}</span>
                <span class="meta-date">🕒 {{ fmtDate(c.updatedAt) }}</span>
              </div>

              <div class="course-actions">
                <button type="button" class="c-btn c-btn--primary" @click="doImport(c)">📥 导入到课程</button>
                <button type="button" class="c-btn c-btn--ghost" @click="doDownload(c)">下载 JSON</button>
              </div>
              <span v-if="isSubscribed(c.id)" class="sub-tag">已导入 · 自动更新 ✓</span>
            </div>
          </article>
        </section>
        <div v-else class="community-empty">
          <div class="empty-emoji">📭</div>
          <p>还没有符合条件的已上架课程。</p>
        </div>

        <p class="admin-entry">
          <a href="/jp-admin">🛡️ 管理员审核入口 →</a>
        </p>
      </div>
    </main>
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
  downloadCommunityCourse,
  importCommunityCourse,
  isCommunitySubscribed,
  listApprovedCommunityCourses,
  type CommunityCourse,
} from "~/composables/jp/useJpCommunity";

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

/* ===== 课程卡片 ===== */
.course-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 18px;
}
.course-card {
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 4px 16px rgba(125, 211, 252, 0.16);
  transition:
    transform var(--jp-dur-base, 0.22s) var(--jp-ease-out, ease),
    box-shadow var(--jp-dur-base, 0.22s) var(--jp-ease-out, ease),
    border-color var(--jp-dur-base, 0.22s) var(--jp-ease-out, ease);
}
.course-card:hover {
  transform: translateY(-3px);
  border-color: #7dd3fc;
  box-shadow: 0 14px 34px rgba(56, 189, 248, 0.24);
}
.course-cover {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px;
  background: linear-gradient(120deg, #e0f2fe 0%, #bae6fd 100%);
}
.course-cover.tone-1 { background: linear-gradient(120deg, #ede9fe 0%, #ddd6fe 100%); }
.course-cover.tone-2 { background: linear-gradient(120deg, #dcfce7 0%, #bbf7d0 100%); }
.course-cover.tone-3 { background: linear-gradient(120deg, #fef3c7 0%, #fde68a 100%); }
.course-cover.tone-4 { background: linear-gradient(120deg, #ffe4e6 0%, #fecdd3 100%); }
.cover-icon {
  font-size: 30px;
  line-height: 1;
  filter: drop-shadow(0 3px 4px rgba(7, 89, 133, 0.18));
}
.cover-level {
  margin-left: auto;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  font-size: 12px;
  font-weight: 700;
  color: #075985;
}
.cover-ver {
  font-size: 11px;
  font-weight: 600;
  color: rgba(7, 89, 133, 0.65);
  background: rgba(255, 255, 255, 0.5);
  border-radius: 999px;
  padding: 2px 8px;
}
.course-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  padding: 16px 18px 18px;
}
.course-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #075985;
  line-height: 1.4;
}
.course-desc {
  margin: 7px 0 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: #5b7a8c;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.course-stats {
  display: flex;
  gap: 8px;
  margin: 14px 0 0;
}
.stat {
  flex: 1;
  padding: 8px 4px;
  border-radius: 10px;
  background: #f4fbff;
  border: 1px solid #e0f2fe;
  text-align: center;
}
.stat b {
  display: block;
  font-size: 17px;
  font-weight: 700;
  color: #0369a1;
  line-height: 1.25;
}
.stat span {
  font-size: 10.5px;
  color: #7ba7bd;
}
.course-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin: 12px 0 0;
  font-size: 11.5px;
  color: #7ba7bd;
}
.course-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 14px;
}
.course-actions .c-btn {
  flex: 1;
  min-width: 108px;
  text-align: center;
}
.sub-tag {
  display: inline-block;
  margin-top: 10px;
  padding: 3px 10px;
  border-radius: 999px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #047857;
  font-size: 11.5px;
  font-weight: 600;
  align-self: flex-start;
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
  .course-grid {
    grid-template-columns: 1fr;
  }
}
</style>
