/**
 * 单词高低音（F0 调整）音频地址工具。
 *
 * 第二期：词卡的词级发音优先走自托管服务（按需合成 + 磁盘缓存），
 * 取不到/超时/失败时由 useJpSound.speakJapaneseWord 自动回退现有发音链。
 *
 * 服务端点约定：GET {wordTtsUrl}?reading=<かな>&accent=<n>&v=2
 *   返回 audio/wav（44.1kHz 单声道），允许跨域。
 * 环境变量：NUXT_PUBLIC_WORD_TTS_URL（https://api.jplingo.cn/tts/word）
 * 默认留空 → 功能关闭，行为与之前完全一致。
 */
export const WORD_PITCH_AUDIO_VERSION = 2;

/**
 * 生成单词高低音音频 URL。
 * @param baseUrl 端点，如 https://api.jplingo.cn/tts/word（不是域名根，必须含路径）
 * @param reading 假名读音（如 はし）
 * @param accent アクセント核位置（0 平板 / 1 头高 / …）；未提供或非法返回 null
 */
export function wordPitchAudioUrl(
  baseUrl: string | null | undefined,
  reading: string | null | undefined,
  accent: number | null | undefined,
): string | null {
  const base = String(baseUrl || "").trim();
  const kana = String(reading || "").trim();
  if (!base || !kana) return null;
  if (accent === null || accent === undefined) return null;
  const n = Number(accent);
  if (!Number.isInteger(n) || n < 0) return null;
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.searchParams.set("reading", kana);
  url.searchParams.set("accent", String(n));
  url.searchParams.set("v", String(WORD_PITCH_AUDIO_VERSION));
  return url.toString();
}
