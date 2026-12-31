#!/usr/bin/env node
/**
 * 词典分类清理（2026-12-31）
 *
 * 1) 删除把词性列当单词的垃圾条目（自一/他一/自他三/他二 —— 来自高考词表解析错误）
 * 2) 修正被误归「动词」的形动词：僅か/わがまま/有意义 → 形容词；下さい(補動) → 惯用表达
 * 3) 把「其他」按 pos 标注拆出两个新分类：
 *      · 接续词：pos 含 接続 / 接
 *      · 惯用表达：pos 含 慣用 / 成句 / 連語 / 感動 / 感
 *    其余仍留「其他」
 * 4) categories 列表追加 接续词、惯用表达（其他保持最后）
 *
 * 幂等；改完请跑 node scripts/gen-data-manifest.cjs 更新清单哈希。
 */
const fs = require("node:fs");
const path = require("node:path");
const p = path.join(__dirname, "..", "public", "dict", "words.json");
const j = JSON.parse(fs.readFileSync(p, "utf8"));
const before = j.words.length;

// 1) 垃圾条目
const GARBAGE = new Set(["自一", "他一", "自他三", "他二"]);
const removed = [];
j.words = j.words.filter((w) => {
  if (w.category === "动词" && GARBAGE.has(w.kanji)) {
    removed.push(`${w.kanji}/${w.kana} [${w.level}] ${w.meaning}`);
    return false;
  }
  return true;
});

// 2) 误分类修正（只动被错误归到动词的）
const RECLASSIFY = { 僅か: "形容词", わがまま: "形容词", 有意义: "形容词", 下さい: "惯用表达" };
const reclassified = [];
for (const w of j.words) {
  if (w.category === "动词" && RECLASSIFY[w.kanji]) {
    const to = RECLASSIFY[w.kanji];
    reclassified.push(`${w.kanji}/${w.kana} [${w.level}] 动词→${to}`);
    w.category = to;
  }
}

// 3) 其他 → 接续词 / 惯用表达
let toConj = 0, toIdiom = 0;
for (const w of j.words) {
  if (w.category !== "其他") continue;
  const toks = String(w.pos || "").split(/[・\s,，/]+/).filter(Boolean);
  if (toks.includes("接続") || toks.includes("接")) {
    w.category = "接续词";
    toConj++;
  } else if (toks.some((t) => ["慣用", "成句", "連語", "感動", "感"].includes(t))) {
    w.category = "惯用表达";
    toIdiom++;
  }
}

// 4) categories
const wanted = ["名词", "动词", "形容词", "副词", "外来语", "接续词", "惯用表达", "其他"];
const cur = (j.categories || []).filter((c) => wanted.includes(c));
j.categories = [...new Set([...cur, ...wanted])].filter((c) => c !== "其他").concat(["其他"]);

fs.writeFileSync(p, JSON.stringify(j), "utf8");

const counts = {};
for (const w of j.words) counts[w.category] = (counts[w.category] || 0) + 1;
console.log(`  删除垃圾词条 ${removed.length}: ${removed.join(" | ")}`);
console.log(`  误分类修正 ${reclassified.length}: ${reclassified.join(" | ")}`);
console.log(`  其他→接续词 ${toConj} 条；其他→惯用表达 ${toIdiom} 条`);
console.log(`  words: ${before} → ${j.words.length}`);
console.log("  categories:", JSON.stringify(j.categories));
console.log("  counts:", JSON.stringify(counts));
