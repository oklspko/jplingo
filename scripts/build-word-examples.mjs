#!/usr/bin/env node
/**
 * 从 Tatoeba 的日文/中文导出生成本地例句数据。
 *
 * 前置：先运行 scripts/fetch-tatoeba-exports.py 下载并解压 TSV（或传入已备好的缓存目录）。
 *
 * 用法：
 *   node scripts/build-word-examples.mjs --cache .cache/tatoeba --exported-at 2026-12-19
 *
 * 输出：public/dict/word-examples.json（按词卡 ID 关联，最多 2 条/卡；有中文译文的优先）。
 *
 * 说明：
 * - 通过 kuromoji 的 basic_form 匹配活用形，避免只靠字符串包含漏掉动词/形容词；
 * - 用 token 的读音复核词典读音，避免把同形异读的词挂到错误的词卡；
 * - 只使用下载导出，不请求 Tatoeba 搜索结果页；
 * - 句子的作者与许可证随数据保存。Tatoeba 文本为 CC BY 2.0 FR。
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import * as kuromoji from "@patdx/kuromoji";
import NodeDictionaryLoader from "@patdx/kuromoji/node";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

function argValue(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const cacheDir = path.resolve(argValue("--cache", path.join(os.tmpdir(), "jplingo-tatoeba-exports")));
const outFile = path.resolve(argValue("--out", path.join(ROOT, "public/dict/word-examples.json")));
const limitPerCard = Math.max(1, Number(argValue("--limit", "2")) || 2);
const exportedAt = argValue("--exported-at", "");

const JPN_TSV = path.join(cacheDir, "jpn_sentences_detailed.tsv");
const CMN_TSV = path.join(cacheDir, "cmn_sentences_detailed.tsv");
const LINKS_TSV = path.join(cacheDir, "jpn-cmn_links.tsv");
for (const file of [JPN_TSV, CMN_TSV, LINKS_TSV]) {
  if (!fs.existsSync(file)) {
    console.error(`缺少 Tatoeba 缓存文件：${file}`);
    console.error("先运行：python scripts/fetch-tatoeba-exports.py --out " + cacheDir);
    process.exit(1);
  }
}

// 复用应用里的纯归并逻辑，避免“生成脚本一份、页面另一份”漂移。
const cacheBuildDir = path.join(ROOT, "node_modules", ".cache");
fs.mkdirSync(cacheBuildDir, { recursive: true });
const cardsModuleFile = path.join(cacheBuildDir, "jplingo-word-cards-for-examples.mjs");
buildSync({
  entryPoints: [path.join(ROOT, "app/utils/jpWordCards.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: cardsModuleFile,
  logLevel: "silent",
});
let cardsModule;
try {
  cardsModule = await import(pathToFileURL(cardsModuleFile).href + `?t=${Date.now()}`);
} finally {
  fs.rmSync(cardsModuleFile, { force: true });
}

const { buildDictWordCards, normalizeDictText } = cardsModule;
const rawWords = JSON.parse(fs.readFileSync(path.join(ROOT, "public/dict/words.json"), "utf8"));
const cards = buildDictWordCards(rawWords.words || [], rawWords.levels || []);
const cardsById = new Map(cards.map((card) => [card.id, card]));
const cardsBySurface = new Map();
for (const card of cards) {
  if (!cardsBySurface.has(card.surface)) cardsBySurface.set(card.surface, []);
  cardsBySurface.get(card.surface).push(card);
}

function readTsv(file) {
  const map = new Map();
  const content = fs.readFileSync(file, "utf8");
  for (const line of content.split("\n")) {
    if (!line) continue;
    const parts = line.split("\t");
    if (parts.length < 4) continue;
    map.set(parts[0], { text: parts[2], author: parts[3] === "\\N" ? "" : parts[3] });
  }
  return map;
}

const jpnSentences = readTsv(JPN_TSV);
const cmnSentences = readTsv(CMN_TSV);
const links = new Map();
for (const line of fs.readFileSync(LINKS_TSV, "utf8").split("\n")) {
  if (!line) continue;
  const [jaId, zhId] = line.split("\t");
  if (!jaId || !zhId) continue;
  if (!links.has(jaId)) links.set(jaId, []);
  links.get(jaId).push(zhId);
}

const toHiragana = (s) =>
  String(s || "").replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
const hira = (s) => toHiragana(normalizeDictText(s)).replace(/\s+/g, "");

const tokenizer = await new kuromoji.TokenizerBuilder({
  loader: new NodeDictionaryLoader({
    dic_path: path.join(ROOT, "node_modules/@patdx/kuromoji/dict") + path.sep,
  }),
}).build();

const lemmaReadingCache = new Map();
function lemmaReadingOf(base) {
  if (lemmaReadingCache.has(base)) return lemmaReadingCache.get(base);
  let reading = "";
  try {
    reading = tokenizer
      .tokenize(base)
      .map((t) => toHiragana(normalizeDictText(t.reading || t.surface_form)))
      .join("");
  } catch {
    reading = "";
  }
  lemmaReadingCache.set(base, reading);
  return reading;
}

// 只为“择优”使用：多个中文译文时更偏向简体、完整的译文；不修改原文。
const TRADITIONAL_HINT =
  /[們這說國學為個來時會對嗎麼還車門問間東書見語長開關頭實與後從裡點兒兩邊進運動聽寫讀話讓給發現體]/g;
function traditionalHints(text) {
  return (text.match(TRADITIONAL_HINT) || []).length;
}

function scoreChinese(text) {
  const len = [...text].length;
  let score = Math.abs(len - 18) * 0.5 + traditionalHints(text) * 1.2;
  if (len < 4) score += 10;
  if (len > 48) score += (len - 48) * 1.5;
  if (!/[。！？!?…]$/.test(text)) score += 2;
  return score;
}

function chooseChinese(ids) {
  let best = null;
  let bestScore = Infinity;
  for (const id of ids) {
    const row = cmnSentences.get(String(id));
    if (!row) continue;
    const text = normalizeDictText(row.text);
    const len = [...text].length;
    if (!text || len < 2 || len > 70) continue;
    const score = scoreChinese(text);
    if (score < bestScore) {
      bestScore = score;
      best = { id: Number(id), text, author: row.author };
    }
  }
  return best;
}

function scoreCandidate(cand) {
  const jpLen = [...cand.japanese].length;
  let score = cand.chinese ? 0 : 1000;
  score += Math.abs(jpLen - 14) * 0.8;
  if (jpLen < 8) score += (8 - jpLen) * 5;
  if (jpLen > 32) score += (jpLen - 32) * 2.5;
  if (!/[。！？!?…]$/.test(cand.japanese)) score += 2;
  if (cand.chinese) {
    const zhLen = [...cand.chinese].length;
    score += Math.abs(zhLen - 18) * 0.5;
    score += traditionalHints(cand.chinese) * 1.2;
    if (!/[。！？!?…]$/.test(cand.chinese)) score += 2;
  } else {
    score += 6;
  }
  if (!cand.jaAuthor) score += 1;
  return score;
}

const KEEP_PER_CARD = 8;
const bestByCard = new Map();
function addCandidate(cardId, cand) {
  cand.score = scoreCandidate(cand);
  let list = bestByCard.get(cardId);
  if (!list) {
    bestByCard.set(cardId, [cand]);
    return;
  }
  if (list.some((item) => item.jaId === cand.jaId)) return;
  list.push(cand);
  list.sort((a, b) => a.score - b.score || a.jaId - b.jaId);
  if (list.length > KEEP_PER_CARD) list.length = KEEP_PER_CARD;
}

let usedJapanese = 0;
for (const [jaIdText, row] of jpnSentences) {
  const japanese = normalizeDictText(row.text);
  const jpLen = [...japanese].length;
  if (jpLen < 6 || jpLen > 45) continue;
  if (/https?:|<\/?[a-z]|\\n/i.test(japanese)) continue;

  const zhIds = links.get(jaIdText);
  const zh = zhIds ? chooseChinese(zhIds) : null;

  let tokens;
  try {
    tokens = tokenizer.tokenize(japanese);
  } catch {
    continue;
  }

  const seenCards = new Set();
  let cursor = 0;
  let matchedAny = false;
  for (const token of tokens) {
    const surface = token.surface_form;
    let start = japanese.indexOf(surface, cursor);
    if (start < 0) {
      cursor += surface.length;
      continue;
    }
    cursor = start + surface.length;
    if (["助詞", "助動詞", "記号"].includes(token.pos)) continue;

    const base = normalizeDictText(token.basic_form || token.surface_form);
    const surfaceCards = cardsBySurface.get(base);
    if (!surfaceCards) continue;
    const reading = lemmaReadingOf(base);
    if (!reading) continue;

    for (const card of surfaceCards) {
      if (seenCards.has(card.id)) continue;
      if (hira(card.reading) !== reading) continue;
      seenCards.add(card.id);
      matchedAny = true;
      addCandidate(card.id, {
        japanese,
        chinese: zh ? zh.text : null,
        match: surface,
        matchStart: start,
        jaId: Number(jaIdText),
        zhId: zh ? zh.id : null,
        jaAuthor: normalizeDictText(row.author),
        zhAuthor: zh ? normalizeDictText(zh.author) : "",
      });
    }
  }
  if (matchedAny) usedJapanese++;
}

const examples = {};
let cardsWithExamples = 0;
let bilingualCards = 0;
let totalExamples = 0;
for (const cardId of [...cardsById.keys()].sort()) {
  const sorted = (bestByCard.get(cardId) || []).slice().sort(
    (a, b) => a.score - b.score || a.jaId - b.jaId,
  );
  const picked = [];
  const seenJapanese = new Set();
  for (const item of sorted) {
    if (seenJapanese.has(item.japanese)) continue;
    seenJapanese.add(item.japanese);
    picked.push({
      japanese: item.japanese,
      chinese: item.chinese,
      match: item.match,
      matchStart: item.matchStart,
      jaId: item.jaId,
      zhId: item.zhId,
      jaAuthor: item.jaAuthor,
      zhAuthor: item.zhAuthor || null,
    });
    if (picked.length >= limitPerCard) break;
  }
  if (!picked.length) continue;
  examples[cardId] = picked;
  cardsWithExamples++;
  totalExamples += picked.length;
  if (picked.some((e) => e.chinese)) bilingualCards++;
}

const payload = {
  version: 1,
  source: {
    name: "Tatoeba",
    url: "https://tatoeba.org/",
    license: "CC BY 2.0 FR",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/fr/",
    ...(exportedAt ? { exportedAt } : {}),
  },
  examples,
};
fs.mkdirSync(path.dirname(outFile), { recursive: true });
const json = JSON.stringify(payload) + "\n";
fs.writeFileSync(outFile, json, "utf8");

const bytes = Buffer.byteLength(json);
console.log("Tatoeba cards:", cards.length, "sentences with a match:", usedJapanese);
console.log(
  "examples cards:",
  cardsWithExamples,
  "bilingual cards:",
  bilingualCards,
  "examples:",
  totalExamples,
);
console.log(`wrote ${outFile} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
if (bytes > 8 * 1024 * 1024) {
  console.warn("WARNING: output exceeds 8 MB; consider --limit 1 or a compacted schema.");
}
