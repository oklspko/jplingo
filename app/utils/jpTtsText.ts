/**
 * 离线 TTS 的「朗读文本」生成。
 *
 * 背景：离线引擎（Supertonic-3）是字符级多语言模型，没有日语形态分析。
 * 课程里 playAudio/prefetch/preload 过去直接把「整句假名」喂给它，
 * 纯假名没有词边界、也没有「は是助词」的提示，助词容易被按字面读成
 * は=ha / へ=he / を=wo。
 *
 * 规则（按用户要求「单词和句子区分开」）：
 * - 单词（tokens.length <= 1）：原样朗读假名，单独的「は」就读 ha；
 * - 句子（tokens.length > 1）：只有「独立成一个 token、且书写就是该假名」的
 *   助词才改写成实际读音：は→わ、へ→え、を→お。
 *   词内的「は」（例：はな、こんにちは 这个整体词）不受影响。
 *
 * 现有全部课程数据（17366 条 statement）中 tokens 的 kana 拼接与整句 kana
 * 完全一致；若将来数据不一致，这里退回原句 kana，避免丢字。
 */

export type SpeechToken = { text?: string; kana?: string };
export type SpeechStatement = { kana?: string; tokens?: SpeechToken[] };

/** 句子中作为独立助词时要读成的假名（书写形 → 实际读音假名） */
const PARTICLE_READINGS: Record<string, string> = {
  は: "わ",
  へ: "え",
  を: "お",
};

/** 单词 / 已确定读音的文本：只去空白，原样送给引擎（单独的「は」保持 ha）。 */
export function speechTextForWord(reading: string): string {
  return String(reading || "").replace(/\s+/g, "");
}

/**
 * 孤立单假名「は」会被 Supertonic-3 读成 ba（实测 sid 3 下步数 4–24、
 * 语速 0.7–1.4 全部被 Whisper 识别成 ba/wa；用户听感也是 ba）。
 * 送引擎前把「整段就是一个 は」换成同音汉字「歯」作读音替身——
 * 实测「歯」稳定读 ha、不会浊化成 ba。只替换孤立单字，句子和其它词不动。
 */
const ISOLATED_KANA_SURROGATE: Record<string, string> = {
  は: "歯",
};

/** 真正送 TTS 前的最后一道归一化：仅替换孤立单假名「は」→ 同音字「歯」。 */
export function normalizeIsolatedSpeechText(text: string): string {
  const s = speechTextForWord(text);
  return ISOLATED_KANA_SURROGATE[s] ?? s;
}

/**
 * 句子 / 单词的朗读文本：
 * - 单词（单 token 或没有分词数据）→ 与 speechTextForWord 一致，不改写；
 * - 句子（多 token）→ 把独立 token 的 は/へ/を 换成实际读音。
 */
export function speechTextForStatement(stmt: SpeechStatement | null | undefined): string {
  const raw = speechTextForWord(stmt?.kana ?? "");
  const tokens = Array.isArray(stmt?.tokens) ? stmt!.tokens : [];
  // 单词（只有一个意群）不做助词改写：单独练「は」时应该读 ha
  if (tokens.length <= 1) return raw;

  // 先用改写前的 token 假名校验：它们拼起来必须等于整句 kana，否则不能信任逐 token 改写
  const tokenKana = tokens.map((token) => speechTextForWord(token?.kana ?? ""));
  if (tokenKana.join("") !== raw) return raw;

  return tokens
    .map((token, index) => {
      const kana = tokenKana[index];
      const text = String(token?.text ?? "").trim();
      // 仅当「这个 token 本身就是这个假名」才当成独立助词；词内假名不动
      if (kana && kana === text && PARTICLE_READINGS[text]) {
        return PARTICLE_READINGS[text];
      }
      return kana;
    })
    .join("");
}
