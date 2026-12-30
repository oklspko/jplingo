// 热门日语教材「分课单词」→ 生成 jp-lingo 单词课程包（参考 jp-n5 单词课程的 statement 格式）
//
// 数据源（均为社区开源词表，见 docs/textbook-courses.md）：
//   · 新版标准日本语（初级上/下、中级上/下）  EatleNew/Japanese-learning → assets/source-json/word*.json
//   · 大家的日语（初级 1/2，1～50 课）       manesec-web/study-minna-no-nihongo-vocabulary-basic → vol/lesson_N.json
//   · 日语新起点（初级 上/下）               zhenyw/fresh_start_in_japanese_elementary_1 / _2 → *.txt (Anki 文本)
//
// 用法：TEXTBOOK_SRC=D:\my-project\.cache node scripts/build-textbook-courses.mjs
//   TEXTBOOK_SRC 下需要：e-word.json e-word1.json e-word2.json e-word3.json
//                        minna-zip/<repo>/vol/lesson_1..50.json
//                        fs1.txt fs2.txt
// 输出：TEXTBOOK_OUT（默认 <repo>/.cache/textbooks）→ 每个分册一个 payload JSON + manifest.json
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { toRomaji } from "wanakana";

const SRC = process.env.TEXTBOOK_SRC || path.join(process.cwd(), ".cache", "textbook-src");
const OUT = process.env.TEXTBOOK_OUT || path.join(process.cwd(), ".cache", "textbooks");
const req = createRequire("D:/my-project/.cache/tools/package.json");
const OpenCC = req("opencc-js");
const toSimp = OpenCC.Converter({ from: "t", to: "cn" });

const KATA = /[\u30A1-\u30F6]/g;
const kataToHira = (s) => s.replace(KATA, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const PITCH = /[\u2460-\u2473\u24EA\u2776-\u277F\u24EB-\u24F4\u32B1-\u32BF\u2070\u00B9\u00B2\u00B3]/g;

function cleanReading(raw) {
  let r = String(raw || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\[sound:[^\]]*\]/g, "")
    .replace(PITCH, "")
    .replace(/[（()）\[\]［］【】{}｛｝\s]/g, "");
  r = r.split(/[\/／]/)[0];
  r = kataToHira(r);
  r = r.replace(/[·・]/g, "");
  return r.trim();
}

function cleanText(raw) {
  return String(raw || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\[sound:[^\]]*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanMeaning(raw) {
  let m = cleanText(raw).replace(PITCH, "");
  m = m.replace(/^[：:、,.\-\s]+/, "").replace(/[；;]+$/, "").trim();
  return m;
}

function makeStatement(surface, kana, chinese, idx) {
  return {
    id: String(idx + 1).padStart(2, "0"),
    chinese,
    japanese: surface,
    kana,
    romaji: toRomaji(kana).toLowerCase(),
    tokens: [{ text: surface, kana }],
  };
}

function buildPack(def, lessons) {
  // lessons: [{ title, words: [{surface,kana,meaning}] }]
  const courses = {};
  const courseIds = [];
  const used = new Set();
  let order = 0;
  let totalWords = 0;
  for (const les of lessons) {
    const stmts = [];
    const seen = new Set();
    for (const w of les.words) {
      const surface = cleanText(w.surface);
      const kana = cleanReading(w.kana);
      const meaning = cleanMeaning(w.meaning);
      if (!surface || !kana || !meaning) continue;
      if (!/^[\u3041-\u3096\u30FC\u30FB]+$/.test(kana)) continue;
      const key = surface + "\u0000" + kana;
      if (seen.has(key)) continue;
      seen.add(key);
      stmts.push(makeStatement(surface, kana, meaning, stmts.length));
    }
    if (!stmts.length) continue;
    order++;
    let cid = `${def.packId}-${String(order).padStart(2, "0")}`;
    if (used.has(cid)) cid += "-b";
    used.add(cid);
    courses[`${def.packId}/${cid}`] = {
      id: cid,
      coursePackId: def.packId,
      title: les.title || `第 ${order} 课`,
      order,
      statements: stmts,
    };
    courseIds.push(cid);
    totalWords += stmts.length;
  }
  const pack = {
    id: def.packId,
    title: def.title,
    language: "ja",
    level: def.level || "",
    description: def.description || "",
    courses: courseIds,
  };
  return {
    meta: { ...def, courseCount: courseIds.length, statementCount: totalWords },
    payload: { coursePacks: [pack], courses },
  };
}

// ============ 1) 新版标准日本语（EatleNew） ============
function buildBiaori() {
  const defs = [
    { file: "e-word.json", packId: "biaori-chuxiang", title: "新标日 初级上 · 分课单词", book: "初级上", level: "初级", desc: "新版中日交流标准日本语 初级上 · 24 课 · 按课背单词（看中文写假名）" },
    { file: "e-word1.json", packId: "biaori-chuxia", title: "新标日 初级下 · 分课单词", book: "初级下", level: "初级", desc: "新版中日交流标准日本语 初级下 · 24 课 · 按课背单词" },
    { file: "e-word2.json", packId: "biaori-zhongshang", title: "新标日 中级上 · 分课单词", book: "中级上", level: "中级", desc: "新版中日交流标准日本语 中级上 · 16 课 · 按课背单词" },
    { file: "e-word3.json", packId: "biaori-zhongxia", title: "新标日 中级下 · 分课单词", book: "中级下", level: "中级", desc: "新版中日交流标准日本语 中级下 · 9 课 · 按课背单词" },
  ];
  const out = [];
  for (const d of defs) {
    const src = JSON.parse(fs.readFileSync(path.join(SRC, d.file), "utf8"));
    const lessons = src.map((les) => {
      const words = (les.data || []).map((row) => {
        let raw = cleanText(row[0]);
        let kana, surface;
        const m = raw.match(/^(.*?)[（(]([^（()）]+)[)）]\s*$/);
        if (m) { kana = m[1]; surface = m[2]; } else { kana = raw; surface = raw; }
        return { surface, kana, meaning: row[1] || "" };
      });
      return { title: les.title, words };
    });
    out.push(buildPack({ ...d, description: d.desc, source: "EatleNew/Japanese-learning (MIT)" }, lessons));
  }
  return out;
}

// ============ 2) 大家的日语（manesec） ============
function buildMinna() {
  const dirs = fs.readdirSync(path.join(SRC, "minna-zip"));
  const dir = path.join(SRC, "minna-zip", dirs[0], "vol");
  const defs = [
    { packId: "minna-shokyu-1", title: "大家的日语 初级 1 · 分课单词", from: 1, to: 25, level: "初级", desc: "大家的日语（みんなの日本語）初级 1 · 第 1–25 课 · 按课背单词" },
    { packId: "minna-shokyu-2", title: "大家的日语 初级 2 · 分课单词", from: 26, to: 50, level: "初级", desc: "大家的日语（みんなの日本語）初级 2 · 第 26–50 课 · 按课背单词" },
  ];
  const all = {};
  for (let i = 1; i <= 50; i++) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, `lesson_${i}.json`), "utf8"));
    const l = j[`lesson_${i}`];
    const words = [];
    for (const v of l.vols || []) {
      for (const d of v.drawing || []) {
        words.push({ surface: d.word, kana: d.reading, meaning: toSimp(String(d.meaning || "")) });
      }
    }
    all[i] = words;
  }
  const out = [];
  for (const d of defs) {
    const lessons = [];
    for (let i = d.from; i <= d.to; i++) lessons.push({ title: `第 ${i} 课`, words: all[i] || [] });
    out.push(buildPack({ ...d, description: d.desc, source: "manesec-web/study-minna-no-nihongo-vocabulary-basic (LGPL-2.1)" }, lessons));
  }
  return out;
}

// ============ 3) 日语新起点（zhenyw） ============
function parseFs(file) {
  const s = fs.readFileSync(path.join(SRC, file), "utf8").replace(/\r/g, "");
  const parts = s.split(/^SUBDECK[:：]\s*/m).slice(1);
  const lessons = [];
  for (const part of parts) {
    const lines = part.split(/\r?\n/);
    const title = lines[0].trim();
    // 用 "---" 分隔卡片（有些行尾带空格）
    const blocks = part.split(/\n---+\s*\n/);
    const words = [];
    for (const b of blocks) {
      const fm = b.match(/^FRONT[:：]\s*(.+)$/m);
      const bm = b.match(/^BACK[:：]\s*([\s\S]+)$/m);
      if (!fm || !bm) continue;
      let surface = cleanText(fm[1]).replace(/\s+/g, "").replace(PITCH, "");
      if (!surface) continue;
      let back = bm[1].replace(/\[sound:[^\]]*\]/g, "").replace(/<img[^>]*>/g, "");
      // 找 Back 里的括号读音：（いま①） / (めんどうくさい⑥/めんどくさい⑤)
      let kana = "";
      let rest = back;
      const pm = back.match(/[（(]([^（()）]+)[)）]/);
      if (pm && /^[\u3041-\u3096\u30A1-\u30F6\u30FC\u30FB\u2460-\u2473\u24EA\u2776-\u277F\/／·・\s]+$/.test(pm[1])) {
        kana = pm[1];
        rest = back.replace(pm[0], "");
      }
      // 没有括号读音：写法本身是假名词 → 读音 = 写法
      if (!kana && /^[\u3041-\u3096\u30A1-\u30F6\u30FC\u30FB]+$/.test(surface)) kana = surface;
      // 去掉 [い形] / ［名］ 这类词性块
      rest = rest.replace(/[［\[][^］\]]*[］\]]/g, "");
      rest = rest.replace(/<\/?[a-z][^>]*>/gi, "");
      const meaning = cleanMeaning(rest);
      words.push({ surface, kana, meaning });
    }
    lessons.push({ title, words });
  }
  return lessons;
}

function buildXinqidian() {
  const out = [];
  const defs = [
    { file: "fs1.txt", packId: "xinqidian-chushang", title: "日语新起点 初级上 · 分课单词", level: "初级", desc: "日语新起点 初级上 · 40 课 + 4 个专题 · 按课背单词" },
    { file: "fs2.txt", packId: "xinqidian-chuxia", title: "日语新起点 初级下 · 分课单词", level: "初级", desc: "日语新起点 初级下 · 按课背单词（含单元小测/补充）" },
  ];
  for (const d of defs) {
    const lessons = parseFs(d.file);
    out.push(buildPack({ ...d, description: d.desc, source: "zhenyw/fresh_start_in_japanese_elementary_1, _2" }, lessons));
  }
  return out;
}

function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const volumes = [...buildBiaori(), ...buildMinna(), ...buildXinqidian()];
  const manifest = [];
  for (const v of volumes) {
    const f = path.join(OUT, v.meta.packId + ".json");
    fs.writeFileSync(f, JSON.stringify({ meta: v.meta, payload: v.payload }), "utf8");
    const size = (fs.statSync(f).size / 1024).toFixed(0);
    console.log(`  ${v.meta.packId.padEnd(22)} ${String(v.meta.courseCount).padStart(3)} 课  ${String(v.meta.statementCount).padStart(5)} 词  ${size}KB  ${v.meta.title}`);
    manifest.push(v.meta);
  }
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1), "utf8");
  const totalC = manifest.reduce((a, b) => a + b.courseCount, 0);
  const totalW = manifest.reduce((a, b) => a + b.statementCount, 0);
  console.log(`  total: ${manifest.length} 册 / ${totalC} 课 / ${totalW} 词 → ${OUT}`);
}

main();
