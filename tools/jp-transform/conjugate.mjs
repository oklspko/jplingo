// 动词变形 —— 供生成脚本与校验脚本共用。
// engine（verb-conjugate 的 formKey）：
//   masu / masen / mashita / masendeshita   — 敬体（ます形）的 现在过去 × 肯定否定
//   nai / nakatta                           — 简体否定 现在 / 过去
//   te / ta / ba / volitional / potential / passive / causative / imperative
import { conjugateVerb } from "./verb-conjugate.mjs";
import { toRomaji } from "./romaji.mjs";

/** 引擎支持的全部 formKey（与 verb-conjugate.mjs 的 VERB_FORMS 一致） */
const VALID_ENGINES = new Set([
  "masu", "masen", "mashita", "masendeshita",
  "nai", "nakatta",
  "te", "ta", "ba", "volitional", "potential", "passive", "causative", "imperative",
]);

/**
 * 按变形类型对动词变形。
 * @param {string} dict 辞书形（含汉字）
 * @param {string} kana 读音（平假名）
 * @param {string} engine 变形引擎的 formKey（如 masu / masen / mashita / masendeshita / nai / nakatta / te / ta …）
 * @returns {{japanese:string, kana:string, romaji:string}}
 */
export function conjugateVerbForm(dict, kana, engine) {
  if (!VALID_ENGINES.has(engine)) throw new Error(`未知动词变形类型：${engine}`);
  const base = conjugateVerb(dict, kana, engine);
  return { japanese: base.form, kana: base.kana, romaji: toRomaji(base.kana) };
}
