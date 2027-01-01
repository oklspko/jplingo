<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="me-container">
        <header class="me-header">
          <div class="avatar">👤</div>
          <h1>我的</h1>
          <p class="subtitle">学习数据</p>
        </header>

        <!-- ===== 账号 / 登录 ===== -->
        <section class="me-section me-account">
          <div v-if="user" class="account-card">
            <div class="account-info">
              <div class="account-label">已登录</div>
              <div class="account-email">{{ user.email }}</div>
              <div v-if="syncMsg" class="account-sync-status">{{ syncMsg }}</div>
            </div>
            <div class="account-actions">
              <button class="account-btn account-btn--sync" :disabled="syncing" @click="onSync">
                {{ syncing ? "同步中…" : "立即同步" }}
              </button>
              <button class="account-btn account-btn--logout" @click="onLogout">退出登录</button>
            </div>
          </div>
          <a v-else href="/login" class="account-card">
            <div class="account-info">
              <div class="account-label">未登录</div>
              <div class="account-email">登录后学习记录云端同步、换设备不丢</div>
            </div>
            <span class="account-btn">登录 / 注册</span>
          </a>

          <!-- 合规入口：注销账号（登录后可用）+ 隐私政策 / 用户协议（未登录也可查看） -->
          <div class="account-legal">
            <button v-if="user" class="account-legal-btn" @click="onDeleteAccount">注销账号</button>
            <NuxtLink to="/privacy" class="account-legal-link">隐私政策</NuxtLink>
            <NuxtLink to="/terms" class="account-legal-link">用户协议</NuxtLink>
          </div>
        </section>

        <!-- ===== 更多入口 ===== -->
        <section class="me-section">
          <h2>🧭 更多入口</h2>
          <div class="links-grid">
            <a v-for="l in moreLinks" :key="l.href" :href="l.href" class="link-card">
              <span class="link-icon">{{ l.icon }}</span>
              <span class="link-text">
                <span class="link-label">{{ l.label }}</span>
                <span class="link-desc">{{ l.desc }}</span>
              </span>
              <span class="link-arrow">→</span>
            </a>
          </div>
        </section>

        <!-- ===== 网页发音设置：浏览器自带 TTS 的语音 / 语速 ===== -->
        <section v-if="isWebAudio" class="me-section">
          <h2>🗣️ 发音设置（浏览器）</h2>
          <div class="tts-card audio-pref-card">
            <div class="tts-options">
              <label class="tts-option">
                <span class="tts-option-label">浏览器语音</span>
                <select :value="browserVoiceURI" @change="onBrowserVoiceChange">
                  <option value="">自动（推荐）</option>
                  <option v-for="v in browserVoiceOptions" :key="v.uri" :value="v.uri">{{ v.name }}</option>
                </select>
              </label>
              <label class="tts-option">
                <span class="tts-option-label">语速</span>
                <select :value="browserSpeechRate" @change="onBrowserRateChange">
                  <option v-for="r in BROWSER_RATE_CHOICES" :key="r" :value="r">
                    {{ r }}×{{ r === 1 ? "（默认）" : "" }}
                  </option>
                </select>
              </label>
            </div>
            <div class="tts-actions">
              <button class="tts-btn tts-btn--primary" @click="onPreviewAudio">试听</button>
            </div>
            <p class="tts-desc">
              网页端已取消预生成 mp3，改用浏览器自带语音（speechSynthesis）发声。这里可选浏览器已安装的日语语音并调语速
              （当前可用日语语音 {{ browserVoiceOptions.length }} 个）；改完自动记住（本机浏览器）。
            </p>
          </div>
        </section>

        <!-- ===== 离线发音（安卓端） ===== -->
        <section class="me-section">
          <h2>🔊 离线发音</h2>
          <div class="tts-card" :class="ttsCardClass">
            <div class="tts-head">
              <span class="tts-dot" aria-hidden="true"></span>
              <span class="tts-status">{{ ttsTitle }}</span>
            </div>
            <p class="tts-desc">{{ ttsDesc }}</p>

            <div v-if="ttsTryMsg || ttsLastSynth || ttsError" class="tts-msgs">
              <p v-if="ttsTryMsg" class="tts-msg">{{ ttsTryMsg }}</p>
              <p v-if="ttsLastSynth" class="tts-msg tts-msg--dim">{{ ttsLastSynth }}</p>
              <p v-if="ttsError" class="tts-msg tts-msg--err">{{ ttsError }}</p>
            </div>

            <div v-if="ttsDownloading || ttsInstalling" class="tts-progress">
              <div class="tts-progress-bar" :style="{ width: ttsProgressWidth }"></div>
            </div>
            <p v-if="ttsDownloading" class="tts-progress-text">{{ ttsProgressText }}</p>
            <p v-else-if="ttsInstalling" class="tts-progress-text">
              解压中…（约 123MB，请保持 App 在前台）
            </p>
            <p v-else-if="ttsPreparing" class="tts-progress-text">
              正在把内置语音复制到应用目录（约 145MB，无需联网）…
            </p>

            <div v-if="ttsInstalled" class="tts-options">
              <label class="tts-option">
                <span class="tts-option-label">语者</span>
                <select :value="ttsSid" @change="onSidChange">
                  <option v-for="sid in TTS_SPEAKER_CHOICES" :key="sid" :value="sid">
                    {{ sid }} 号
                  </option>
                </select>
              </label>
              <label class="tts-option">
                <span class="tts-option-label">步数</span>
                <select :value="ttsSteps" @change="onStepsChange">
                  <option v-for="s in TTS_STEP_CHOICES" :key="s" :value="s">
                    {{ s }}{{ s === TTS_DEFAULT_STEPS ? "（默认）" : s === 4 ? "（最快）" : "" }}
                  </option>
                </select>
              </label>
              <span class="tts-option-hint">改完点「试听」对比，步数越少越快</span>
            </div>

            <div class="tts-actions">
              <button
                v-if="ttsSupported && !ttsInstalled && !ttsPreparing"
                class="tts-btn tts-btn--primary"
                :disabled="ttsDownloading || ttsInstalling"
                @click="onDownloadTts"
              >
                <span class="tts-btn-icon">⬇</span>
                {{ ttsDownloading || ttsInstalling ? "处理中…" : "下载离线语音" }}
              </button>
              <template v-else-if="ttsInstalled">
                <button
                  class="tts-btn tts-btn--primary"
                  :disabled="ttsTrying || ttsPreparing"
                  @click="onTryTts"
                >
                  <span class="tts-btn-icon">{{ ttsTrying ? "⏳" : "▶" }}</span>
                  {{ ttsTrying ? "合成中…" : "试听" }}
                </button>
                <button
                  v-if="ttsDownloaded && !ttsBundled"
                  class="tts-btn tts-btn--ghost"
                  :disabled="ttsDownloading || ttsInstalling"
                  @click="onDeleteTts"
                >
                  <span class="tts-btn-icon">🗑</span>
                  删除
                </button>
              </template>
            </div>
          </div>
        </section>

        <!-- ===== 学习统计 ===== -->
        <section class="me-section">
          <h2>📊 学习统计</h2>

          <div class="stats-grid">
            <div class="stat-card">
              <span class="stat-icon">🔥</span>
              <span class="stat-body">
                <span class="stat-value">{{ streak }}<span class="stat-unit">天</span></span>
                <span class="stat-label">连续打卡</span>
              </span>
            </div>

            <div class="stat-card highlight">
              <span class="stat-icon">📅</span>
              <span class="stat-body">
                <span class="stat-value">{{ todayMinutes }}<span class="stat-unit">分</span></span>
                <span class="stat-label">今日学习</span>
              </span>
            </div>

            <div class="stat-card">
              <span class="stat-icon">📚</span>
              <span class="stat-body">
                <span class="stat-value">{{ record.courseCount }}</span>
                <span class="stat-label">已学课程</span>
              </span>
            </div>

            <div class="stat-card">
              <span class="stat-icon">✏️</span>
              <span class="stat-body">
                <span class="stat-value">{{ record.statementCount }}</span>
                <span class="stat-label">已学句子</span>
              </span>
            </div>

            <div class="stat-card">
              <span class="stat-icon">⭐</span>
              <span class="stat-body">
                <span class="stat-value">{{ masteredTotal }}</span>
                <span class="stat-label">已掌握</span>
              </span>
            </div>

            <div class="stat-card">
              <span class="stat-icon">⏱</span>
              <span class="stat-body">
                <span class="stat-value">{{ totalDuration }}</span>
                <span class="stat-label">总学习时长</span>
              </span>
            </div>
          </div>

          <div class="daily-info">
            <div class="daily-item">
              <span class="daily-label">今日已学</span>
              <span class="daily-value">{{ record.todayStatements }} 句</span>
            </div>
            <div class="daily-item">
              <span class="daily-label">累计打卡</span>
              <span class="daily-value">{{ record.days.length }} 天</span>
            </div>
            <div class="daily-item">
              <span class="daily-label">已完成</span>
              <span class="daily-value">{{ record.completedCourses.length }} 课</span>
            </div>
          </div>
        </section>

        <!-- ===== 打卡日历 ===== -->
        <section class="me-section">
          <h2>📅 打卡日历</h2>
          <JpCheckinCalendar :days="record.days" />
        </section>

        <!-- ===== 数据管理 ===== -->
        <section class="me-section">
          <h2>⚙️ 数据管理</h2>
          <div class="danger-card">
            <div class="danger-info">
              <div class="danger-title">重置学习记录</div>
              <div class="danger-desc">清空所有学习统计，此操作不可恢复</div>
            </div>
            <button class="danger-btn" @click="confirmReset">重置</button>
          </div>
        </section>

        <!-- ===== 版本更新 ===== -->
        <section class="me-section">
          <h2>🔄 版本更新</h2>
          <div class="update-card">
            <div class="update-info">
              <div class="update-current">当前版本 v{{ appVersion }}</div>

              <!-- 应用内热更新：课程/词库/语法数据 + 页面资源，不用安装 APK -->
              <div v-if="hotSupported" class="hot-update-block">
                <div class="hot-update-title">
                  🔥 热更新
                  <span class="hot-update-badge">内容 + 页面 · 无需安装 APK</span>
                </div>
                <p class="hot-update-desc">联网自动检查；点击后下载并切换到新版本，课程数据和页面一起更新。</p>
                <div
                  class="update-msg"
                  :class="{ 'update-msg--new': hotHasUpdate && !hotBusy && !hotError }"
                >
                  {{ hotStatusText }}
                </div>
                <p v-if="hotError" class="hot-update-line hot-update-line--err">{{ hotError }}</p>
                <p v-if="hotDataLine" class="hot-update-line">{{ hotDataLine }}</p>
                <p v-if="hotWebLine" class="hot-update-line">{{ hotWebLine }}</p>
                <div v-if="hotUpdating" class="tts-progress hot-update-progress">
                  <div
                    class="tts-progress-bar"
                    :style="{ width: hotProgressPercent ? `${hotProgressPercent}%` : '35%' }"
                  ></div>
                </div>
                <p v-if="hotProgressPercent > 0" class="hot-update-line">
                  页面资源下载中 {{ hotProgressPercent }}%…
                </p>
              </div>
              <div v-else class="update-msg">
                🌐 网页端始终使用最新版本；安装 Android App 后可在应用内热更新课程与页面
              </div>

              <div class="hot-native-title">📦 App 新版本</div>
              <div v-if="checking" class="update-msg">检查中…</div>
              <div v-else-if="hasUpdate" class="update-msg update-msg--new">
                发现新版本 v{{ latestVersion }}
              </div>
              <div v-else-if="checked" class="update-msg">已是最新版本 ✅</div>
              <div v-if="errorMsg" class="update-msg update-msg--err">{{ errorMsg }}</div>
              <div v-if="hasUpdate && releaseNotes" class="update-notes">
                <div class="update-notes-title">📝 更新说明</div>
                <div class="update-notes-body">{{ releaseNotes }}</div>
              </div>
            </div>
            <div class="update-actions">
              <button
                v-if="hotSupported"
                class="update-btn update-btn--go"
                :disabled="hotBusy"
                @click="onHotUpdateClick"
              >
                {{ hotButtonText }}
              </button>
              <button
                class="update-btn"
                :disabled="checking || hotBusy"
                @click="onCheckUpdate"
              >
                {{ checking ? "检查中…" : "检查 App 新版本" }}
              </button>
              <button
                v-if="hasUpdate"
                class="update-btn update-btn--go"
                @click="onUpdateNow"
              >
                安装新 APK
              </button>
            </div>
            <a
              v-if="hasUpdate"
              class="update-direct"
              :href="directApkUrl"
              target="_blank"
              rel="noopener"
            >
              加速下载失败？GitHub 直连
            </a>
          </div>
        </section>

        <!-- ===== 关于 ===== -->
        <section class="me-section me-about">
          <a v-if="!isNative" href="/release" class="about-link">📱 下载 Android App</a>
          <div class="about-version">jp-lingo v{{ appVersion }}</div>
        </section>
      </div>
    </main>

    <!-- 重置确认弹窗 -->
    <transition name="modal">
      <div v-if="showResetModal" class="modal-mask" @click.self="showResetModal = false">
        <div class="modal-box">
          <div class="modal-icon">⚠️</div>
          <h3>确认重置？</h3>
          <p>将清空所有学习记录（课程数、句子数、时长、打卡等）以及各词汇包的已掌握进度，操作不可恢复。</p>
          <div class="modal-actions">
            <button class="modal-btn cancel" @click="showResetModal = false">取消</button>
            <button class="modal-btn danger" @click="doReset">确认重置</button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { Capacitor } from "@capacitor/core";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import JpCheckinCalendar from "~/components/jp/JpCheckinCalendar.vue";
import { useJpStorage } from "~/composables/jp/useJpStorage";
import { useJpMeAccount } from "~/composables/jp/useJpMeAccount";
import { useJpMeUpdate } from "~/composables/jp/useJpMeUpdate";
import { useJpHotUpdate } from "~/composables/jp/useJpHotUpdate";
import { useJpMeStats } from "~/composables/jp/useJpMeStats";
import { useJpMeTts } from "~/composables/jp/useJpMeTts";
import {
  BROWSER_RATE_CHOICES,
  browserVoiceURI,
  browserSpeechRate,
  browserVoiceOptions,
  refreshBrowserVoiceOptions,
  setBrowserVoice,
  setBrowserSpeechRate,
  speakJapanese,
} from "~/composables/jp/useJpSound";

const { record, resetRecord, syncNow } = useJpStorage();
// 学习统计与「重置学习记录」：record / resetRecord 都是上面这一份，传进去而不是另起一份
const { streak, todayMinutes, totalDuration, masteredTotal, showResetModal, confirmReset, doReset } =
  useJpMeStats(record, resetRecord);
// 账号：user / signOut 来自 useJpAuth；「立即同步」复用上面这一份 syncNow（别再造第二个 record）
const { user, syncing, syncMsg, onLogout, onDeleteAccount, onSync } = useJpMeAccount(syncNow);
const isNative = Capacitor.isNativePlatform();

/**
 * 「我的 → 更多入口」：2026-12-31 APK 专属调整
 * · 原生 APK：课程下载入口收进这里（网页端仍在侧栏，不变）
 * · 按文字长短排序：label 字数升序（同字数保持原顺序）→ 词库 → 编辑器 → 课程下载 → 语法条词典
 */
const moreLinks = computed(() => {
  const links = [
    { href: "/jp-words", icon: "🗂️", label: "词库", desc: "单词检索 · 按等级词性浏览" },
    { href: "/jp-editor", icon: "✏️", label: "编辑器", desc: "课程制作 · 自定义课程包" },
    { href: "/jp-grammar", icon: "🔎", label: "语法条词典", desc: "按五十音 · N5–N1 检索语法条" },
  ];
  if (isNative) {
    links.push({ href: "/jp-courses", icon: "📥", label: "课程下载", desc: "下载社区课程包 · 有网自动更新" });
  }
  return links.sort((a, b) => a.label.length - b.label.length);
});
const runtimeConfig = useRuntimeConfig();
const appVersion = runtimeConfig.public.appVersion;

/* ---------- 版本更新（onMounted 里自动检查一次） ---------- */
// 先调用它再调用 useJpMeTts：保持拆分前 onMounted 里「先 checkUpdate() 再 refreshTtsStatus()」的顺序
const {
  checking,
  checked,
  hasUpdate,
  latestVersion,
  errorMsg,
  releaseNotes,
  directApkUrl,
  onCheckUpdate,
  onUpdateNow,
} = useJpMeUpdate(appVersion);

/* ---------- 离线发音引擎（sherpa-onnx 内置 TTS） ---------- */
// 状态与动作全在 composable 内部（模块级单例状态，不在这里另存一份）；onMounted 也在里面
const {
  ttsSupported,
  ttsInstalled,
  ttsDownloading,
  ttsInstalling,
  ttsError,
  ttsBundled,
  ttsDownloaded,
  ttsPreparing,
  ttsSid,
  ttsSteps,
  TTS_SPEAKER_CHOICES,
  TTS_STEP_CHOICES,
  TTS_DEFAULT_STEPS,
  ttsTitle,
  ttsDesc,
  ttsProgressWidth,
  ttsCardClass,
  ttsLastSynth,
  ttsProgressText,
  ttsTrying,
  ttsTryMsg,
  onDownloadTts,
  onTryTts,
  onDeleteTts,
  onSidChange,
  onStepsChange,
} = useJpMeTts();

// ===== 网页端发音设置（浏览器自带 TTS 的语音 / 语速）=====
// 只网页端显示（原生端发音链走「离线发音」的语者/步数）
const isWebAudio = !Capacitor.isNativePlatform();
const AUDIO_PREVIEW_TEXT = "私は毎朝ご飯を食べます";
refreshBrowserVoiceOptions();
function onPreviewAudio() {
  void speakJapanese(AUDIO_PREVIEW_TEXT);
}
function onBrowserVoiceChange(e: Event) {
  setBrowserVoice((e.target as HTMLSelectElement).value);
  onPreviewAudio();
}
function onBrowserRateChange(e: Event) {
  setBrowserSpeechRate(Number((e.target as HTMLSelectElement).value));
  onPreviewAudio();
}

// ===== 热更新（原生端）：课程数据 + 页面资源统一入口 =====
// 状态与动作全在 composable 内部（模块级单例状态，不在这里另存一份）
const {
  hotSupported,
  hotBusy,
  hotUpdating,
  hotHasUpdate,
  hotError,
  hotButtonText,
  hotStatusText,
  hotDataLine,
  hotWebLine,
  hotProgressPercent,
  checkHotUpdate,
  applyHotUpdate,
} = useJpHotUpdate();

function onHotUpdateClick() {
  if (hotBusy.value) return;
  if (hotHasUpdate.value) void applyHotUpdate();
  else void checkHotUpdate(true);
}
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

.me-container {
  max-width: 900px;
  margin: 0 auto;
  padding: 60px 40px 80px;
  font-family: -apple-system, "Segoe UI", "Noto Sans JP", sans-serif;
}

.me-header {
  text-align: center;
  padding: 32px 0 48px;
}

.avatar {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40px;
  margin: 0 auto 20px;
  box-shadow: 0 8px 24px rgba(186, 230, 253, 0.5);
}

.me-header h1 {
  font-size: 32px;
  margin: 0;
  color: #075985;
  font-weight: 600;
  letter-spacing: 2px;
}

.subtitle {
  color: #7dd3fc;
  font-size: 14px;
  margin: 10px 0 0;
}

.me-section {
  margin-bottom: 48px;
}

.me-section h2 {
  font-size: 20px;
  color: #075985;
  margin-bottom: 20px;
  font-weight: 600;
}

/* 账号卡片 */
.me-account { margin-bottom: 32px; }

.account-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
  background: #fff;
  border: 1px solid #e8f6ff;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(186, 230, 253, 0.15);
  text-decoration: none;
  color: inherit;
  transition: all 0.2s;
}

.account-info { flex: 1; min-width: 0; }

.account-label {
  font-size: 12px;
  color: #7dd3fc;
  margin-bottom: 4px;
}

.account-email {
  font-size: 15px;
  font-weight: 600;
  color: #075985;
  word-break: break-all;
}

.account-btn {
  flex-shrink: 0;
  padding: 9px 16px;
  border: 1px solid #e0f2fe;
  border-radius: 10px;
  background: #f5fbff;
  color: #0369a1;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  font-family: inherit;
}

.account-btn:hover {
  background: #e0f2fe;
  border-color: #bae6fd;
  color: #0284c7;
}

.account-btn--logout:hover {
  background: #fee2e2;
  border-color: #fca5a5;
  color: #dc2626;
}

.account-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.account-btn--sync:hover {
  background: #ecfdf5;
  border-color: #a7f3d0;
  color: #059669;
}

.account-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.account-sync-status {
  font-size: 12px;
  color: #059669;
  margin-top: 6px;
}

/* 更多入口 */
.links-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 14px;
}

.link-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  background: #ffffff;
  border: 1px solid #e8f6ff;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(186, 230, 253, 0.15);
  text-decoration: none;
  color: inherit;
  transition: all 0.2s;
}

.link-card:hover {
  transform: translateY(-3px);
  border-color: #bae6fd;
  box-shadow: 0 8px 24px rgba(125, 211, 252, 0.25);
}

.link-icon {
  font-size: 26px;
  flex-shrink: 0;
}

.link-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.link-label {
  font-size: 15px;
  font-weight: 600;
  color: #075985;
}

.link-desc {
  font-size: 12px;
  color: #7dd3fc;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.link-arrow {
  flex-shrink: 0;
  font-size: 18px;
  color: #7dd3fc;
  transition: transform 0.2s;
}

.link-card:hover .link-arrow {
  transform: translateX(3px);
  color: #0284c7;
}

@media (max-width: 768px) {
  .links-grid {
    grid-template-columns: 1fr;
    gap: 10px;
  }
}

/* 关于 */
.me-about {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}

.about-link {
  font-size: 14px;
  color: #0284c7;
  text-decoration: none;
  font-weight: 600;
}

.about-link:hover { text-decoration: underline; }

.about-version {
  font-size: 12px;
  color: #bae6fd;
}

/* 版本更新 */
.update-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  background: #fff;
  border: 1px solid #e0f2fe;
  border-radius: 16px;
  box-shadow: 0 2px 12px rgba(186, 230, 253, 0.15);
}

.update-info {
  flex: 1;
  min-width: 0;
}

.update-current {
  font-size: 15px;
  font-weight: 600;
  color: #075985;
  margin-bottom: 6px;
}

.hot-update-block {
  margin: 4px 0 12px;
  padding: 12px 14px;
  background: #f0f9ff;
  border: 1px solid #e0f2fe;
  border-radius: 12px;
  text-align: left;
}

.hot-update-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 14px;
  font-weight: 700;
  color: #075985;
}

.hot-update-badge {
  padding: 2px 8px;
  border-radius: 999px;
  background: #e0f2fe;
  color: #0284c7;
  font-size: 11px;
  font-weight: 500;
}

.hot-update-desc {
  margin: 0 0 8px;
  color: #5b7a8c;
  font-size: 12px;
  line-height: 1.6;
}

.hot-update-block .update-msg {
  color: #0369a1;
  font-size: 12.5px;
}

.hot-update-block .update-msg--new {
  color: #059669;
}

.hot-update-line {
  margin: 4px 0 0;
  color: #4b7a92;
  font-size: 12px;
  line-height: 1.6;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.hot-update-line--err {
  color: #dc2626;
}

.hot-update-progress {
  margin: 8px 0 0;
}

.hot-native-title {
  margin-top: 6px;
  color: #075985;
  font-size: 13px;
  font-weight: 700;
}

.update-msg {
  font-size: 13px;
  color: #7dd3fc;
}

.update-msg--new {
  color: #059669;
  font-weight: 600;
}

.update-msg--err {
  color: #dc2626;
}

.update-notes {
  margin-top: 10px;
  padding: 10px 12px;
  background: #f0f9ff;
  border: 1px solid #e0f2fe;
  border-radius: 10px;
  max-height: 240px;
  overflow: auto;
}
.update-notes-title {
  font-size: 12px;
  font-weight: 700;
  color: #0284c7;
  margin-bottom: 4px;
}
.update-notes-body {
  white-space: pre-wrap;
  font-size: 12px;
  line-height: 1.55;
  color: #4b7a92;
}


.update-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  flex-shrink: 0;
}

.update-btn {
  padding: 10px 20px;
  border: 1px solid #e0f2fe;
  border-radius: 10px;
  background: #f5fbff;
  color: #0369a1;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  font-family: inherit;
}

.update-btn:hover {
  background: #e0f2fe;
  border-color: #bae6fd;
  color: #0284c7;
}

.update-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.update-btn--go {
  background: linear-gradient(135deg, #7dd3fc 0%, #0284c7 100%);
  border: none;
  color: #fff;
  box-shadow: 0 4px 12px rgba(2, 132, 199, 0.3);
}

.update-btn--go:hover {
  background: linear-gradient(135deg, #38bdf8 0%, #0369a1 100%);
  color: #fff;
  transform: translateY(-2px);
}

.update-direct {
  flex-basis: 100%;
  font-size: 13px;
  color: #0284c7;
  text-decoration: none;
  text-align: right;
  margin-top: -8px;
}

.update-direct:hover {
  text-decoration: underline;
}

/* 离线发音 */
.tts-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px 22px;
  background: linear-gradient(160deg, #ffffff 0%, #f7fcff 100%);
  border: 1px solid #e0f2fe;
  border-radius: 18px;
  box-shadow: 0 4px 18px rgba(186, 230, 253, 0.22);
  transition: border-color 0.25s, box-shadow 0.25s;
}

.tts-card--ready {
  border-color: #bbf7d0;
  box-shadow: 0 4px 18px rgba(187, 247, 208, 0.3);
}

.tts-card--busy {
  border-color: #fde68a;
  box-shadow: 0 4px 18px rgba(253, 230, 138, 0.3);
}

.tts-card--off {
  border-color: #e2e8f0;
  box-shadow: none;
}

.tts-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tts-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #cbd5e1;
  box-shadow: 0 0 0 4px rgba(203, 213, 225, 0.25);
  flex-shrink: 0;
}

.tts-card--ready .tts-dot {
  background: #22c55e;
  box-shadow: 0 0 0 4px rgba(34, 197, 94, 0.18);
}

.tts-card--busy .tts-dot {
  background: #f59e0b;
  box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.18);
  animation: tts-pulse 1.4s ease-in-out infinite;
}

@keyframes tts-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

.tts-status {
  font-size: 15px;
  font-weight: 700;
  color: #075985;
  letter-spacing: 0.2px;
}

.tts-desc {
  margin: 0;
  font-size: 13px;
  color: #64748b;
  line-height: 1.65;
}

.tts-msgs {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tts-msg {
  margin: 0;
  font-size: 12px;
  color: #059669;
  line-height: 1.5;
}

.tts-msg--err {
  color: #dc2626;
}

.tts-msg--dim {
  color: #94a3b8;
}

.tts-progress {
  height: 8px;
  background: #e8f6ff;
  border-radius: 999px;
  overflow: hidden;
}

.tts-progress-bar {
  height: 100%;
  background: linear-gradient(135deg, #7dd3fc 0%, #0284c7 100%);
  border-radius: 999px;
  transition: width 0.3s;
}

.tts-progress-text {
  margin: 0;
  font-size: 12px;
  color: #0284c7;
}

.tts-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-top: 4px;
  padding: 12px 14px;
  background: #f5fbff;
  border: 1px dashed #dbeafe;
  border-radius: 14px;
}

.tts-option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.tts-option-label {
  font-size: 13px;
  font-weight: 600;
  color: #0369a1;
}

.tts-option select {
  appearance: none;
  min-height: 38px;
  padding: 0 30px 0 12px;
  border: 1px solid #dbeafe;
  border-radius: 11px;
  background-color: #fff;
  background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath fill='%230369a1' d='M1.4 0 6 4.6 10.6 0 12 1.4 6 7.4 0 1.4z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 11px center;
  color: #0369a1;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.tts-option select:hover {
  border-color: #bae6fd;
}

.tts-option select:focus-visible {
  outline: none;
  border-color: #38bdf8;
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.25);
}

.tts-option-hint {
  flex: 1 1 100%;
  font-size: 12px;
  color: #94a3b8;
}

.tts-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
}

.tts-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 22px;
  border: 1px solid #e0f2fe;
  border-radius: 13px;
  background: #f5fbff;
  color: #0369a1;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.3px;
  cursor: pointer;
  transition: transform 0.15s, box-shadow 0.2s, background 0.2s, border-color 0.2s, color 0.2s;
  white-space: nowrap;
  font-family: inherit;
  -webkit-tap-highlight-color: transparent;
}

.tts-btn-icon {
  font-size: 15px;
  line-height: 1;
}

.tts-btn:hover:not(:disabled) {
  background: #e0f2fe;
  border-color: #bae6fd;
  color: #0284c7;
  transform: translateY(-1px);
}

.tts-btn:active:not(:disabled) {
  transform: translateY(1px) scale(0.985);
}

.tts-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.35);
}

.tts-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.tts-btn--primary {
  border: none;
  background: linear-gradient(135deg, #38bdf8 0%, #0369a1 100%);
  color: #fff;
  box-shadow: 0 6px 16px rgba(2, 132, 199, 0.28);
}

.tts-btn--primary:hover:not(:disabled) {
  background: linear-gradient(135deg, #7dd3fc 0%, #0284c7 100%);
  color: #fff;
  box-shadow: 0 8px 22px rgba(2, 132, 199, 0.36);
}

.tts-btn--ghost {
  background: #fff;
  border-color: #fee2e2;
  color: #dc2626;
}

.tts-btn--ghost:hover:not(:disabled) {
  background: #fff5f5;
  border-color: #fca5a5;
  color: #b91c1c;
}

@media (max-width: 480px) {
  .tts-card {
    padding: 18px 16px;
  }

  .tts-actions {
    flex-direction: column;
    align-items: stretch;
  }

  .tts-btn {
    width: 100%;
  }
}

/* 统计卡片（紧凑横向布局） */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-bottom: 20px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  background: #ffffff;
  border: 1px solid #e8f6ff;
  border-radius: 14px;
  box-shadow: 0 2px 12px rgba(186, 230, 253, 0.15);
  transition: all 0.25s;
}

.stat-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(186, 230, 253, 0.3);
  border-color: #bae6fd;
}

.stat-card.highlight {
  background: linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%);
  border-color: #bae6fd;
  box-shadow: 0 4px 16px rgba(125, 211, 252, 0.25);
}

.stat-icon {
  font-size: 20px;
  line-height: 1;
  flex-shrink: 0;
}

.stat-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.stat-value {
  font-size: 20px;
  font-weight: 700;
  color: #0284c7;
  line-height: 1.2;
  word-break: break-all;
}

.stat-unit {
  font-size: 12px;
  color: #7dd3fc;
  font-weight: 500;
  margin-left: 2px;
}

.stat-label {
  font-size: 12px;
  color: #7dd3fc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.daily-info {
  display: flex;
  gap: 12px;
  padding: 16px 20px;
  background: linear-gradient(135deg, #f5fbff 0%, #e8f6ff 100%);
  border-radius: 14px;
  border: 1px solid #e0f2fe;
}

.daily-item {
  flex: 1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 12px;
}

.daily-item + .daily-item {
  border-left: 1px solid #bae6fd;
}

.daily-label {
  font-size: 13px;
  color: #7dd3fc;
}

.daily-value {
  font-size: 15px;
  font-weight: 600;
  color: #0284c7;
}

/* 数据管理 */
.danger-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  background: #fff;
  border: 1px solid #fee2e2;
  border-radius: 16px;
}

.danger-info {
  flex: 1;
}

.danger-title {
  font-size: 15px;
  font-weight: 600;
  color: #dc2626;
  margin-bottom: 4px;
}

.danger-desc {
  font-size: 12px;
  color: #fca5a5;
}

.danger-btn {
  padding: 10px 24px;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #fca5a5 0%, #ef4444 100%);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
  box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
  white-space: nowrap;
}

.danger-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(239, 68, 68, 0.45);
}

/* 弹窗 */
.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(7, 89, 133, 0.3);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
}

.modal-box {
  background: #fff;
  border-radius: 20px;
  padding: 32px 36px;
  max-width: 420px;
  width: 100%;
  text-align: center;
  box-shadow: 0 20px 60px rgba(7, 89, 133, 0.2);
}

.modal-icon {
  font-size: 48px;
  margin-bottom: 12px;
}

.modal-box h3 {
  font-size: 22px;
  margin: 0 0 12px;
  color: #075985;
}

.modal-box p {
  font-size: 14px;
  color: #7dd3fc;
  line-height: 1.6;
  margin: 0 0 24px;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

.modal-btn {
  padding: 12px 28px;
  border-radius: 12px;
  border: none;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
}

.modal-btn.cancel {
  background: #f0f9ff;
  color: #0369a1;
}

.modal-btn.cancel:hover {
  background: #e0f2fe;
}

.modal-btn.danger {
  background: linear-gradient(135deg, #fca5a5 0%, #ef4444 100%);
  color: #fff;
  box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
}

.modal-btn.danger:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(239, 68, 68, 0.45);
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.25s;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

/* 响应式 */
@media (max-width: 768px) {
  .me-container {
    padding: 40px 20px 60px;
  }

  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }

  .stat-card {
    padding: 12px 12px;
    gap: 8px;
  }

  .stat-icon {
    font-size: 18px;
  }

  .stat-value {
    font-size: 18px;
  }

  .daily-info {
    flex-direction: column;
    gap: 8px;
  }

  .daily-item + .daily-item {
    border-left: none;
    border-top: 1px solid #bae6fd;
    padding-top: 8px;
  }

  .danger-card {
    flex-direction: column;
    text-align: center;
  }

  .update-card {
    flex-direction: column;
    text-align: center;
  }

  .update-actions {
    justify-content: center;
  }

  /* 离线发音卡片：本身已是竖排布局，这里只把按钮铺满更利于点按 */
  .tts-actions {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .tts-option-hint {
    flex-basis: auto;
  }

  .update-direct {
    text-align: center;
  }

  .account-card {
    flex-direction: column;
    text-align: center;
    gap: 12px;
  }

  .modal-box {
    padding: 24px 20px;
  }
}
/* ===== 合规入口（注销账号 / 隐私政策 / 用户协议） ===== */
.account-legal {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  margin-top: 10px;
  padding: 10px 2px 0;
  border-top: 1px dashed #e0f2fe;
}

.account-legal-btn {
  padding: 0;
  border: 0;
  background: none;
  color: #94a3b8;
  font-size: 12px;
  font-family: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.account-legal-btn:hover {
  color: #dc2626;
}

.account-legal-link {
  color: #0284c7;
  font-size: 12px;
  text-decoration: none;
}

.account-legal-link:hover {
  text-decoration: underline;
}
</style>
