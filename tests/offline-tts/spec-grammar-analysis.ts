// 语法条解析（新版）数据约束：四条固定标签、无旧「详细解析」字段、未解析条目进清单文档。
// 运行：node tests/offline-tts/run.cjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { grammarPoints } from "../../app/data/jp-grammar-points.ts";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${detail && !ok ? "  -> " + detail : ""}`);
}

const LABELS = ["构成：", "语境与时态：", "接续缘由：", "位置缘由："];
const BANNED = ["用言", "连体形", "格助词", "接续助词", "终助词", "未然形", "假定形", "推量助动词", "语感来源", "拆解："];
const META = ["本条实际讲的是", "标题里的", "输入里", "属于误写", "疑似笔误", "待确认后再解析"];

function main() {
  console.log("\n[1] 语法解析整块：固定四行 + 少术语");
  {
    const withAnalysis = grammarPoints.filter((p) => p.analysis && p.analysis.trim());
    check("有解析的语法条不少于 500 条", withAnalysis.length >= 500, `实际 ${withAnalysis.length}`);
    const badLines: string[] = [];
    const badTerms: string[] = [];
    const badMeta: string[] = [];
    const badLen: string[] = [];
    for (const p of withAnalysis) {
      const a = p.analysis || "";
      const lines = a.split("\n").map((s) => s.trim()).filter(Boolean);
      if (lines.length !== 4 || lines.some((line, i) => !line.startsWith(LABELS[i]))) {
        badLines.push(`${p.id}(${lines.length})`);
      }
      for (const t of BANNED) if (a.includes(t)) badTerms.push(`${p.id}:${t}`);
      for (const t of META) if (a.includes(t)) badMeta.push(`${p.id}:${t}`);
      if (a.length < 300 || a.length > 800) badLen.push(`${p.id}(${a.length})`);
    }
    check("每条解析恰好 4 行且标签顺序为 构成/语境与时态/接续缘由/位置缘由", badLines.length === 0, badLines.slice(0, 8).join(", "));
    check("解析未使用禁用术语（用言/连体形/格助词/接续助词/终助词等）", badTerms.length === 0, badTerms.slice(0, 8).join(", "));
    check("解析没有夹带「本条实际讲的是/标题里的/输入里」等校勘口吻", badMeta.length === 0, badMeta.slice(0, 8).join(", "));
    check("解析长度在 300–800 字之间（深度版的约 1/3，保留核心）", badLen.length === 0, badLen.slice(0, 8).join(", "));
  }

  console.log("\n[2] 旧「详细解析」字段已移除；N5 仍不写解析");
  {
    const withDetail = grammarPoints.filter((p) => "analysisDetail" in (p as Record<string, unknown>));
    check("没有 analysisDetail 字段残留", withDetail.length === 0, withDetail.slice(0, 5).map((p) => p.id).join(", "));
    const n5WithAnalysis = grammarPoints.filter((p) => p.level === "N5" && p.analysis && p.analysis.trim());
    check("N5 全部不写解析（沿用之前的要求）", n5WithAnalysis.length === 0, n5WithAnalysis.slice(0, 5).map((p) => p.id).join(", "));
  }

  console.log("\n[3] 未解析清单文档与数据同步");
  {
    const root = process.env.JPLINGO_ROOT || process.cwd();
    const doc = readFileSync(join(root, "docs", "语法条未解析清单.md"), "utf8");
    const missing = grammarPoints
      .filter((p) => !p.analysis || !p.analysis.trim())
      .filter((p) => !doc.includes(`| ${p.id} |`))
      .map((p) => p.id);
    check("每个未解析条目都出现在「语法条未解析清单」文档里", missing.length === 0, missing.slice(0, 10).join(", "));
    const withAnalysis = grammarPoints.filter((p) => p.analysis && p.analysis.trim());
    check("语法条总数仍为 664", grammarPoints.length === 664, `实际 ${grammarPoints.length}`);
    check(
      "有解析 + 未解析 = 全部",
      withAnalysis.length + grammarPoints.filter((p) => !p.analysis || !p.analysis.trim()).length === grammarPoints.length,
      "",
    );
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail ?? ""}`);
    process.exit(1);
  }
}

main();
