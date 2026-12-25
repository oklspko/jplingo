/**
 * 日语高低音（アクセント）工具 —— 纯函数，不依赖浏览器/DOM。
 *
 * 数据来源：public/dict/word-accents.json（由 scripts/build-pitch-accent.cjs
 * 从 Kanjium accents.txt 生成，CC BY-SA 4.0）。
 *
 * 表示法（东京方言标准，单位＝拍/mora）：
 *   0  平板型：第 1 拍低，后面都高；后续助词保持高。
 *   1  头高型：第 1 拍高，后面都低；后续助词低。
 *   2..n-1 中高型：第 1 拍低，第 2..n 拍高，之后低；后续助词低。
 *   n  尾高型（n＝拍数）：第 1 拍低，到最后一拍都高；后续助词低。
 *
 * 特殊拍：っ / ん / ー 各算一拍；小假名（ゃゅょ 等）与前一拍合成一拍；
 * 例如：きょう＝2 拍（きょ・う），がっこう＝4 拍（が・っ・こ・う）。
 */

export interface PitchAccentFile {
  version: number;
  source?: {
    name?: string;
    url?: string;
    license?: string;
    licenseUrl?: string;
  };
  stats?: Record<string, number>;
  entries: Record<string, number[]>;
}

export type AccentType = "heiban" | "atamadaka" | "nakadaka" | "odaka";

export interface PitchMora {
  kana: string;
  high: boolean;
}

export interface PitchPattern {
  /** アクセント核位置：0＝平板，1＝头高，…，拍数＝尾高 */
  accent: number;
  /** 圈码标签，如 ⓪/①/② */
  accentLabel: string;
  type: AccentType;
  /** 中文类型名，如「平板型」 */
  typeLabel: string;
  moras: PitchMora[];
  /** 后续助词（如「が」）是否为高音 */
  particleHigh: boolean;
}

const SMALL_KANA = new Set("ぁぃぅぇぉゃゅょゎゕゖァィゥェォャュョヮヵヶ");
const CIRCLED = ["⓪", "①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "⑪", "⑫", "⑬", "⑭", "⑮", "⑯", "⑰", "⑱", "⑲", "⑳"];

const TYPE_LABEL: Record<AccentType, string> = {
  heiban: "平板型",
  atamadaka: "头高型",
  nakadaka: "中高型",
  odaka: "尾高型",
};

/** 与 scripts/build-pitch-accent.cjs 的 accentKey 一致 */
export function accentLookupKey(surface: string, reading: string): string {
  return `${encodeURIComponent(String(surface || "").normalize("NFKC").trim())}|${encodeURIComponent(String(reading || "").normalize("NFKC").trim())}`;
}

/** 从数据文件中查一个词的アクセント集合（找不到返回空数组） */
export function lookupPitchAccents(
  file: PitchAccentFile | null | undefined,
  surface: string,
  reading: string,
): number[] {
  const vals = file?.entries?.[accentLookupKey(surface, reading)];
  return Array.isArray(vals) ? vals : [];
}

/** 把读音按「拍」切开（っ/ん/ー 各一拍；小假名并到前一拍） */
export function splitMoras(reading: string): string[] {
  const out: string[] = [];
  for (const ch of String(reading || "").normalize("NFKC")) {
    if (ch === "ー" || ch === "ｰ") {
      out.push(ch);
      continue;
    }
    if (SMALL_KANA.has(ch) && out.length > 0) {
      out[out.length - 1] += ch;
    } else {
      out.push(ch);
    }
  }
  return out;
}

export function accentType(accent: number, moraCount: number): AccentType {
  if (accent <= 0) return "heiban";
  if (accent === 1) return "atamadaka";
  if (accent >= moraCount) return "odaka";
  return "nakadaka";
}

export function accentCircled(accent: number): string {
  return CIRCLED[accent] ?? String(accent);
}

/** 每一拍是高一低：返回与拍数等长的数组（true＝高） */
export function accentToHigh(accent: number, moraCount: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < moraCount; i++) {
    let high: boolean;
    if (accent <= 0) {
      high = i > 0; // 平板：首拍低，后面高
    } else if (accent === 1) {
      high = i === 0; // 头高：只有首拍高
    } else {
      high = i >= 1 && i < accent; // 中高/尾高：2..n 拍高
    }
    out.push(high);
  }
  return out;
}

/** 后续助词是否高：只有平板型高；头高/中高/尾高都低 */
export function particleHigh(accent: number): boolean {
  return accent <= 0;
}

/** 把アクセント数字转成可直接渲染的高/低拍序列 */
export function buildPitchPatterns(reading: string, accents: number[] | null | undefined): PitchPattern[] {
  const moras = splitMoras(reading);
  if (!moras.length || !Array.isArray(accents)) return [];
  const seen = new Set<number>();
  const out: PitchPattern[] = [];
  for (const raw of accents) {
    const accent = Number(raw);
    if (!Number.isInteger(accent) || accent < 0 || accent > moras.length) continue;
    if (seen.has(accent)) continue;
    seen.add(accent);
    const highs = accentToHigh(accent, moras.length);
    const type = accentType(accent, moras.length);
    out.push({
      accent,
      accentLabel: accentCircled(accent),
      type,
      typeLabel: TYPE_LABEL[type],
      moras: moras.map((kana, i) => ({ kana, high: highs[i] })),
      particleHigh: particleHigh(accent),
    });
  }
  return out;
}
