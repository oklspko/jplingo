<template>
  <aside class="jp-sidebar" style="backdrop-filter: blur(18px) saturate(1.25); -webkit-backdrop-filter: blur(18px) saturate(1.25)">
    <!-- 侧栏背景飞鸟装饰（2026-12-31：替换原半圆弧） -->
    <svg class="sidebar-bird" viewBox="0 0 220 180" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="sidebarBirdGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#7dd3fc" stop-opacity="0.55" />
          <stop offset="0.55" stop-color="#38bdf8" stop-opacity="0.3" />
          <stop offset="1" stop-color="#0ea5e9" stop-opacity="0.06" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#sidebarBirdGrad)" stroke-linecap="round">
        <!-- 主飞鸟（展翅） -->
        <path d="M24 64 Q 50 24 84 50 Q 106 22 144 40" stroke-width="6" />
        <!-- 远处小鸟 -->
        <path d="M122 104 Q 142 82 164 96 Q 180 78 204 88" stroke-width="4" opacity="0.7" />
        <!-- 更小的飞鸟 -->
        <path d="M18 122 Q 28 108 42 116 Q 52 106 64 112" stroke-width="3" opacity="0.55" />
      </g>
      <!-- 点缀的羽毛/光点 -->
      <g fill="#7dd3fc" opacity="0.35">
        <circle cx="168" cy="48" r="2.2" />
        <circle cx="192" cy="60" r="1.6" />
        <circle cx="90" cy="132" r="1.8" />
      </g>
    </svg>
    <a href="/jp-home" class="sidebar-header">
      <JpLogo :size="40" />
      <div class="title-block">
        <h2>jp-lingo</h2>
        <p class="subtitle">日语连词成句</p>
      </div>
    </a>

    <nav class="sidebar-nav">
      <a
        v-for="item in mainTabs"
        :key="item.key"
        :href="item.path"
        class="nav-item"
        :class="{ active: isActive(item.path) }"
      >
        <span class="nav-icon">{{ item.icon }}</span>
        <span class="nav-label">{{ item.label }}</span>
      </a>
      <a
        v-if="!isNative"
        href="/jp-courses"
        class="nav-item nav-item--courses"
        :class="{ active: isActive('/jp-courses') }"
      >
        <span class="nav-icon">📥</span>
        <span class="nav-label">课程下载</span>
      </a>
      <a
        v-if="!isNative"
        href="/release"
        class="nav-item nav-item--release"
        :class="{ active: isActive('/release') }"
      >
        <span class="nav-icon">📱</span>
        <span class="nav-label">下载 App</span>
      </a>
    </nav>

    <div class="sidebar-footer">
      <div v-if="user" class="user-info">
        <span class="user-email">{{ user.email }}</span>
        <button class="logout-btn" @click="onLogout">退出</button>
      </div>
      <a v-else href="/login" class="login-link">登录 / 注册</a>
      <div class="version">v{{ appVersion }}</div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { useRoute } from "vue-router";
import { Capacitor } from "@capacitor/core";
import JpLogo from "./JpLogo.vue";
import { useJpAuth } from "~/composables/jp/useJpAuth";

const route = useRoute();
const appVersion = useRuntimeConfig().public.appVersion;
const { user, signOut } = useJpAuth();

// 原生 App（Capacitor）内不显示「下载 App」入口
const isNative = Capacitor.isNativePlatform();

async function onLogout() {
  await signOut();
  // 退出后留在当前页继续离线使用，不再强制跳登录
}

const mainTabs = [
  { key: "home", label: "课程", icon: "📚", path: "/jp-home" },
  { key: "record", label: "记录", icon: "📋", path: "/jp-record" },
  { key: "grammar", label: "语法", icon: "📖", path: "/jp-kana-chart" },
  { key: "me", label: "我的", icon: "👤", path: "/jp-me" },
];

function isActive(path: string) {
  return route.path.startsWith(path);
}
</script>

<style scoped>
.jp-sidebar {
  width: 220px;
  min-height: 100vh;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.72) 0%, rgba(240, 249, 255, 0.58) 100%);
  backdrop-filter: blur(18px) saturate(1.25);
  -webkit-backdrop-filter: blur(18px) saturate(1.25);
  border-right: 1px solid rgba(125, 211, 252, 0.35);
  display: flex;
  flex-direction: column;
  padding: 24px 0;
  position: fixed;
  top: 0;
  left: 0;
  z-index: 100;
  overflow: hidden;
  box-shadow: 4px 0 24px rgba(56, 189, 248, 0.08);
}

.sidebar-header,
.sidebar-nav,
.sidebar-footer {
  position: relative;
  z-index: 1;
}
/* 侧栏飞鸟装饰（原半圆弧替换） */
.sidebar-bird {
  position: absolute;
  top: 30%;
  right: -34px;
  width: 210px;
  height: auto;
  z-index: 0;
  pointer-events: none;
  opacity: 0.95;
  animation: sidebar-bird-drift 9s ease-in-out infinite alternate;
  transform-origin: 50% 50%;
  will-change: transform;
}
@keyframes sidebar-bird-drift {
  from { transform: translateY(0) rotate(0deg); }
  to { transform: translateY(-8px) rotate(-1.5deg); }
}
@media (prefers-reduced-motion: reduce) {
  .sidebar-bird { animation: none; }
}

.nav-item--courses {
  margin-top: 14px;
}

.sidebar-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 20px 20px;
  border-bottom: 1px solid var(--jp-border);
  margin-bottom: 16px;
  text-decoration: none;
  color: inherit;
}

.title-block h2 {
  font-size: 15px;
  margin: 0;
  color: var(--jp-primary-deep);
  font-weight: 700;
  letter-spacing: 0.5px;
  font-family: var(--jp-font-sans);
}

.subtitle {
  font-size: 11px;
  color: var(--jp-text-3);
  margin: 2px 0 0;
}

.sidebar-nav {
  flex: 1;
  padding: 0 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* jp-sidebar-unified：令牌化 + 激活指示条 + 弹性图标动效（2026-12-26） */
.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: var(--jp-radius-sm);
  cursor: pointer;
  transition:
    color var(--jp-dur-fast) var(--jp-ease-out),
    background-color var(--jp-dur-base) var(--jp-ease-out),
    transform var(--jp-dur-base) var(--jp-ease-out),
    box-shadow var(--jp-dur-base) var(--jp-ease-out);
  color: var(--jp-text-2);
  text-decoration: none;
  font-size: 15px;
}

.nav-item::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  width: 3px;
  height: 0;
  border-radius: 3px;
  background: linear-gradient(180deg, #38bdf8 0%, var(--jp-primary-strong) 100%);
  transform: translateY(-50%);
  opacity: 0;
  transition: height 0.24s var(--jp-ease-out), opacity 0.24s var(--jp-ease-out);
}

.nav-item:hover {
  background: var(--jp-primary-softer);
  color: var(--jp-primary-strong);
  transform: translateX(3px);
  box-shadow: var(--jp-shadow-sm);
}

.nav-item:active {
  transform: translateX(3px) scale(0.985);
}

.nav-item.active {
  background: linear-gradient(135deg, #e8f6ff 0%, #d4efff 100%);
  color: var(--jp-primary-deep);
  font-weight: 600;
  box-shadow: var(--jp-shadow-sm);
}

.nav-item.active::before {
  height: 18px;
  opacity: 1;
}

.nav-icon {
  font-size: 18px;
  width: 24px;
  text-align: center;
  transition: transform var(--jp-dur-base) var(--jp-ease-spring);
}

.nav-item:hover .nav-icon,
.nav-item.active .nav-icon {
  transform: scale(1.14);
}

.nav-label {
  flex: 1;
}

.sidebar-footer {
  padding: 16px 24px;
  border-top: 1px solid var(--jp-border);
  text-align: center;
}

.version {
  font-size: 11px;
  color: #bae6fd;
}

.user-info {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-bottom: 8px;
}

.user-email {
  font-size: 11px;
  color: #5b7a8c;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.logout-btn {
  padding: 4px 10px;
  border: 1px solid #e0f2fe;
  background: #f5fbff;
  color: #0369a1;
  border-radius: 8px;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}

.logout-btn:hover {
  background: #fee2e2;
  border-color: #fca5a5;
  color: #dc2626;
}

.login-link {
  display: inline-block;
  margin-bottom: 8px;
  font-size: 12px;
  color: #0284c7;
  text-decoration: none;
  font-weight: 600;
}

.login-link:hover {
  text-decoration: underline;
}

/* 移动端：侧栏转为固定底部 Tab 栏（4 个核心入口，无横向滚动） */
@media (max-width: 768px) {
  .jp-sidebar {
    position: fixed;
    top: auto;
    bottom: 0;
    left: 0;
    right: 0;
    width: 100%;
    min-height: 0;
    flex-direction: row;
    align-items: stretch;
    padding: 0;
    padding-bottom: env(safe-area-inset-bottom);
    border-right: none;
    border-top: 1px solid var(--jp-border);
    background: rgba(255, 255, 255, 0.96);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    box-shadow: 0 -4px 16px rgba(186, 230, 253, 0.25);
  }

  .sidebar-header { display: none; }

  .sidebar-nav {
    flex: 1;
    flex-direction: row;
    padding: 0;
    gap: 0;
    overflow: visible;
  }

  .nav-item {
    flex: 1;
    flex-direction: column;
    gap: 3px;
    padding: 7px 2px 6px;
    font-size: 11px;
    white-space: nowrap;
    justify-content: center;
    text-align: center;
    border-radius: 0;
  }

  .nav-item::before {
    left: 50%;
    top: 0;
    width: 0;
    height: 3px;
    transform: translateX(-50%);
    transition: width 0.24s var(--jp-ease-out), opacity 0.24s var(--jp-ease-out);
  }

  .nav-item.active::before {
    width: 22px;
    height: 3px;
  }

  .nav-item:hover {
    background: transparent;
    transform: none;
    box-shadow: none;
  }

  .nav-item:active {
    transform: none;
  }

  .nav-item.active {
    background: transparent;
    box-shadow: none;
    color: var(--jp-primary-strong);
  }

  .nav-item:hover .nav-icon,
  .nav-item.active .nav-icon {
    transform: translateY(-2px) scale(1.08);
  }

  .nav-item--release { display: none; }

  .nav-icon { font-size: 20px; width: auto; }
  .nav-label { flex: 0 0 auto; font-size: 11px; line-height: 1; }

  .sidebar-footer { display: none; }

  .sidebar-bird { display: none; }
  .nav-item--courses { margin-top: 0; }
}
</style>