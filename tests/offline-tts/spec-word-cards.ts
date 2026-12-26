// 词库三层卡片与 Tatoeba 例句数据测试
// 运行：node tests/offline-tts/run.cjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildDictWordCards,
  cardAudioText,
  cleanWordSurface,
  filterDictWordCards,
  splitExampleHighlight,
  wordCardId,
  type DictLevel,
  type DictWordCard,
  type DictWordExample,
  type DictWordExampleFile,
  type DictWordRow,
} from "../../app/utils/jpWordCards";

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

const root = process.env.JPLINGO_ROOT || process.cwd();
const wordsFile = JSON.parse(readFileSync(join(root, "public/dict/words.json"), "utf8")) as {
  levels: DictLevel[];
  categories: string[];
  words: DictWordRow[];
};
const cards = buildDictWordCards(wordsFile.words, wordsFile.levels);
const cardById = new Map(cards.map((card) => [card.id, card]));
const cardBySurface = (surface: string) => cards.find((card) => card.surface === surface);

function main() {
  console.log("\n[1] 清洗与稳定 ID");
  eq("飴[あめ] 清洗为 飴", cleanWordSurface("飴[あめ]"), "飴");
  eq("濡[ぬ]れる 清洗为 濡れる", cleanWordSurface("濡[ぬ]れる"), "濡れる");
  eq("茶 碗[わん] 清洗为 茶碗", cleanWordSurface("茶 碗[わん]"), "茶碗");
  eq("全角数字做 NFKC", cleanWordSurface("ＡＢＣ　１２３"), "ABC123");
  {
    const raw = cardAudioText("〜回", "〜回");
    eq("前导〜不进入发音文本", raw, "回");
    eq("正常读音不变", cardAudioText("ながめる", "眺める"), "ながめる");
  }
  {
    const id = wordCardId("飴", "あめ");
    eq("纯 JS base64url 与 Node 一致", id, "wc." + Buffer.from("飴\0あめ").toString("base64url"));
    eq("同键同 ID", wordCardId("飴", "あめ"), id);
    check("不同读音 ID 不同", wordCardId("生", "せい") !== wordCardId("生", "なま"));
  }

  console.log("\n[2] 清洗归并：真实 12,400 行 → 11,022 个词项");
  eq("卡片总数", cards.length, 24476);
  eq("卡片 ID 唯一", new Set(cards.map((c) => c.id)).size, cards.length);
  {
    const ame = cardBySurface("飴");
    check("飴[あめ] 不再作为独立写法出现", !!ame && !cards.some((c) => c.surface.includes("[")));
    eq("飴 的读音", ame?.reading, "あめ");
    eq("雨和飴是两张卡", cardBySurface("雨")?.id !== ame?.id, true);
    const taberu = cardBySurface("食べる");
    const tabemasu = cardBySurface("食べます");
    eq("食べる和食べます不强行合并", taberu?.id !== tabemasu?.id, true);
    if (taberu && tabemasu) {
      eq("两者都是动词", [taberu.category, tabemasu.category], ["动词", "动词"]);
    }
  }
  {
    const kirei = cardBySurface("きれい");
    check("きれい存在", !!kirei);
    eq("纯假名 showReading=false", kirei?.showReading, false);
    eq("纯假名 surface===reading", kirei?.surface === kirei?.reading, true);
    eq("纯假名不重复", kirei?.reading, "きれい");
  }
  {
    const okii = cardBySurface("多い");
    check("多い存在", !!okii);
    eq("多い 合并等级", okii?.levelIds.slice().sort(), ["jp-gaokao", "jp-n5"].sort());
    eq("多い 等级标签包含高考日语与 N5", okii?.levelLabels.slice().sort(), ["N5", "高考日语"].sort());
    eq("多い 合并两条释义", okii?.meanings, ["多、许多", "多的"]);
    eq("多い 合并明细词性", okii?.pos, ["イ形"]);
    eq("多い 只有一个卡片对象", cards.filter((c) => c.surface === "多い" && c.reading === "おおい").length, 1);
  }

  console.log("\n[3] 卡片字段与三层读取约定");
  {
    const okii = cardBySurface("多い") as DictWordCard;
    eq("L1 用 surface", okii.surface, "多い");
    eq("L1 用首条释义", okii.meanings[0], "多、许多");
    eq("L2 可以读读音", okii.reading, "おおい");
    eq("L2 可读分类", okii.category, "形容词");
    eq("L3 可读全部释义", okii.meanings.length, 2);
    eq("L3 可读全部等级", okii.levelIds.length, 2);
    eq("L3 可读明细词性", okii.pos[0], "イ形");
    eq("L1/L2/L3 共用同一个对象 key", okii.id, cardById.get(okii.id)?.id);
  }
  {
    const af = cardBySurface("〜回") as DictWordCard;
    check("〜回 卡片存在", !!af);
    eq("〜回 保留前导波浪线", af?.surface, "〜回");
    eq("〜回 isAffix", af?.isAffix, true);
    eq("〜回 audioText 去掉前导波浪线", af?.audioText, "かい");
  }
  {
    const noPos = cards.find((card) => card.pos.length === 0);
    check("存在没有明细词性的卡片（高考）", !!noPos, "没有找到 pos 为空的卡片");
    eq("无 pos 时分类仍可展示", typeof noPos?.category, "string");
  }

  console.log("\n[4] 搜索、等级/词性筛选按卡片语义");
  {
    const bySecondMeaning = filterDictWordCards(cards, { query: "多的" });
    check("搜索能命中次要释义（多い）", bySecondMeaning.some((c) => c.surface === "多い"));
    const byN5 = filterDictWordCards(cards, { levelId: "jp-n5" });
    check("筛 N5 能命中多等级卡（多い）", byN5.some((c) => c.surface === "多い"));
    const byGaokao = filterDictWordCards(cards, { levelId: "jp-gaokao" });
    check("筛高考能命中多等级卡（多い）", byGaokao.some((c) => c.surface === "多い"));
    eq("按等级筛出的数量等于按卡片 levelIds 统计", byN5.length, cards.filter((c) => c.levelIds.includes("jp-n5")).length);
    const byCategory = filterDictWordCards(cards, { category: "形容词" });
    check("按词性筛选命中形容词", byCategory.length > 0 && byCategory.every((c) => c.categories.includes("形容词")));
    eq("空查询返回结果数与卡片数一致", filterDictWordCards(cards, {}).length, cards.length);
    const byRaw = filterDictWordCards(cards, { query: "飴" });
    check("按写法搜索命中卡片（原始写法已清洗，数据里不再有 [假名]）", byRaw.some((c) => c.surface === "飴"));
  }

  console.log("\n[5] Tatoeba 例句数据");
  const examplesFile = JSON.parse(
    readFileSync(join(root, "public/dict/word-examples.json"), "utf8"),
  ) as DictWordExampleFile;
  const exampleEntries = Object.entries(examplesFile.examples);
  eq("数据版本", examplesFile.version, 1);
  eq("例句来源", examplesFile.source.name, "Tatoeba");
  eq("来源许可", examplesFile.source.license, "CC BY 2.0 FR");
  check("来源链接存在", /^https:/.test(examplesFile.source.url));
  check("许可链接存在", /^https:/.test(examplesFile.source.licenseUrl));
  check("覆盖至少 7,000 个词项", exampleEntries.length >= 7000, `实际 ${exampleEntries.length}`);

  let unknownCard = "";
  let tooMany = "";
  let badHighlight = "";
  let badAuthor = "";
  let badChinese = "";
  let noExamplesWithChinese: string[] = [];
  let exampleCount = 0;
  for (const [cardId, examples] of exampleEntries) {
    if (!cardById.has(cardId)) {
      unknownCard ||= cardId;
      continue;
    }
    if (examples.length > 2) tooMany ||= cardId;
    if (examples.some((e) => typeof e.chinese === "string" && e.chinese.length > 0)) {
      // 有中文译文
    } else {
      noExamplesWithChinese.push(cardId);
    }
    for (const e of examples) {
      exampleCount++;
      const slice = e.japanese.slice(e.matchStart, e.matchStart + e.match.length);
      if (slice !== e.match) badHighlight ||= `${cardId}:${e.jaId}`;
      if (typeof e.jaAuthor !== "string") badAuthor ||= `${cardId}:${e.jaId}`;
      if (e.chinese !== null && (typeof e.chinese !== "string" || !e.chinese.trim())) {
        badChinese ||= `${cardId}:${e.jaId}`;
      }
      if (
        (e.zhId === null) !== (e.chinese === null) ||
        (e.zhId !== null && typeof e.zhId !== "number")
      ) {
        badChinese ||= `${cardId}:${e.jaId}`;
      }
    }
  }
  check("例句只关联存在的卡片 ID", !unknownCard, unknownCard);
  check("每张卡最多 2 条例句", !tooMany, tooMany);
  check("每条例句的 matchStart 与日文原文一致", !badHighlight, badHighlight);
  check("每条例句都有作者字段（可为空）", !badAuthor, badAuthor);
  check("中文译文与 zhId 成对一致", !badChinese, badChinese);
  check("存在大量带中文译文的例句", noExamplesWithChinese.length < exampleEntries.length - 1000, `无中文 ${noExamplesWithChinese.length}/${exampleEntries.length}`);
  check("至少生成 10,000 条例句", exampleCount >= 10000, `实际 ${exampleCount}`);

  const okiiExamples = (examplesFile.examples[cardBySurface("多い")?.id || ""] || []) as DictWordExample[];
  check("多い 有例句", okiiExamples.length > 0);
  check("多い 至少一条带中文译文", okiiExamples.some((e) => !!e.chinese));
  {
    const first = okiiExamples[0];
    check("例句包含与卡片匹配的表面形式", !!first && first.japanese.includes(first.match));
    const segs = first ? splitExampleHighlight(first) : [];
    eq("高亮分段拼回原句", segs.map((s) => s.text).join(""), first?.japanese);
    check("高亮分段至少有一段 hit", segs.some((s) => s.hit));
  }
  check("たっぷり 有无译文例句", (examplesFile.examples[cardBySurface("たっぷり")?.id || ""] || []).length > 0);

  console.log("\n[6] 无记忆/复习字段（只做展示）");
  {
    const keys = Object.keys(cards[0] || {});
    check("卡片没有 due/srs/mastery 等调度字段", !keys.some((k) => /srs|due|master|review|schedule/i.test(k)), keys.join(","));
    check("例句没有测验/记忆字段", !Object.keys(okiiExamples[0] || {}).some((k) => /srs|due|master|review/i.test(k)));
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail ?? ""}`);
    process.exit(1);
  }
}

main();
