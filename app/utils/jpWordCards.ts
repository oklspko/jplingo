import { fuzzyFilter } from "./jpFuzzy";

/**
 * 词库三层卡片的纯数据工具（无 Vue、DOM、存储依赖）。
 *
 * 三层共用一份 DictWordCard：
 *   列表层  只读 surface + meanings[0]
 *   功能层  再读 reading / levelLabels / category / pos / audioText
 *   卡片层  读全部 meanings、categories、pos、levelLabels
 *
 * 这里只做展示与搜索所需的清洗/归并，不包含任何记忆、复习或调度状态。
 */

export interface DictLevel {
  id: string;
  label: string;
  title?: string;
}

export interface DictWordRow {
  level: string;
  kanji: string;
  kana: string;
  meaning: string;
  pos: string;
  category: string;
}

export interface DictWordCard {
  id: string;
  surface: string;
  reading: string;
  showReading: boolean;
  audioText: string;
  meanings: string[];
  /** 卡片上只显示的第一个分类；完整分类见 categories */
  category: string;
  categories: string[];
  /** 明细词性（如 他動2、イ形），可能为空 */
  pos: string[];
  levelIds: string[];
  levelLabels: string[];
  isAffix: boolean;
  /** 清洗前的原始写法，仅用于搜索与排查 */
  rawKanji: string[];
}

export interface DictWordCardFilter {
  levelId?: string;
  category?: string;
  query?: string;
}

/** 来自 Tatoeba 的单条例句。chinese 为空表示该句在 Tatoeba 没有中文译文。 */
export interface DictWordExample {
  japanese: string;
  chinese: string | null;
  /** 与词条匹配的句中表面形式（可能是活用形） */
  match: string;
  /** match 在 japanese 中的起始字符位置 */
  matchStart: number;
  jaId: number;
  zhId: number | null;
  jaAuthor: string;
  zhAuthor: string | null;
}

export interface DictWordExampleSource {
  name: string;
  url: string;
  license: string;
  licenseUrl: string;
  exportedAt?: string;
}

export interface DictWordExampleFile {
  version: number;
  source: DictWordExampleSource;
  examples: Record<string, DictWordExample[]>;
}

const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function utf8Base64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += BASE64URL[b0 >> 2];
    out += BASE64URL[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) {
      out += BASE64URL[((b1 & 0x0f) << 2) | (b2 >> 6)];
    }
    if (i + 2 < bytes.length) {
      out += BASE64URL[b2 & 0x3f];
    }
  }
  return out;
}

export function normalizeDictText(input: unknown): string {
  return String(input ?? "").normalize("NFKC").trim();
}

/**
 * 卡面展示写法：去掉词典里内嵌的 [假名] 注音括号，并合并留下的空白。
 * 例：飴[あめ] → 飴；濡[ぬ]れる → 濡れる；茶 碗[わん] → 茶碗。
 */
export function cleanWordSurface(input: unknown): string {
  return normalizeDictText(input)
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+/g, "");
}

/** 清洗后写法的展示读音：优先 kana，缺失时退回写法。 */
export function cardAudioText(reading: string, surface: string): string {
  const raw = (reading || surface || "").replace(/^[〜~]+/, "").trim();
  return raw || surface.replace(/^[〜~]+/, "").trim();
}

/**
 * 稳定卡片键：清洗后写法 + NUL + 读音 的 UTF-8 base64url。
 * 不能用数组下标、level 或原始行，否则跨词库同词会重复、未来数据重排会变 key。
 */
export function wordCardId(surface: string, reading: string): string {
  return `wc.${utf8Base64Url(`${surface}\u0000${reading}`)}`;
}

interface CardGroup {
  id: string;
  surface: string;
  reading: string;
  meanings: string[];
  categories: string[];
  pos: string[];
  levelIds: string[];
  rawKanji: string[];
  seenMeanings: Set<string>;
  seenCategories: Set<string>;
  seenPos: Set<string>;
  seenLevels: Set<string>;
  seenRaw: Set<string>;
}

function pushUnique(list: string[], seen: Set<string>, value: string): void {
  if (!value || seen.has(value)) return;
  seen.add(value);
  list.push(value);
}

/**
 * 把 words.json 的行归并成词卡：
 * - 展示写法先清洗，再和读音一起作为身份；
 * - 同写法同读音的行合并释义/等级/分类/明细词性（去重保序）；
 * - 不按读音或汉字粗合并，不做词形还原（食べる/食べます仍是两张卡）。
 */
export function buildDictWordCards(
  words: DictWordRow[],
  levels: DictLevel[],
): DictWordCard[] {
  const labelOf = new Map(levels.map((lv) => [lv.id, lv.label]));
  const groups = new Map<string, CardGroup>();

  for (const row of words) {
    const raw = normalizeDictText(row.kanji);
    const surface = cleanWordSurface(row.kanji);
    const reading = normalizeDictText(row.kana) || surface;
    if (!surface) continue;

    const id = wordCardId(surface, reading);
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        surface,
        reading,
        meanings: [],
        categories: [],
        pos: [],
        levelIds: [],
        rawKanji: [],
        seenMeanings: new Set(),
        seenCategories: new Set(),
        seenPos: new Set(),
        seenLevels: new Set(),
        seenRaw: new Set(),
      };
      groups.set(id, group);
    }
    pushUnique(group.levelIds, group.seenLevels, normalizeDictText(row.level));
    pushUnique(group.meanings, group.seenMeanings, normalizeDictText(row.meaning));
    pushUnique(group.categories, group.seenCategories, normalizeDictText(row.category));
    pushUnique(group.pos, group.seenPos, normalizeDictText(row.pos));
    pushUnique(group.rawKanji, group.seenRaw, raw);
  }

  return Array.from(groups.values()).map((group) => ({
    id: group.id,
    surface: group.surface,
    reading: group.reading,
    showReading: group.surface !== group.reading,
    audioText: cardAudioText(group.reading, group.surface),
    meanings: group.meanings,
    category: group.categories[0] || "",
    categories: group.categories,
    pos: group.pos,
    levelIds: group.levelIds,
    levelLabels: group.levelIds.map((id) => labelOf.get(id) || id),
    isAffix: /^[〜~]/.test(group.surface),
    rawKanji: group.rawKanji,
  }));
}

/** 对归并后的卡片做等级/词性过滤与模糊搜索。 */
export function filterDictWordCards(
  cards: DictWordCard[],
  filter: DictWordCardFilter,
): DictWordCard[] {
  let list = cards;
  if (filter.levelId) {
    list = list.filter((card) => card.levelIds.includes(filter.levelId as string));
  }
  if (filter.category) {
    list = list.filter((card) => card.categories.includes(filter.category as string));
  }
  const q = String(filter.query || "").trim();
  if (!q) return list.slice();
  return fuzzyFilter(list, q, (card) => [
    card.surface,
    card.reading,
    ...card.rawKanji,
    ...card.meanings,
    ...card.categories,
    ...card.pos,
    ...card.levelLabels,
  ]);
}

/**
 * 把例句拆成「命中前 / 命中词 / 命中后」三段，供安全渲染高亮。
 * 数据异常（起点或命中片段对不上）时不强行高亮，整句作为普通文本返回。
 */
export function splitExampleHighlight(
  example: DictWordExample,
): Array<{ text: string; hit: boolean }> {
  const start = example.matchStart;
  const end = start + example.match.length;
  if (
    !Number.isInteger(start) ||
    start < 0 ||
    end > example.japanese.length ||
    example.japanese.slice(start, end) !== example.match
  ) {
    return [{ text: example.japanese, hit: false }];
  }
  const out: Array<{ text: string; hit: boolean }> = [];
  if (start > 0) out.push({ text: example.japanese.slice(0, start), hit: false });
  out.push({ text: example.match, hit: true });
  if (end < example.japanese.length) {
    out.push({ text: example.japanese.slice(end), hit: false });
  }
  return out;
}
