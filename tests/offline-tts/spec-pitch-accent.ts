// 高低音（アクセント）纯函数与数据测试
// 运行：node tests/offline-tts/run.cjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  accentCircled,
  accentLookupKey,
  accentToHigh,
  accentType,
  buildPitchPatterns,
  lookupPitchAccents,
  splitMoras,
  type PitchAccentFile,
} from "../../app/utils/jpPitchAccent";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${!ok && detail ? "  -> " + detail : ""}`);
}
function eq(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `实际 ${a}，期望 ${e}`);
}

console.log("\n[1] 拍（mora）拆分");
eq("きょう → きょ + う（2 拍）", splitMoras("きょう"), ["きょ", "う"]);
eq("がっこう → が + っ + こ + う（4 拍）", splitMoras("がっこう"), ["が", "っ", "こ", "う"]);
eq("ちょっと → ちょ + っ + と（3 拍）", splitMoras("ちょっと"), ["ちょ", "っ", "と"]);
eq("コーヒー → コ + ー + ヒ + ー（4 拍）", splitMoras("コーヒー"), ["コ", "ー", "ヒ", "ー"]);
eq("しゃしん → しゃ + し + ん（3 拍）", splitMoras("しゃしん"), ["しゃ", "し", "ん"]);

console.log("\n[2] アクセント型 → 每拍高低");
eq("平板 ⓪（はな 2 拍）→ 低 高，助词高", accentToHigh(0, 2), [false, true]);
eq("头高 ①（はし 2 拍）→ 高 低", accentToHigh(1, 2), [true, false]);
eq("中高 ②（たべる 3 拍）→ 低 高 低", accentToHigh(2, 3), [false, true, false]);
eq("尾高 ②（はな 2 拍）→ 低 高", accentToHigh(2, 2), [false, true]);
eq("平板 ⓪（がっこう 4 拍）→ 低 高 高 高", accentToHigh(0, 4), [false, true, true, true]);
eq("头高 ①（あめ 2 拍）→ 高 低", accentToHigh(1, 2), [true, false]);
eq("中高 ④（あたらしい 5 拍）→ 低 高 高 高 低", accentToHigh(4, 5), [false, true, true, true, false]);
eq("类型：0＝heiban", accentType(0, 2), "heiban");
eq("类型：1＝atamadaka", accentType(1, 2), "atamadaka");
eq("类型：2（3 拍）＝nakadaka", accentType(2, 3), "nakadaka");
eq("类型：2（2 拍）＝odaka", accentType(2, 2), "odaka");
eq("圈码：0/1/2", [accentCircled(0), accentCircled(1), accentCircled(2)], ["⓪", "①", "②"]);

console.log("\n[3] 高低音图案（含后续助词「が」）");
const hashi = buildPitchPatterns("はし", [0, 1, 2]);
eq("はし 三种读法数量", hashi.length, 3);
eq("はし ⓪ 平板 → は低し高，助词高", {
  label: hashi[0].typeLabel,
  high: hashi[0].moras.map((m) => m.high),
  particle: hashi[0].particleHigh,
}, { label: "平板型", high: [false, true], particle: true });
eq("はし ① 头高 → は高し低，助词低", {
  label: hashi[1].typeLabel,
  high: hashi[1].moras.map((m) => m.high),
  particle: hashi[1].particleHigh,
}, { label: "头高型", high: [true, false], particle: false });
eq("はし ② 尾高 → は低し高，助词低（和平板只差助词）", {
  label: hashi[2].typeLabel,
  high: hashi[2].moras.map((m) => m.high),
  particle: hashi[2].particleHigh,
}, { label: "尾高型", high: [false, true], particle: false });
check("非法 accent 被过滤（负数/超拍数/非整数）",
  buildPitchPatterns("はな", [-1, 3, 1.5] as number[]).length === 0);
eq("没有音调数据 → 空数组", buildPitchPatterns("はな", []), []);

console.log("\n[4] 真实词库数据");
const filePath = join(process.env.JPLINGO_ROOT || process.cwd(), "public/dict/word-accents.json");
let table: PitchAccentFile | null = null;
try {
  table = JSON.parse(readFileSync(filePath, "utf8")) as PitchAccentFile;
  check("word-accents.json 存在且可解析", !!table);
} catch (err) {
  check("word-accents.json 存在且可解析", false, String(err));
}

if (table) {
  check("数据源为 Kanjium / CC BY-SA 4.0",
    table.source?.name === "Kanjium" && table.source?.license === "CC BY-SA 4.0",
    JSON.stringify(table.source));
  check("覆盖足够多词条", Object.keys(table.entries).length > 8000,
    `${Object.keys(table.entries).length}`);
  const cases: Array<[string, string, number]> = [
    ["橋", "はし", 2],
    ["箸", "はし", 1],
    ["花", "はな", 2],
    ["雨", "あめ", 1],
    ["飴", "あめ", 0],
    ["学校", "がっこう", 0],
    ["食べる", "たべる", 2],
    ["新しい", "あたらしい", 4],
  ];
  for (const [surface, reading, expected] of cases) {
    const got = lookupPitchAccents(table, surface, reading);
    check(`${surface}(${reading}) 包含音调 ${expected}`, got.includes(expected), JSON.stringify(got));
  }
  eq("同音词不同音调不会混淆（橋=2 / 箸=1）",
    [lookupPitchAccents(table, "橋", "はし"), lookupPitchAccents(table, "箸", "はし")],
    [[2], [1]]);
  eq("误配 key 查不到", lookupPitchAccents(table, "橋", "はな"), []);
  eq("key 生成与数据一致", table.entries[accentLookupKey("橋", "はし")], [2]);

  // 全量合法性：每条 accents 都在 0..拍数 内
  let bad = 0;
  let multi = 0;
  for (const vals of Object.values(table.entries)) {
    if (Array.isArray(vals) && vals.length > 1) multi++;
  }
  for (const [key, vals] of Object.entries(table.entries)) {
    const reading = decodeURIComponent(key.split("|")[1] || "");
    const n = splitMoras(reading).length;
    if (!Array.isArray(vals) || !vals.length || vals.some((a) => !Number.isInteger(a) || a < 0 || a > n)) bad++;
  }
  eq("所有 accent 合法（0..拍数）", bad, 0);
  check("保留多音调读法", multi > 0, `${multi} 条多音调`);
  // 词卡与数据 key 对齐：每个 entry 都能解析回 surface/reading
  check("entries 样例含多音调", Object.values(table.entries).some((v) => v.length > 1));
}

const failed = results.filter((r) => !r.ok);
console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
if (failed.length) process.exit(1);
