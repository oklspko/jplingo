import { Capacitor } from "@capacitor/core";
import { checkHotUpdate } from "~/composables/jp/useJpHotUpdate";

/**
 * App 启动时自动检查热更新（只在原生端；网页端每次请求本来就是最新的）。
 *
 * 检查范围 = 原有课程/词库/语法等「内容数据」+ 新的「页面资源包」。
 * 只检查、不自动下载：发现更新后在「我的 → 版本更新 → 热更新」里提示，由用户点击应用。
 * 处于离线状态时跳过；网络恢复（online 事件）时自动再检查一次。
 */
export default defineNuxtPlugin(() => {
  if (!Capacitor.isNativePlatform()) return;
  const run = () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    checkHotUpdate().catch(() => {
      /* 静默失败：离线或未配置数据地址都不该影响使用 */
    });
  };
  // 等首屏渲染完再检查，避免和启动时的语音模型拷贝抢带宽/CPU
  setTimeout(run, 4000);
  window.addEventListener("online", run);
});
