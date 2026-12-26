<template>
  <NuxtPage />
  <footer class="site-footer">
    <p class="footer-feedback">
      <span class="footer-feedback-label">📮 意见反馈：</span>
      <a class="beian-link" href="mailto:1661769641@qq.com">1661769641@qq.com</a>
    </p>
    <p class="footer-legal">
      <NuxtLink to="/privacy" class="beian-link">隐私政策</NuxtLink>
      <span class="beian-sep">·</span>
      <NuxtLink to="/terms" class="beian-link">用户协议</NuxtLink>
    </p>
    <p class="footer-beian">
      <a
        class="beian-link"
        href="https://beian.miit.gov.cn/"
        target="_blank"
        rel="noopener noreferrer"
      >{{ icpLabel }}</a>
      <span class="beian-sep">|</span>
      <a
        class="beian-link beian-gongan"
        :href="`https://beian.mps.gov.cn/#/query/webSearch?code=${gonganCode}`"
        target="_blank"
        rel="noreferrer"
      >
        <img
          class="beian-icon"
          src="/beian.png"
          alt="公安备案图标"
        />
        {{ gonganLabel }}
      </a>
    </p>
  </footer>
</template>

<script setup lang="ts">
import { Capacitor } from "@capacitor/core";

// —— 备案展示（两种手续、两套编号，不能混用）——
// ① ICP 备案（工信部/通管局）：网站备案号与 App 备案号不同，App 用的是带字母后缀的「-2A」；
//    依据《关于开展移动互联网应用程序备案工作的通知》，App 应在显著位置标明其 APP 备案号。
// ② 公安联网备案（公安机关，beian.mps.gov.cn）：与 ICP 备案是两套独立手续，
//    且**同一主体项下不同网站/App 的公安备案号各自独立**——也就是说网站那个
//    赣公网安备36072202000346号 不能直接当作 App 的公安备案号。
const ICP_SITE = "赣ICP备2026023858号"; // 网站（www.jplingo.cn）
const ICP_APP = "赣ICP备2026023858号-2A"; // 安卓 App（已确认，备案系统里的实际编号）
const GONGAN_WEB = { code: "36072202000346", label: "赣公网安备36072202000346号" };
// ⚠️ 2026-10-19 实测结论：在 beian.mps.gov.cn 完成「APP」备案并通过后，平台详情只显示
//    「注册状态：有效」+「注册完成时间」，**并不发放单独的 APP 公网安备号**；
//    官方公开查询（按 APP 名称查）也只返回：名称 / 主体类型 / 开办者 / 注册地公安机关 / 注册时间。
//    所以 App 内继续展示本站的公安备案号即可（下面的回退逻辑），不要再去找「App 专用编号」。
//    如果将来平台开始发放 APP 专用编号，把 { code, label } 填到这里即可，无需改模板。
const GONGAN_APP: { code: string; label: string } | null = null;

const isApp = computed(() => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
});

const icpLabel = computed(() => (isApp.value ? ICP_APP : ICP_SITE));
const gongan = computed(() => (isApp.value && GONGAN_APP ? GONGAN_APP : GONGAN_WEB));
const gonganCode = computed(() => gongan.value.code);
const gonganLabel = computed(() => gongan.value.label);
</script>

<style scoped>
.site-footer {
  padding: 20px 16px;
  text-align: center;
  background: var(--jp-surface-soft);
  border-top: 1px solid var(--jp-border);
}

.beian-link {
  font-size: 12px;
  color: #7dd3fc;
  text-decoration: none;
  transition: color 0.2s;
}

.beian-link:hover {
  color: #0284c7;
}

.footer-feedback {
  margin: 0 0 8px;
  font-size: 12px;
  color: #7dd3fc;
}

.footer-beian {
  margin: 0;
  font-size: 12px;
  color: #7dd3fc;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.beian-sep {
  font-size: 12px;
  color: #bae6fd;
}

/* 公安备案：图标与文字水平居中对齐 */
.beian-gongan {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.beian-icon {
  width: 16px;
  height: 16px;
  display: block;
  flex-shrink: 0;
}

/* 移动端：底部固定 Tab 栏会盖住页脚，留出底部空间让备案号/意见反馈可完整显示 */
@media (max-width: 768px) {
  .site-footer {
    padding-bottom: calc(76px + env(safe-area-inset-bottom));
  }
}
.footer-legal {
  margin: 0 0 8px;
  text-align: center;
  font-size: 12px;
  color: #7dd3fc;
}

/* 反馈块：标签与邮箱**确定性地各占一行**。
   否则是否折行取决于字体/字宽（本机一行、CI 折行），渲染快照会因行数差 1 假红。 */
.footer-feedback {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
</style>
