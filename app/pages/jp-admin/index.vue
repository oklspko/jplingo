<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="admin-container">
        <!-- 未登录：管理账号登录 -->
        <section v-if="!communityAdmin" class="admin-login">
          <div class="admin-login-icon">🛡️</div>
          <h1>管理后台</h1>
          <p class="admin-login-tip">审核、管理用户上传的社区课程</p>
          <label class="admin-field">管理账号
            <input v-model="account" class="c-input" autocomplete="username" placeholder="管理账号邮箱" @keyup.enter="doLogin" />
          </label>
          <label class="admin-field">密码
            <input v-model="password" class="c-input" type="password" autocomplete="current-password" placeholder="密码" @keyup.enter="doLogin" />
          </label>
          <p v-if="loginError" class="admin-error">{{ loginError }}</p>
          <button type="button" class="c-btn c-btn--primary admin-login-btn" @click="doLogin">登录管理后台</button>
        </section>

        <!-- 已登录：审核管理 -->
        <template v-else>
          <header class="admin-header">
            <div>
              <h1>🛡️ 课程审核管理</h1>
              <p class="admin-sub">审核通过后，课程会出现在「课程下载」页；已导入用户会自动收到新版本 · 当前审核账号：<b>{{ reviewerName }}</b></p>
            </div>
            <div class="admin-header-actions">
              <a href="/jp-courses" class="c-btn">📥 课程下载页</a>
              <button type="button" class="c-btn" @click="doLogout">退出</button>
            </div>
          </header>

          <div class="admin-stats">
            <span class="stat">待审核 <b>{{ counts.pending }}</b></span>
            <span class="stat">已通过 <b>{{ counts.approved }}</b></span>
            <span class="stat">未通过 <b>{{ counts.rejected }}</b></span>
            <span class="stat">全部 <b>{{ counts.all }}</b></span>
          </div>

          <div class="admin-tabs">
            <button
              v-for="t in tabs"
              :key="t.key"
              type="button"
              class="admin-tab"
              :class="{ active: tab === t.key }"
              @click="tab = t.key"
            >
              {{ t.label }} <span class="tab-count">{{ counts[t.key] ?? counts.all }}</span>
            </button>
          </div>

          <div v-if="notice" class="admin-notice">{{ notice }}</div>

          <p v-if="!filtered.length" class="admin-empty">没有符合条件的课程。</p>
          <ul v-else class="admin-list">
            <li v-for="c in filtered" :key="c.id" class="admin-item" :class="'st-' + c.status">
              <div class="admin-item-head">
                <strong class="admin-item-title">{{ c.title }}</strong>
                <span class="status-chip" :class="'status-' + c.status">{{ statusLabel(c.status) }}</span>
                <span class="admin-item-ver">v{{ c.version }}</span>
                <span class="admin-item-level">{{ c.level || "通用" }}</span>
              </div>
              <p class="admin-item-meta">
                👤 {{ c.author }} · {{ c.courseCount }} 课 · {{ c.statementCount }} 句 · 更新 {{ fmtDate(c.updatedAt) }} · 导入 {{ c.downloads }}
              </p>
              <p v-if="c.description" class="admin-item-desc">{{ c.description }}</p>
              <p v-if="c.reviewNote" class="admin-item-note">审核备注：{{ c.reviewNote }}</p>
              <div class="admin-item-actions">
                <button v-if="c.status !== 'approved'" type="button" class="c-btn c-btn--ok" @click="approve(c)">✓ 通过</button>
                <button v-if="c.status !== 'rejected'" type="button" class="c-btn c-btn--no" @click="reject(c)">✗ 拒绝</button>
                <button v-if="c.status === 'approved'" type="button" class="c-btn" @click="unpublish(c)">下架（回到待审核）</button>
                <button type="button" class="c-btn c-btn--danger" @click="remove(c)">删除</button>
              </div>
            </li>
          </ul>
        </template>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { Capacitor } from "@capacitor/core";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import { currentUser } from "~/composables/jp/useJpAuth";
import {
  communityAdmin,
  initCommunity,
  listAllCommunityCourses,
  loginCommunityAdmin,
  logoutCommunityAdmin,
  reloadCommunity,
  reviewCommunityCourse,
  unpublishCommunityCourse,
  deleteCommunityCourse,
  type CommunityCourse,
} from "~/composables/jp/useJpCommunity";

const account = ref("");
const password = ref("");
const loginError = ref("");
const notice = ref("");
const tab = ref<"pending" | "approved" | "rejected" | "all">("pending");

const tabs = [
  { key: "pending", label: "待审核" },
  { key: "approved", label: "已通过" },
  { key: "rejected", label: "未通过" },
  { key: "all", label: "全部" },
] as const;

let noticeTimer: ReturnType<typeof setTimeout> | null = null;
function showNotice(text: string): void {
  notice.value = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ""), 5000);
}

const reviewerName = computed(() => {
  const u = currentUser.value;
  const meta = (u?.user_metadata || {}) as Record<string, unknown>;
  return String(meta.display_name || meta.name || meta.nickname || u?.email || "管理员");
});
const all = computed(() => listAllCommunityCourses());
const counts = computed(() => ({
  pending: all.value.filter((c) => c.status === "pending").length,
  approved: all.value.filter((c) => c.status === "approved").length,
  rejected: all.value.filter((c) => c.status === "rejected").length,
  all: all.value.length,
}));
const filtered = computed(() =>
  tab.value === "all" ? all.value : all.value.filter((c) => c.status === tab.value),
);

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

async function doLogin(): Promise<void> {
  loginError.value = "";
  if (!(await loginCommunityAdmin(account.value, password.value))) {
    loginError.value = "账号或密码不正确";
    return;
  }
  account.value = "";
  password.value = "";
  showNotice("已登录管理后台");
}
async function doLogout(): Promise<void> {
  await logoutCommunityAdmin();
  showNotice("");
  loginError.value = "";
}
async function approve(c: CommunityCourse): Promise<void> {
  try {
    await reviewCommunityCourse(c.id, "approve");
    showNotice(`已通过「${c.title}」→ 已上架到课程下载页`);
  } catch (err: any) {
    showNotice("操作失败：" + (err?.message || "未知错误"));
  }
}
async function reject(c: CommunityCourse): Promise<void> {
  const note = typeof window !== "undefined" ? window.prompt(`拒绝「${c.title}」的原因（可选）：`, "") : "";
  if (note === null) return;
  try {
    await reviewCommunityCourse(c.id, "reject", note || "");
    showNotice(`已拒绝「${c.title}」`);
  } catch (err: any) {
    showNotice("操作失败：" + (err?.message || "未知错误"));
  }
}
async function unpublish(c: CommunityCourse): Promise<void> {
  try {
    await unpublishCommunityCourse(c.id);
    showNotice(`已下架「${c.title}」（回到待审核）`);
  } catch (err: any) {
    showNotice("操作失败：" + (err?.message || "未知错误"));
  }
}
async function remove(c: CommunityCourse): Promise<void> {
  if (typeof window !== "undefined" && !window.confirm(`彻底删除「${c.title}」？`)) return;
  try {
    await deleteCommunityCourse(c.id);
    showNotice(`已删除「${c.title}」`);
  } catch (err: any) {
    showNotice("操作失败：" + (err?.message || "未知错误"));
  }
}

// APK_NATIVE_GUARD：原生端不提供审核功能，直接回「我的」
onMounted(() => {
  if (Capacitor.isNativePlatform()) navigateTo("/jp-me");
});

onMounted(async () => {
  await initCommunity();
});
</script>

<style scoped>
.jp-page-wrap { min-height: 100vh; background: linear-gradient(135deg, #f8fcff 0%, #f5fbff 40%, #fbfeff 100%); }
.jp-page-main { margin-left: 220px; min-height: 100vh; }
@media (max-width: 768px) { .jp-page-main { margin-left: 0; } }

.admin-container {
  max-width: 960px;
  margin: 0 auto;
  padding: 36px 28px 90px;
}
.admin-login {
  max-width: 420px;
  margin: 8vh auto 0;
  padding: 30px 28px;
  background: #fff;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 20px;
  box-shadow: var(--jp-shadow-md, 0 8px 24px rgba(56, 189, 248, 0.18));
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: jp-rise 0.3s var(--jp-ease-out, ease) both;
}
.admin-login-icon {
  font-size: 40px;
  text-align: center;
}
.admin-login h1 {
  margin: 0;
  text-align: center;
  font-size: 24px;
  color: var(--jp-primary-deep, #075985);
}
.admin-login-tip {
  margin: 0 0 8px;
  text-align: center;
  font-size: 13px;
  color: var(--jp-text-3, #6fa9c8);
}
.admin-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--jp-text-2, #33617a);
}
.admin-login-btn {
  margin-top: 4px;
}
.admin-error {
  color: #b91c1c;
  font-size: 12px;
  margin: 0;
}
.admin-hint {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
  text-align: center;
  margin: 6px 0 0;
}
.admin-hint code {
  background: var(--jp-primary-softer, #f0f9ff);
  padding: 1px 6px;
  border-radius: 6px;
  color: var(--jp-primary-strong, #0284c7);
}
.admin-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.admin-header h1 {
  font-size: 26px;
  margin: 0;
  color: var(--jp-primary-deep, #075985);
}
.admin-sub {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
}
.admin-header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.admin-stats {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.stat {
  font-size: 12px;
  color: var(--jp-text-2, #33617a);
  background: #fff;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 10px;
  padding: 6px 12px;
}
.stat b {
  color: var(--jp-primary-deep, #075985);
  margin-left: 4px;
}
.admin-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.admin-tab {
  border: 1px solid var(--jp-border, #e3f2fc);
  background: #fff;
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  color: var(--jp-text-2, #33617a);
  cursor: pointer;
}
.admin-tab.active {
  background: var(--jp-primary-soft, #e0f2fe);
  border-color: var(--jp-primary, #0ea5e9);
  color: var(--jp-primary-deep, #075985);
  font-weight: 600;
}
.tab-count {
  font-size: 11px;
  opacity: 0.75;
  margin-left: 3px;
}
.admin-notice {
  margin: 0 0 12px;
  padding: 9px 14px;
  background: var(--jp-primary-soft, #e0f2fe);
  border-radius: 12px;
  font-size: 13px;
  color: var(--jp-primary-deep, #075985);
}
.admin-empty {
  color: var(--jp-text-3, #6fa9c8);
  font-size: 13px;
}
.admin-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.admin-item {
  background: #fff;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-left: 4px solid var(--jp-border-strong, #bae6fd);
  border-radius: 14px;
  padding: 14px 16px;
}
.admin-item.st-pending {
  border-left-color: #f59e0b;
}
.admin-item.st-approved {
  border-left-color: #10b981;
}
.admin-item.st-rejected {
  border-left-color: #ef4444;
}
.admin-item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.admin-item-title {
  font-size: 16px;
  color: var(--jp-primary-deep, #075985);
}
.admin-item-ver {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
}
.admin-item-level {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--jp-primary-softer, #f0f9ff);
  color: var(--jp-primary-strong, #0284c7);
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
.admin-item-meta {
  font-size: 12px;
  color: var(--jp-text-3, #6fa9c8);
  margin: 6px 0 0;
}
.admin-item-desc {
  font-size: 13px;
  color: var(--jp-text-2, #33617a);
  margin: 4px 0 0;
}
.admin-item-note {
  font-size: 12px;
  color: #b45309;
  margin: 4px 0 0;
}
.admin-item-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.c-input {
  padding: 10px 14px;
  border: 1px solid var(--jp-border, #e3f2fc);
  border-radius: 12px;
  font-size: 14px;
  color: var(--jp-text, #083b57);
  background: #fff;
  box-sizing: border-box;
  width: 100%;
}
.c-input:focus {
  outline: none;
  border-color: var(--jp-primary, #0ea5e9);
  box-shadow: 0 0 0 3px rgba(14, 165, 233, 0.12);
}
.c-btn {
  padding: 8px 14px;
  border: 1px solid var(--jp-border-strong, #bae6fd);
  border-radius: 12px;
  background: #fff;
  color: var(--jp-primary-deep, #075985);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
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
.c-btn--danger {
  color: #b91c1c;
  border-color: #fecaca;
}
.c-btn--ok {
  color: #047857;
  border-color: #a7f3d0;
}
.c-btn--no {
  color: #b91c1c;
  border-color: #fecaca;
}
@media (max-width: 768px) {
  .admin-container {
    padding: 22px 14px 90px;
  }
}
</style>
