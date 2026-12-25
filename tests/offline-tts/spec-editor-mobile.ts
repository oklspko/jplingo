// 手机端 /jp-editor 只保留 AI 制作导入：不加载分词词典、不显示手动编辑；桌面端仍保留
// 运行：node tests/offline-tts/run.cjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ref } from "vue";
import { useJpEditorStatements } from "../../app/composables/jp/useJpEditorStatements";

const ROOT = process.env.JPLINGO_ROOT || process.cwd();
const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${!ok && detail ? "  -> " + detail : ""}`);
}

async function main() {
  console.log("\n[1] 手机模式：不加载分词词典也能拿到 AI 提示词，提示词与手动编辑工具正常");
  {
    const { aiPrompt, showHelp, tokenizerReady, tokenizerError, onRetryTokenizer, onJapaneseBlur } =
      useJpEditorStatements(ref(null), { enableTokenizer: false });
    check("AI 提示词存在", typeof aiPrompt === "string" && aiPrompt.includes("只输出 JSON"));
    check("说明默认展开", showHelp.value === true);
    check("未加载分词词典（tokenizerReady=false）", tokenizerReady.value === false);
    check("未报词典错误", tokenizerError.value === "");
    await onRetryTokenizer(); // 手机模式下应为无害 no-op，不能抛错

    const stmt = { chinese: "喝水", japanese: "みず", kana: "", romaji: "", tokens: [] } as any;
    onJapaneseBlur(stmt);
    check("缺少词典时仍能降级生成假名（不崩）", stmt.kana === "みず" && stmt.tokens.length === 1, JSON.stringify(stmt));
  }

  console.log("\n[2] 页面用移动断点切换，桌面手动编辑被 !isMobile 门控");
  {
    const src = readFileSync(join(ROOT, "app/pages/jp-editor/index.vue"), "utf8");
    check("标题/副标题按 isMobile 切换", src.includes('isMobile ? "AI 日语课程制作" : "日语课程编辑器"'));
    check("手机端提示保留", src.includes("手机端只支持 AI 制作导入，不再提供手动逐句编辑。"));
    check("手机端跳过词典加载", src.includes("enableTokenizer: !isMobile.value"));
    check("手机端跳过课程自动加载", src.includes("autoLoad: !isMobile.value"));
    check("AI 提示词/复制按钮在手机端模板里", src.includes("📋 复制提示词"));
    check("手动编辑主体被 !isMobile 门控", /<template v-if="!isMobile">\s*<!-- ===== 词典状态/.test(src));
    check("桌面端仍保留原手动编辑主体", src.includes('class="editor-body"') && src.includes('class="editor-header"'));
  }

  console.log("\n[3] 渲染快照护栏/基线也改成手机 AI-only 文案");
  {
    const guards = JSON.parse(readFileSync(join(ROOT, "tests/render-baseline/guards.json"), "utf8"));
    const g = guards["/jp-editor/"];
    check("护栏必须包含手机标题", Array.isArray(g.mustContain) && g.mustContain.includes("AI 日语课程制作"));
    check("护栏禁止旧的桌面标题", Array.isArray(g.mustNotContain) && g.mustNotContain.includes("日语课程编辑器"));
    const baseline = readFileSync(join(ROOT, "tests/render-baseline/jp-editor.txt"), "utf8");
    check("基线是手机 AI-only 快照", baseline.includes("AI 日语课程制作") && baseline.includes("AI 制作课程") && !baseline.includes("句子列表"));
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail || ""}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("测试自身异常：", err);
  process.exit(2);
});
