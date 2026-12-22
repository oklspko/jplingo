// 词级掌握状态（单一数据源）测试 —— 规则见 RULES.md 第 1 节
// 运行：node tests/offline-tts/run.cjs
import { GAOKAO_MASTER_THRESHOLD, useJpVocabMemory } from "../../app/composables/jp/useJpGaokaoMemory";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${detail && !ok ? "  -> " + detail : ""}`);
}
function eq(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `实际 ${a}，期望 ${e}`);
}

function main() {
  console.log("\n[1] 规则①：连续答对 5 次 → 已掌握");
  const a = useJpVocabMemory("spec-mastery-a");
  eq("新词未掌握", a.isMastered("食べる"), false);
  eq("连对 1 次未掌握", (a.recordCorrect("食べる"), a.isMastered("食べる")), false);
  a.recordCorrect("食べる");
  a.recordCorrect("食べる");
  a.recordCorrect("食べる");
  eq("连对 4 次仍未掌握", a.isMastered("食べる"), false);
  eq("连对 4 次计数正确", a.count("食べる"), 4);
  eq("连对 5 次 → 已掌握", (a.recordCorrect("食べる"), a.isMastered("食べる")), true);
  eq("阈值常量为 5", GAOKAO_MASTER_THRESHOLD, 5);

  console.log("\n[2] 规则②：循环测试通过（连对 3 次）→ 已掌握（不足 5 次也算）");
  const b = useJpVocabMemory("spec-mastery-b");
  b.recordCorrect("飲む");
  b.recordCorrect("飲む");
  eq("连对 2 次未掌握", b.isMastered("飲む"), false);
  b.markPassed("飲む");
  eq("markPassed 后立即已掌握（即使 streak 只有 2）", b.isMastered("飲む"), true);
  eq("hasCyclePass 为真", b.hasCyclePass("飲む"), true);

  console.log("\n[3] 答错：连续次数清零 + 撤销 passed（两条规则一起失效）");
  a.recordWrong("食べる");
  eq("答错后连对 5 次的掌握被撤销", a.isMastered("食べる"), false);
  eq("答错后连续次数归零", a.count("食べる"), 0);
  b.recordWrong("飲む");
  eq("答错后循环通过的掌握被撤销", b.isMastered("飲む"), false);
  eq("答错后 hasCyclePass 为假", b.hasCyclePass("飲む"), false);

  console.log("\n[4] masteredCount 是两条规则的并集（不重复计）");
  const c = useJpVocabMemory("spec-mastery-c");
  for (let i = 0; i < 5; i++) c.recordCorrect("高い");   // 规则①
  c.markPassed("高い");                                  // 两条都满足也只算一个
  c.markPassed("安い");                                  // 规则②
  c.recordCorrect("新しい");                              // 仅 1 次 → 不算
  c.recordCorrect("新しい");
  c.recordCorrect("新しい");
  eq("masteredCount = 2（高い + 安い，新しい 不算）", c.masteredCount(), 2);
  eq("新しい 3 连对未掌握", c.isMastered("新しい"), false);

  console.log("\n[5] resetAll：连续次数与 passed 一起清空");
  c.resetAll();
  eq("resetAll 后 masteredCount 归零", c.masteredCount(), 0);
  eq("resetAll 后 高い 不再掌握", c.isMastered("高い"), false);
  eq("resetAll 后 安い 不再掌握", c.isMastered("安い"), false);

  console.log("\n[6] 词汇包之间互不影响");
  const d = useJpVocabMemory("spec-mastery-d");
  d.markPassed("食べる");
  eq("d 包的 食べる 已掌握", d.isMastered("食べる"), true);
  eq("a 包的 食べる 不受影响", a.isMastered("食べる"), false);

  console.log("\n[7] 兼容旧 key：高考词库沿用 jp-gaokao-mixed-memory / jp-gaokao-mixed-passed");
  localStorage.setItem("jp-gaokao-mixed-memory", JSON.stringify({ 高校: 5, 塩: 2 }));
  localStorage.setItem("jp-gaokao-mixed-passed", JSON.stringify({ 塩: true }));
  const g = useJpVocabMemory("jp-gaokao");
  eq("旧数据：高校（5 次）已掌握", g.isMastered("高校"), true);
  eq("旧数据：塩（2 次 + 通过标记）已掌握", g.isMastered("塩"), true);
  eq("旧数据：masteredCount 并集 = 2", g.masteredCount(), 2);

  console.log("\n[8] 唯一判定入口：API 里不再有 isKnown / isPassed 等近义谓词");
  const api = Object.keys(a);
  check("没有 isKnown", !api.includes("isKnown"), api.join(","));
  check("没有 isPassed", !api.includes("isPassed"), api.join(","));
  check("没有 knownCount", !api.includes("knownCount"), api.join(","));
  check("没有 passedCount", !api.includes("passedCount"), api.join(","));
  check("isMastered 存在", api.includes("isMastered"));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail ?? ""}`);
    process.exit(1);
  }
}

main();
