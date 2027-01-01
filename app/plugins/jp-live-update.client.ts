import { Capacitor } from "@capacitor/core";

/**
 * Capawesome Live Update 要求应用在启动后尽快调用 ready()：
 * - 首次启动：告诉插件当前（APK 内置或上次切换后的）资源可以正常工作；
 * - 刚切换到新 bundle：ready() 必须在 readyTimeout 内被调用，否则插件会回退到内置资源。
 *
 * 这个插件放在最早执行的位置，不依赖任何业务数据加载。
 */
export default defineNuxtPlugin(async () => {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LiveUpdate } = await import("@capawesome/capacitor-live-update");
    const result = await LiveUpdate.ready();
    if (result.rollback) {
      console.warn("[live-update] 新页面资源未通过启动检查，已回退到内置资源");
    }
  } catch (err) {
    console.warn("[live-update] ready() 失败（原生插件未注册时属正常）", err);
  }
});
