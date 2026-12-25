#!/usr/bin/env node
/**
 * 构建词库的「アクセント（高低音）」数据：
 *   public/dict/word-accents.json
 *
 * 数据源：Kanjium accents.txt（124,137 词条，CC BY-SA 4.0）
 *   https://github.com/mifunetoshiro/kanjium
 * 词表：  public/dict/words.json（jplingo 词库）
 *
 * 匹配规则（宁缺毋滥，不教错音调）：
 *   1. 汉字（清洗后写法）+ 假名读音 精确匹配 → 采用
 *   2. 精确没命中、但 Kanjium 里这个汉字只有唯一一个读音且音调唯一 → 采用
 *   3. 仅假名匹配 → 不采用（はし / あめ 这类同音词音调不同）
 *   4. 找不到 → 不写入，界面不显示高低音
 *
 * 用法：
 *   node scripts/build-pitch-accent.cjs
 *   KANJIUM_ACCENTS=D:\path\accents.txt node scripts/build-pitch-accent.cjs   # 用本地文件
 *
 * 输出：public/dict/word-accents.json
 * 授权：public/licenses/kanjium-pitch-accent.txt（CC BY-SA 4.0 署名与变更说明）
 */
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const WORDS = path.join(ROOT, "public", "dict", "words.json");
const OUT = path.join(ROOT, "public", "dict", "word-accents.json");
const LICENSE_OUT = path.join(ROOT, "public", "licenses", "kanjium-pitch-accent.txt");
const DEFAULT_CACHE = path.join(ROOT, ".cache", "kanjium-accents.txt");
const SOURCE_URLS = [
  "https://raw.githubusercontent.com/mifunetoshiro/kanjium/9ebca4589565c696e7c39e089e2e928ad65f678c/data/source_files/raw/accents.txt",
  "https://raw.githubusercontent.com/mifunetoshiro/kanjium/master/data/source_files/raw/accents.txt",
];

function normalize(input) {
  return String(input ?? "").normalize("NFKC").trim();
}

/** 与 app/utils/jpWordCards.ts cleanWordSurface 保持一致 */
function cleanSurface(input) {
  return normalize(input).replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "");
}

/** 与 app/utils/jpTtsText.ts / jpPitchAccent.ts 保持一致的词卡键 */
function accentKey(surface, reading) {
  return `${encodeURIComponent(surface)}|${encodeURIComponent(reading)}`;
}

/** 与 app/utils/jpPitchAccent.ts splitMoras 保持一致 */
function splitMoras(kana) {
  const SMALL = new Set("ぁぃぅぇぉゃゅょゎゕゖァィゥェォャュョヮヵヶ");
  const out = [];
  for (const ch of String(kana || "").normalize("NFKC")) {
    if (ch === "ー" || ch === "ｰ") { out.push(ch); continue; }
    if (SMALL.has(ch) && out.length > 0) {
      out[out.length - 1] += ch;
    } else {
      out.push(ch);
    }
  }
  return out;
}

async function loadSource() {
  const envPath = process.env.KANJIUM_ACCENTS;
  const candidates = [envPath, DEFAULT_CACHE].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      console.log(`[accent] 读取本地源: ${p}`);
      return fs.readFileSync(p, "utf8");
    }
  }
  console.log("[accent] 本地无缓存，尝试下载 Kanjium accents.txt …");
  let lastErr;
  for (const url of SOURCE_URLS) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "jplingo-build/1.0" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      fs.mkdirSync(path.dirname(DEFAULT_CACHE), { recursive: true });
      fs.writeFileSync(DEFAULT_CACHE, text, "utf8");
      console.log(`[accent] 已下载: ${url}`);
      return text;
    } catch (err) {
      lastErr = err;
      console.warn(`[accent] 下载失败 ${url}: ${err.message}`);
    }
  }
  throw new Error(`拿不到 Kanjium accents.txt：${lastErr?.message || "未知错误"}。请把文件放到 ${DEFAULT_CACHE} 或设置 KANJIUM_ACCENTS`);
}

function parseAccents(raw, moraCount) {
  const vals = String(raw || "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= moraCount);
  return [...new Set(vals)].sort((a, b) => a - b);
}

(async () => {
  const words = JSON.parse(fs.readFileSync(WORDS, "utf8")).words || [];
  const source = await loadSource();

  // (1) Kanjium 原表：按 (汉字, 假名) 聚合
  const exact = new Map();          // key → Set<accent>
  const kanjiReadings = new Map();  // 汉字 → Map<假名, Set<accent>>
  let sourceRows = 0;
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const kanji = normalize(parts[0]);
    const kana = normalize(parts[1]);
    if (!kanji || !kana) continue;
    sourceRows++;
    const moraCount = splitMoras(kana).length;
    const accents = parseAccents(parts[2], moraCount);
    if (!accents.length) continue;
    if (!exact.has(accentKey(kanji, kana))) exact.set(accentKey(kanji, kana), new Set());
    const set = exact.get(accentKey(kanji, kana));
    accents.forEach((a) => set.add(a));
    if (!kanjiReadings.has(kanji)) kanjiReadings.set(kanji, new Map());
    const byKana = kanjiReadings.get(kanji);
    if (!byKana.has(kana)) byKana.set(kana, new Set());
    accents.forEach((a) => byKana.get(kana).add(a));
  }

  // (2) jplingo 词卡去重（surface + reading）
  const cards = new Map(); // cardKey → { surface, reading }
  for (const row of words) {
    const surface = cleanSurface(row.kanji || row.kana || "");
    const reading = normalize(row.kana) || surface;
    if (!surface || !reading) continue;
    cards.set(accentKey(surface, reading), { surface, reading });
  }

  // (3) 匹配
  const kanaReadings = new Set([...exact.keys()].map((k) => k.split("|")[1]));
  const entries = {};
  const stats = { cards: cards.size, exact: 0, kanjiUnique: 0, skippedAmbiguous: 0, missing: 0 };
  for (const [key, { surface, reading }] of cards) {
    const moraCount = splitMoras(reading).length;
    let accents = null;
    const exactSet = exact.get(accentKey(surface, reading));
    if (exactSet && exactSet.size) {
      accents = [...exactSet];
      stats.exact++;
    } else {
      const byKana = kanjiReadings.get(surface);
      // 只有「唯一读音」才敢用汉字兜底；多读音/多音调歧义直接跳过
      if (byKana && byKana.size === 1) {
        const only = [...byKana.values()][0];
        if (only.size >= 1) {
          accents = [...only];
          stats.kanjiUnique++;
        }
      }
      if (!accents) {
        const kanaOnlyExists = kanaReadings.has(encodeURIComponent(reading));
        if (kanaOnlyExists) stats.skippedAmbiguous++;
        else stats.missing++;
      }
    }
    if (!accents) continue;
    accents = accents
      .map((a) => Number(a))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= moraCount);
    if (!accents.length) { stats.missing++; continue; }
    entries[key] = [...new Set(accents)].sort((a, b) => a - b);
  }

  const out = {
    version: 1,
    source: {
      name: "Kanjium",
      url: "https://github.com/mifunetoshiro/kanjium",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      rawRows: sourceRows,
    },
    stats,
    entries,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out) + "\n", "utf8");
  fs.mkdirSync(path.dirname(LICENSE_OUT), { recursive: true });
  fs.writeFileSync(
    LICENSE_OUT,
    [
      "Kanjium pitch accent data (filtered subset)",
      "",
      "Source: https://github.com/mifunetoshiro/kanjium",
      "File: data/source_files/raw/accents.txt",
      "License: CC BY-SA 4.0 — https://creativecommons.org/licenses/by-sa/4.0/",
      "",
      "Changes made for jplingo:",
      "- matched the accents to jplingo's own word list (kanji + kana);",
      "- dropped unmatched/ambiguous entries;",
      "- reformatted as public/dict/word-accents.json.",
      "The derived data is distributed under CC BY-SA 4.0 as well.",
      "",
    ].join("\n"),
    "utf8",
  );

  const coverage = ((stats.exact + stats.kanjiUnique) / stats.cards) * 100;
  console.log(`[accent] 课程词卡 ${stats.cards} 张 → 写入 ${Object.keys(entries).length} 条（${coverage.toFixed(1)}%）`);
  console.log(`[accent] 精确匹配 ${stats.exact}，汉字唯一读音兜底 ${stats.kanjiUnique}，跳过歧义 ${stats.skippedAmbiguous}，缺失 ${stats.missing}`);
  console.log(`[accent] 输出 ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB)`);
  console.log(`[accent] 授权说明 ${LICENSE_OUT}`);
})().catch((err) => {
  console.error("[accent] 构建失败：", err);
  process.exit(1);
});
