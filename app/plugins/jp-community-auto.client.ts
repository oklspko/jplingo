import { Capacitor } from "@capacitor/core";
import { initCommunity, checkCommunityUpdates } from "~/composables/jp/useJpCommunity";

/**
 * APK（原生端）专属：有网时自动读取最新社区课程并更新已导入课程（2026-12-31）
 * · 启动后（等首屏）、回到前台（visibilitychange）、网络恢复（online）时静默刷新
 * · 无网跳过；失败静默，不影响离线使用；网页端不注册（每次打开本来就能拿最新）
 */
export default defineNuxtPlugin(() => {
  if (!Capacitor.isNativePlatform()) return;

  let running = false;
  async function autoRefresh(reason: string): Promise<void> {
    if (running) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    running = true;
    try {
      await initCommunity(true); // 重新读取 community_courses（最新已上架课程）
      const r = await checkCommunityUpdates(); // 已导入的订阅课程有新版本 → 自动更新
      if (r.updated.length) console.log("[community-auto] " + reason + " 自动更新课程：", r.updated.join("、"));
    } catch (err) {
      console.warn("[community-auto] 自动更新失败（不影响离线使用）：", err);
    } finally {
      running = false;
    }
  }

  // 等首屏渲染完再刷新（不抢启动资源）
  setTimeout(() => void autoRefresh("startup"), 2500);

  // 回到前台（切回 App）时
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void autoRefresh("resume");
  });

  // 网络恢复时
  window.addEventListener("online", () => void autoRefresh("online"));
});
