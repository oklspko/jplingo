import type { DictWordCard } from "~/utils/jpWordCards";

/**
 * 用言（动词・形容词）的活用（变形）生成 —— 2026-12-31
 *
 * 词库 words.json 只给了辞书形；这里按词尾＋品词推断活用类型并生成常见变形，
 * 用于「单词卡片 → 活用 · 变形」折叠展示（默认收纳，点击展开）。
 *
 * 支持：五段动词 / 一段动词 / サ変（する）/ カ変（来る）/ い形容词 / な形容词。
 * 注意：自动推断无法覆盖所有特例（如 行く→行って、ある→ない 已特判；
 * 罕见五段动词靠 GODAN_RU_EXCEPTIONS 列表兜底）。生成结果仅用于展示参考。
 */

export interface ConjForm {
  /** 变形名（如 ます形 / て形 / た形 …） */
  label: string;
  /** 带汉字写法（如 食べます） */
  text: string;
  /** 假名读音（如 たべます） */
  kana: string;
}

export type ConjKind = "godan" | "ichidan" | "suru" | "kuru" | "i-adj" | "na-adj";

// 五段动词中以「る」结尾的常见动词（只收汉字写法；假名同音词 きる/ねる/かえる 等不在此列）
// 有 pos 标注（五段・他動 / 他動1 …）时优先信 pos，不依赖这张表。
const GODAN_RU_EXCEPTIONS = new Set<string>([
  "帰る", "入る", "走る", "切る", "知る", "要る", "減る", "蹴る", "滑る", "喋る", "焦る", "限る", "混じる", "交じる", "参る", "握る", "照る", "湿る", "茂る", "遮る", "罵る", "陥る", "嘲る", "覆る", "蘇る", "滞る", "濁る", "練る", "捩る", "漲る", "畦る", "辿る", "語る", "毟る", "嚙る", "齧る", "耽る", "弄る", "畝る", "翔る", "しゃべる", "持ち帰る", "返る", "孵る", "散る", "締め切る", "区切る", "裏切る", "きる", "言い切る", "張り切る", "飛び散る", "込み入る", "振り返る", "入り交じる", "恐れ入る", "乗り切る", "押し切る", "仕切る", "打ち切る", "先走る", "断ち切る", "立ち返る", "突っ走る", "割り切る", "牛耳る", "立ち入る", "思い知る", "見くびる", "溢れ返る", "生まれ落ちる", "ひっくり返る", "押し入る", "競る", "口走る", "手に入る", "寝返る", "振り切る", "澄み切る", "生き返る", "千切る", "値切る", "翻る", "見限る", "逃げ切る", "うねる", "ひねる", "いじる", "かじる", "しくじる", "よみがえる",
]);

// 以「い」结尾但是な形容词的常见词（きれい系）
const NA_I_EXCEPTIONS = new Set<string>([
  "綺麗", "きれい", "嫌い", "きらい", "有名", "ゆうめい", "得意", "とくい", "素敵", "すてき",
  "幸い", "さいわい", "安易", "あんい", "有為", "ゆうい", "有益", "ゆうえき",
, "いっぱい", "一生懸命", "案外", "意外", "懸命", "重大", "安定", "偉大", "巨大", "曖昧", "莫大", "余計", "容易", "不具合", "無関係", "鮮明", "有害", "多彩", "不得意", "安静", "旺盛", "甚大", "ぞんざい", "軽快", "賢明", "壮大", "閑静", "克明", "零細", "未完成", "雄大", "些細", "不透明", "豪快", "適正", "無害", "不用意", "筋違い", "微細", "尊大", "広範囲", "明快", "安泰", "足手まとい", "寛大", "負けず嫌い", "子細", "分明", "しゃい", "どらい", "はいふぁい", "横柄", "華麗", "過大", "奇異", "奇怪", "誇大", "互い違い", "お節介", "公明", "高位", "懇意", "自明", "場違い", "新鋭", "随意", "正反対", "粗大", "爽快", "多才", "大嫌い", "短命", "忠誠", "特異", "特大", "任意", "非礼", "法外", "無為", "隆盛", "論外", "不定", "不釣合い", "長大", "無神経", "英明", "気鋭", "大時代", "みたい", "意味不明"]);

// 读音以「する」结尾但其实是五段动词的词（こする＝擦る 等），不要当サ変
const GODAN_SURU_EXCEPTIONS = new Set<string>([
  "擦る", "摩る", "揺する", "啜る", "こする", "さする", "ゆする", "すする",
]);

const I_ROW: Record<string, string> = { う: "い", く: "き", ぐ: "ぎ", す: "し", つ: "ち", ぬ: "に", ぶ: "び", む: "み", る: "り" };
const A_ROW: Record<string, string> = { う: "わ", く: "か", ぐ: "が", す: "さ", つ: "た", ぬ: "な", ぶ: "ば", む: "ま", る: "ら" };
const E_ROW: Record<string, string> = { う: "え", く: "け", ぐ: "げ", す: "せ", つ: "て", ぬ: "ね", ぶ: "べ", む: "め", る: "れ" };
const O_ROW: Record<string, string> = { う: "お", く: "こ", ぐ: "ご", す: "そ", つ: "と", ぬ: "の", ぶ: "ぼ", む: "も", る: "ろ" };
const TE_ROW: Record<string, string> = { う: "って", つ: "って", る: "って", む: "んで", ぶ: "んで", ぬ: "んで", く: "いて", ぐ: "いで", す: "して" };
const TA_ROW: Record<string, string> = { う: "った", つ: "った", る: "った", む: "んだ", ぶ: "んだ", ぬ: "んだ", く: "いた", ぐ: "いだ", す: "した" };
const I_DAN = "いきしちにひみりぎじびぴぢ";
const E_DAN = "えけせてねへめれげぜでべぺ";

function katakanaToHiragana(s: string): string {
  return s.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

export function detectConjugationKind(
  surface: string,
  reading: string,
  category = "",
  pos: string[] = [],
): ConjKind | null {
  const p = pos.join(" ");
  const r = katakanaToHiragana(reading || surface || "");
  const s = surface || "";
  if (!r) return null;

  // ===== 1) pos 标注优先（词典里有明确活用类型时最可靠）=====
  // 他動1 / 自動1 / 動1 / 五段 → 五段；他動2 / 自動2 / 動2 / 一段 → 一段；動3 / サ変 → サ変（来る→カ変）
  if (/五段/.test(p)) return "godan";
  if (/一段/.test(p)) return "ichidan";
  if (/サ変/.test(p)) {
    return r.endsWith("くる") && s.endsWith("来る") ? "kuru" : "suru";
  }
  if (/[自他]?動?1\b|動1/.test(p)) return "godan";
  if (/[自他]?動?2\b|動2/.test(p)) return "ichidan";
  if (/動3/.test(p)) {
    return r.endsWith("くる") && s.endsWith("来る") ? "kuru" : "suru";
  }

  // ===== 2) 无 pos：按词尾推断 =====
  if (/する$/.test(r)) {
    if (GODAN_SURU_EXCEPTIONS.has(s) || GODAN_SURU_EXCEPTIONS.has(r)) return "godan";
    return "suru";
  }
  // カ変：只有「…来る」且读音以 くる 结尾（出来る＝できる 是一段，不能只看汉字结尾）
  if ((s === "来る" || s.endsWith("来る")) && r.endsWith("くる")) return "kuru";
  if (s === "くる" && r === "くる") return "kuru";
  if (category === "动词" || /動/.test(p)) {
    const last = r.slice(-1);
    const prev = r.slice(-2, -1);
    if (last === "る" && (I_DAN.includes(prev) || E_DAN.includes(prev))) {
      // 例外表只按汉字写法匹配（假名同音词不误伤：着る/寝る/変える 等保持一段）
      if (GODAN_RU_EXCEPTIONS.has(s)) return "godan";
      return "ichidan";
    }
    return "godan";
  }

  // ===== 3) 形容词系 =====
  if (category === "形容词" || /形/.test(p)) {
    if (/ナ形/.test(p)) return "na-adj";
    if (/イ形/.test(p)) return "i-adj";
    if (NA_I_EXCEPTIONS.has(s) || NA_I_EXCEPTIONS.has(r)) return "na-adj";
    if (r.endsWith("い")) return "i-adj";
    return "na-adj";
  }
  return null;
}

export function getConjugations(
  card: Pick<DictWordCard, "surface" | "reading" | "category" | "pos">,
): ConjForm[] {
  const surface = String(card.surface || "").trim();
  const reading = katakanaToHiragana(String(card.reading || surface || "").trim());
  if (!surface || !reading) return [];
  const kind = detectConjugationKind(surface, reading, card.category || "", card.pos || []);
  if (!kind) return [];

  const out: ConjForm[] = [];
  const add = (label: string, text: string, kana: string) => {
    if (text && !out.some((f) => f.label === label)) out.push({ label, text, kana: kana || text });
  };

  if (kind === "godan") {
    const end = reading.slice(-1);
    const stemS = surface.slice(0, -1);
    const stemK = reading.slice(0, -1);
    if (!I_ROW[end] || !A_ROW[end] || !E_ROW[end] || !O_ROW[end] || !TE_ROW[end]) return [];
    const isIku = surface === "行く" || reading === "いく" || surface === "いく";
    const isAru = surface === "ある" || reading === "ある";
    add("ます形", stemS + I_ROW[end] + "ます", stemK + I_ROW[end] + "ます");
    add("て形", stemS + (isIku ? "って" : TE_ROW[end]), stemK + (isIku ? "って" : TE_ROW[end]));
    add("た形", stemS + (isIku ? "った" : TA_ROW[end]), stemK + (isIku ? "った" : TA_ROW[end]));
    if (isAru) {
      // ある 只保留常见形（ない形=ない；可能/受身等不自然，不列）
      add("ない形", "ない", "ない");
      add("ば形", "あれば", "あれば");
      return out;
    }
    add("ない形", stemS + A_ROW[end] + "ない", stemK + A_ROW[end] + "ない");
    add("可能形", stemS + E_ROW[end] + "る", stemK + E_ROW[end] + "る");
    add("受身形", stemS + A_ROW[end] + "れる", stemK + A_ROW[end] + "れる");
    add("使役形", stemS + A_ROW[end] + "せる", stemK + A_ROW[end] + "せる");
    add("意向形", stemS + O_ROW[end] + "う", stemK + O_ROW[end] + "う");
    add("命令形", stemS + E_ROW[end], stemK + E_ROW[end]);
    add("ば形", stemS + E_ROW[end] + "ば", stemK + E_ROW[end] + "ば");
    return out;
  }

  if (kind === "ichidan") {
    const stemS = surface.slice(0, -1);
    const stemK = reading.slice(0, -1);
    add("ます形", stemS + "ます", stemK + "ます");
    add("て形", stemS + "て", stemK + "て");
    add("た形", stemS + "た", stemK + "た");
    add("ない形", stemS + "ない", stemK + "ない");
    add("可能形", stemS + "られる", stemK + "られる");
    add("受身形", stemS + "られる", stemK + "られる");
    add("使役形", stemS + "させる", stemK + "させる");
    add("意向形", stemS + "よう", stemK + "よう");
    add("命令形", stemS + "ろ", stemK + "ろ");
    add("ば形", stemS + "れば", stemK + "れば");
    return out;
  }

  if (kind === "suru") {
    const baseS = surface.endsWith("する") ? surface.slice(0, -2) : surface;
    const baseK = reading.endsWith("する") ? reading.slice(0, -2) : reading;
    add("ます形", baseS + "します", baseK + "します");
    add("て形", baseS + "して", baseK + "して");
    add("た形", baseS + "した", baseK + "した");
    add("ない形", baseS + "しない", baseK + "しない");
    add("可能形", baseS + "できる", baseK + "できる");
    add("受身形", baseS + "される", baseK + "される");
    add("使役形", baseS + "させる", baseK + "させる");
    add("意向形", baseS + "しよう", baseK + "しよう");
    add("命令形", baseS + "しろ", baseK + "しろ");
    add("ば形", baseS + "すれば", baseK + "すれば");
    return out;
  }

  if (kind === "kuru") {
    const root = surface.endsWith("来る") ? surface.slice(0, -2) + "来" : "来";
    add("ます形", root + "ます", "きます");
    add("て形", root + "て", "きて");
    add("た形", root + "た", "きた");
    add("ない形", root + "ない", "こない");
    add("可能形", root + "られる", "こられる");
    add("受身形", root + "られる", "こられる");
    add("使役形", root + "させる", "こさせる");
    add("意向形", root + "よう", "こよう");
    add("命令形", root + "い", "こい");
    add("ば形", root + "れば", "くれば");
    return out;
  }

  if (kind === "i-adj") {
    const stemS = surface.slice(0, -1);
    const stemK = reading.slice(0, -1);
    add("副詞形", stemS + "く", stemK + "く");
    add("て形", stemS + "くて", stemK + "くて");
    add("た形", stemS + "かった", stemK + "かった");
    add("ない形", stemS + "くない", stemK + "くない");
    add("ば形", stemS + "ければ", stemK + "ければ");
    add("丁寧形", surface + "です", reading + "です");
    return out;
  }

  if (kind === "na-adj") {
    add("副詞形", surface + "に", reading + "に");
    add("て形", surface + "で", reading + "で");
    add("た形", surface + "だった", reading + "だった");
    add("ない形", surface + "ではない", reading + "ではない");
    add("ば形", surface + "なら", reading + "なら");
    add("名詞修飾", surface + "な", reading + "な");
    add("丁寧形", surface + "です", reading + "です");
    return out;
  }

  return [];
}

// ============================================================================
// 反向：变形 → 猜测原形（用于「句子生长」里 食べます/食べました 等变形词 ↔ 原型 关联）
// ============================================================================

export interface ConjBaseGuess {
  surface: string;
  kana: string;
  /** 命中的变形名（ます形/て形/た形/ない形…） */
  form: string;
}

const I_TO_U: Record<string, string> = { い: "う", き: "く", ぎ: "ぐ", し: "す", ち: "つ", に: "ぬ", び: "ぶ", み: "む", り: "る" };
const A_TO_U: Record<string, string> = { わ: "う", か: "く", が: "ぐ", さ: "す", た: "つ", な: "ぬ", ば: "ぶ", ま: "む", ら: "る" };
const TE_END: Record<string, string[]> = {
  って: ["う", "つ", "る"], んで: ["む", "ぶ", "ぬ"], いて: ["く"], いで: ["ぐ"], して: ["す"],
};

/**
 * 给一个变形（如 食べます / 食べました / 飲んで / 行った / 食べない …），猜它的辞书形（原型）。
 * 只做规则猜测并把候选按其生成的变形是否与输入一致做过滤；最终由调用方对照词库确认。
 */
export function guessDictionaryForms(surface: string, reading: string): ConjBaseGuess[] {
  const s0 = String(surface || "").trim();
  const r0 = katakanaToHiragana(String(reading || surface || "").trim());
  if (!s0 || !r0) return [];
  const out: ConjBaseGuess[] = [];
  const seen = new Set<string>();
  const add = (sf: string, kn: string, form: string) => {
    if (!sf || !kn) return;
    const k = sf + "\u0000" + kn;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ surface: sf, kana: kn, form });
  };
  function strip(suffix: string): { s: string; r: string } | null {
    if (!r0.endsWith(suffix)) return null;
    const r = r0.slice(0, -suffix.length);
    const s = s0.endsWith(suffix) ? s0.slice(0, -suffix.length) : s0.slice(0, Math.max(0, s0.length - suffix.length));
    return r ? { s, r } : null;
  }
  function fromStem(st: { s: string; r: string }, form: string) {
    const { s, r } = st;
    if (r.endsWith("し")) add(s.slice(0, -1) + "する", r.slice(0, -1) + "する", form);
    if (r.endsWith("き") && s.endsWith("来")) add(s.slice(0, -1) + "来る", r.slice(0, -1) + "くる", form);
    add(s + "る", r + "る", form); // 一段
    const u = I_TO_U[r.slice(-1)];
    if (u) add(s.slice(0, -1) + u, r.slice(0, -1) + u, form); // 五段
  }

  // ます / ました / ません / ませんでした
  for (const suf of ["ませんでした", "ません", "ました", "ます"]) {
    const st = strip(suf);
    if (st) fromStem(st, suf);
  }

  // て / た（含 で / だ 音便）
  for (const suf of ["って", "んで", "いて", "いで", "して", "て", "で", "った", "んだ", "いた", "いだ", "した", "た", "だ"]) {
    const st = strip(suf);
    if (!st) continue;
    const isTa = suf.endsWith("た") || suf.endsWith("だ");
    const form = isTa ? "た形" : "て形";
    const ends = TE_END[suf] || TE_END[suf.slice(0, -1) + "て"] || null;
    if (ends) for (const e of ends) add(st.s.slice(0, -1) + e, st.r.slice(0, -1) + e, form);
    if (suf === "って" && (st.s === "行" || st.r === "い")) add(st.s + "く", st.r + "く", form); // 行く→行って
    add(st.s + "る", st.r + "る", form); // 一段
    if (st.r.slice(-1) === "し") add(st.s.slice(0, -1) + "する", st.r.slice(0, -1) + "する", form);
    if (st.r === "き" && st.s.endsWith("来")) add(st.s.slice(0, -1) + "来る", "くる", form);
  }

  // ない（ない形）
  {
    const st = strip("ない");
    if (st) {
      add(st.s + "る", st.r + "る", "ない形");
      const u = A_TO_U[st.r.slice(-1)];
      if (u) add(st.s.slice(0, -1) + u, st.r.slice(0, -1) + u, "ない形");
      if (st.r === "し") add(st.s.slice(0, -1) + "する", "する", "ない形");
      if (st.r === "こ" && st.s.endsWith("来")) add(st.s.slice(0, -1) + "来る", "くる", "ない形");
    }
  }

  // い形容词 く形（楽しく → 楽しい）
  if (r0.endsWith("く") && s0.endsWith("く")) {
    add(s0.slice(0, -1) + "い", r0.slice(0, -1) + "い", "く形");
  }

  // な形容词 に形（静かに → 静か）
  if (r0.endsWith("に") && s0.endsWith("に")) add(s0.slice(0, -1), r0.slice(0, -1), "に形");

  // 过滤：生成的变形须与输入一致（按假名或文本；ました/ません 等拿 ます形 替换尾）
  const altKana = (k: string): string => {
    for (const suf of ["ませんでした", "ません", "ました"]) {
      if (r0.endsWith(suf) && k.endsWith("ます")) return k.slice(0, -2) + suf;
    }
    return "";
  };
  return out.filter((c) => {
    const forms = getConjugations({ surface: c.surface, reading: c.kana, category: "动词", pos: [] });
    if (forms.some((f) => f.kana === r0 || f.text === s0 || altKana(f.kana) === r0)) return true;
    const adjForms = getConjugations({ surface: c.surface, reading: c.kana, category: "形容词", pos: [] });
    return adjForms.some((f) => f.kana === r0 || f.text === s0);
  });
}
