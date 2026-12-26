// 综合词典（第 7 个 level：jp-jmdict）——把 JMdict 常用词里「不在 JLPT 表内」的词并入 public/dict/words.json
//
// 数据源：richardkuo2002/yomi-dictionary-data（CC BY-SA 4.0；JMdict by EDRDG）
//   https://github.com/richardkuo2002/yomi-dictionary-data
//   entries.json       16,503 条 { id, writings[], readings[], kanaOnly, commonClass, senses:[{pos,en}] }
//   translations.json  16,458 条 { i, z:[繁体中文义项], s:例句, r:振假名例句, t:例句译文 }
//
// 用法：node scripts/build-jmdict-zh.mjs            （在 build-jlpt-vocab.mjs 之后跑；它会重写 words.json）
//   - 首次运行下载上面两个 json 并缓存到 jplingo/.cache/yomi/
//   - 繁体 → 简体：opencc-js（临时装在 D:\my-project\.cache\tools；可用 OPENCC_TOOLS 覆盖）
//   - 与现有词（写法 + 读音）重复的跳过；没有中文释义的跳过
//
// 输出：public/dict/words.json
//   + levels 追加 { id:"jp-jmdict", label:"综合词典", title:"JMdict 常用词（JLPT 之外）" }
//   + words 追加 { level:"jp-jmdict", kanji, kana, meaning, pos, category }
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WORDS_FILE = path.join(ROOT, "public", "dict", "words.json");
const CACHE_DIR = path.join(ROOT, ".cache", "yomi");

const LEVEL_ID = "jp-jmdict";
const LEVEL = { id: LEVEL_ID, label: "综合词典", title: "JMdict 常用词（JLPT 之外）" };

const SRC = {
  entries: "https://raw.githubusercontent.com/richardkuo2002/yomi-dictionary-data/main/entries.json",
  translations: "https://raw.githubusercontent.com/richardkuo2002/yomi-dictionary-data/main/translations.json",
};
// GitHub raw 直连不稳 → 走 gh-proxy（可用 YOMI_PROXY="" 关掉）
const PROXY = process.env.YOMI_PROXY ?? "https://gh-proxy.com/";

function loadAsset(name) {
  const f = path.join(CACHE_DIR, `${name}.json`);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const url = PROXY + SRC[name];
  console.log(`下载 ${name}: ${url}`);
  throw new Error(
    `缺少缓存 ${f}。请先下载：\n  curl -L -o "${f}" "${url}"\n（或设置 YOMI_PROXY / 手动放到该路径）`,
  );
}

function loadOpenCC() {
  const toolsDir = process.env.OPENCC_TOOLS || "D:\\my-project\\.cache\\tools";
  const req = createRequire(path.join(toolsDir, "package.json"));
  const OpenCC = req("opencc-js");
  // from: 't'（繁体）→ to: 'cn'（大陆简体）
  return OpenCC.Converter({ from: "t", to: "cn" });
}

// JMdict 词性标签 → 更接近现有词库的短标签（未知标签原样保留）
const POS_LABEL = {
  n: "名",
  pn: "代",
  "n-suf": "名・接尾",
  "n-pref": "名・接頭",
  "adj-i": "イ形",
  "adj-na": "ナ形",
  "adj-no": "連体",
  "adj-f": "連体",
  "adj-t": "タル形",
  "adj-pn": "連体",
  adv: "副",
  "adv-to": "副",
  exp: "慣用",
  int: "感動",
  vs: "サ変",
  v1: "一段",
  vt: "他動",
  vi: "自動",
  vk: "カ変",
  "v-unspec": "動詞",
  suf: "接尾",
  pref: "接頭",
  conj: "接続",
  aux: "助動",
  "aux-v": "助動",
  "aux-adj": "助動",
  num: "数",
  ctr: "助数",
  prt: "助詞",
  cop: "助動",
};

function labelFor(tag) {
  if (POS_LABEL[tag]) return POS_LABEL[tag];
  // v5r / v5k / v5s / v5aru 等 → 五段
  if (/^v5/.test(tag)) return "五段";
  // v1-s / v1-k 等一段变体
  if (/^v1/.test(tag)) return "一段";
  if (/^adj-/.test(tag)) return "形容詞";
  if (/^adv/.test(tag)) return "副";
  return tag;
}

function categoryOf(pos) {
  if (pos.some((p) => /^v/.test(p) || p === "vs")) return "动词";
  if (pos.some((p) => /^adj-/.test(p))) return "形容词";
  if (pos.some((p) => /^adv/.test(p))) return "副词";
  if (pos.some((p) => ["n", "pn", "n-suf", "n-pref"].includes(p))) return "名词";
  return "其他";
}

// 片假名（含全角/半角拉丁字母、数字、长音符）写法的词 → 外来语（2026-12-26 用户定）
function isKatakanaWord(surface) {
  const s = String(surface || "").normalize("NFKC");
  return /[\u30A0-\u30FF]/.test(s) && /^[\u30A0-\u30FF\u30FCA-Za-z0-9]+$/.test(s);
}

const toSimp = loadOpenCC();
const entries = loadAsset("entries");
const translations = loadAsset("translations");
const trMap = new Map(translations.map((t) => [t.i, t]));

const dict = JSON.parse(fs.readFileSync(WORDS_FILE, "utf8"));
if (!Array.isArray(dict.levels) || !Array.isArray(dict.words)) {
  throw new Error("words.json 结构不对（缺 levels / words）");
}
const before = dict.words.length;

// 幂等：重复跑时先移除旧的 jp-jmdict 行再重建
dict.words = dict.words.filter((w) => w.level !== LEVEL_ID);
// 分类列表里要有「外来语」（单独跑这个脚本时也保证，顺序放在「其他」前）
if (!dict.categories.includes("外来语")) {
  const i = dict.categories.indexOf("其他");
  if (i >= 0) dict.categories.splice(i, 0, "外来语");
  else dict.categories.push("外来语");
}
dict.levels = dict.levels.filter((l) => l.id !== LEVEL_ID);
dict.levels.push(LEVEL);
const seen = new Set(dict.words.map((w) => `${w.kanji}\u0000${w.kana}`));

let added = 0;
let skippedDup = 0;
let skippedNoZh = 0;
let skippedBad = 0;
const catCount = {};
for (const e of entries) {
  // kanaOnly 的词条 writings 为空 → 写法就用读音本身（现有词库的假名词也是 kanji === kana）
  const r = (e.readings || [])[0] || "";
  const k = (e.writings || [])[0] || r;
  if (!k || !r) { skippedBad++; continue; }
  const t = trMap.get(e.id);
  const z = t && Array.isArray(t.z) ? t.z.filter((s) => typeof s === "string" && s.trim()) : [];
  if (!z.length) { skippedNoZh++; continue; }
  if (seen.has(`${k}\u0000${r}`)) { skippedDup++; continue; }
  seen.add(`${k}\u0000${r}`);

  const posRaw = (e.senses && e.senses[0] && e.senses[0].pos) || [];
  const posLabels = [...new Set(posRaw.map(labelFor))].join("・");
  const category = isKatakanaWord(k) ? "外来语" : categoryOf(posRaw);
  catCount[category] = (catCount[category] || 0) + 1;

  dict.words.push({
    level: LEVEL_ID,
    kanji: k,
    kana: r,
    meaning: toSimp(z.join("；")),
    pos: posLabels,
    category,
  });
  added++;
}

fs.writeFileSync(WORDS_FILE, JSON.stringify(dict, null, 2), "utf8");
console.log(`综合词典并入完成：+${added} 词（原 ${before} → ${dict.words.length}）`);
console.log(`  跳过：重复 ${skippedDup} · 无中文 ${skippedNoZh} · 缺写法/读音 ${skippedBad}`);
console.log("  分类：", catCount);
console.log(`  输出：${WORDS_FILE}`);
