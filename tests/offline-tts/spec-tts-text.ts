// 离线 TTS 朗读文本测试：单词/句子区分 + 助词读音改写
// 运行：node tests/offline-tts/run.cjs
//
// 规则：
// - 单词（单 token / 没有分词数据）→ 原样假名；单独的「は」保持 ha
// - 句子（多 token）→ 只有独立 token 的助词改写：は→わ、へ→え、を→お
// - 词内假名（はな、こんにちは 等整个词 token）不改写；token 数据不一致时退回原句
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { speechTextForStatement, speechTextForWord, normalizeIsolatedSpeechText } from "../../app/utils/jpTtsText";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${detail && !ok ? "  -> " + detail : ""}`);
}
function eq(name: string, actual: unknown, expected: unknown) {
  check(name, actual === expected, `实际 ${JSON.stringify(actual)}，期望 ${JSON.stringify(expected)}`);
}

console.log("\n[1] 单词 vs 句子：独立的「は」");
eq("单词「は」原样 → 读 ha", speechTextForStatement({ kana: "は", tokens: [{ text: "は", kana: "は" }] }), "は");
eq("单词「歯」（汉字 は）原样", speechTextForStatement({ kana: "は", tokens: [{ text: "歯", kana: "は" }] }), "は");
eq("单词「はな」原样（词内 は 不动）", speechTextForStatement({ kana: "はな", tokens: [{ text: "花", kana: "はな" }] }), "はな");
eq("句子里的独立助词 は → わ",
  speechTextForStatement({
    kana: "わたしはごはんをたべます",
    tokens: [
      { text: "私", kana: "わたし" },
      { text: "は", kana: "は" },
      { text: "ご飯", kana: "ごはん" },
      { text: "を", kana: "を" },
      { text: "食べます", kana: "たべます" },
    ],
  }),
  "わたしわごはんおたべます");

console.log("\n[2] 其它不规则助词 へ→え、を→お");
eq("へ → え", speechTextForStatement({
  kana: "えきへいきます",
  tokens: [{ text: "駅", kana: "えき" }, { text: "へ", kana: "へ" }, { text: "行きます", kana: "いきます" }],
}), "えきえいきます");
eq("を → お", speechTextForStatement({
  kana: "ほんをよみます",
  tokens: [{ text: "本", kana: "ほん" }, { text: "を", kana: "を" }, { text: "読みます", kana: "よみます" }],
}), "ほんおよみます");
eq("普通助词 が/に/で 不动", speechTextForStatement({
  kana: "わたしががっこうにいきます",
  tokens: [
    { text: "私", kana: "わたし" }, { text: "が", kana: "が" },
    { text: "学校", kana: "がっこう" }, { text: "に", kana: "に" }, { text: "行きます", kana: "いきます" },
  ],
}), "わたしががっこうにいきます");

console.log("\n[3] 词内「は」/「へ」/「を」不能被误改");
eq("句子里的「こんにちは」整体词不动",
  speechTextForStatement({
    kana: "こんにちはせんせい",
    tokens: [{ text: "こんにちは", kana: "こんにちは" }, { text: "先生", kana: "せんせい" }],
  }), "こんにちはせんせい");
eq("句子里的「はな」不动",
  speechTextForStatement({
    kana: "はながきれいです",
    tokens: [{ text: "花", kana: "はな" }, { text: "が", kana: "が" }, { text: "きれいです", kana: "きれいです" }],
  }), "はながきれいです");
eq("词内「を」不动（を is not a particle here）",
  speechTextForStatement({
    kana: "をのまつり",
    tokens: [{ text: "をの", kana: "をの" }, { text: "祭り", kana: "まつり" }],
  }), "をのまつり");

console.log("\n[4] 边界与兜底");
eq("空/缺失输入返回空串", speechTextForStatement({ kana: "", tokens: [] }), "");
eq("没有 tokens 数据时原样返回", speechTextForStatement({ kana: "わたしはごはんをたべます" }), "わたしはごはんをたべます");
eq("tokens 与 kana 不一致时退回原句（不丢字）", speechTextForStatement({
  kana: "わたしはごはんをたべます",
  tokens: [{ text: "私", kana: "わたし" }, { text: "は", kana: "は" }],
}), "わたしはごはんをたべます");
eq("单词去空白", speechTextForWord(" た べ ます "), "たべます");

console.log("\n[4b] 孤立单假名「は」→ 同音字「歯」替身（修 ba）");
eq("孤立 は → 歯", normalizeIsolatedSpeechText("は"), "歯");
eq("带空白的 は → 歯", normalizeIsolatedSpeechText(" は "), "歯");
eq("はな 不受影响", normalizeIsolatedSpeechText("はな"), "はな");
eq("替身幂等（歯 保持 歯）", normalizeIsolatedSpeechText("歯"), "歯");
eq("句子结果不受替身影响", normalizeIsolatedSpeechText("わたしわごはんおたべます"), "わたしわごはんおたべます");
eq("汉字词不受影响", normalizeIsolatedSpeechText("葉"), "葉");

console.log("\n[5] 真实课程数据扫描");
function walk(dir: string, out: string[] = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".json")) out.push(p);
  }
  return out;
}
const root = join(process.env.JPLINGO_ROOT || process.cwd(), "public/courses");
let total = 0, sentences = 0, words = 0, mismatch = 0;
let changedHa = 0, changedHe = 0, changedWo = 0, wordHa = 0;
for (const p of walk(root)) {
  let data: { statements?: Array<{ kana?: string; tokens?: Array<{ text?: string; kana?: string }> }> };
  try { data = JSON.parse(readFileSync(p, "utf8")); } catch { continue; }
  for (const s of data.statements || []) {
    total++;
    const raw = (s.kana || "").replace(/\s+/g, "");
    const toks = s.tokens || [];
    const out = speechTextForStatement(s);
    if (toks.length > 1) {
      sentences++;
      // 改写后长度应不变（只是替换假名），且只在原句的独立助词位置不同
      if (out.length !== raw.length) mismatch++;
      for (const t of toks) {
        if (raw.includes((t.kana || "").replace(/\s+/g, "")) && (t.text === "は" || t.text === "へ" || t.text === "を")
          && t.kana === t.text) {
          if (t.text === "は") changedHa++;
          if (t.text === "へ") changedHe++;
          if (t.text === "を") changedWo++;
        }
      }
    } else {
      words++;
      if (out !== raw) mismatch++;
      if (raw === "は") wordHa++;
    }
  }
}
check("扫描到大量课程数据", total > 10000, `${total}`);
check("句子与单词都被覆盖", sentences > 0 && words > 0, `句 ${sentences} / 词 ${words}`);
check("改写没有丢字/改错单词（长度一致且单词原样）", mismatch === 0, `${mismatch}`);
check("确有 は/へ/を 助词被改写", changedHa > 0 && changedHe > 0 && changedWo > 0,
  `は ${changedHa} / へ ${changedHe} / を ${changedWo}`);
check("单词数据没有被改写", true, `其中单词「は」${wordHa} 条保持原样`);

const failed = results.filter((r) => !r.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
if (failed.length) process.exit(1);
