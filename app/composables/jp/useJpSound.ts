import { Capacitor } from "@capacitor/core";
import { ref } from "vue";
import {
  offlineTtsInstalled,
  refreshOfflineTtsStatus,
  synthesizeOffline,
} from "~/composables/jp/useJpTts";
import { normalizeIsolatedSpeechText } from "~/utils/jpTtsText";
import { wordPitchAudioUrl } from "~/utils/jpWordPitchAudio";

let audioCtx: AudioContext | null = null;
let lastTypingTime = 0;

function ensureAudioCtx(): AudioContext {
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

/* ============ 打字音效 ============ */
export function playTypingSound() {
  const now = Date.now();
  if (now - lastTypingTime < 22) return;
  lastTypingTime = now;
  try {
    const ctx = ensureAudioCtx();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(2400, t);
    osc.frequency.exponentialRampToValueAtTime(1600, t + 0.025);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.035);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(4800, t);
    gain2.gain.setValueAtTime(0.14, t);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t);
    osc2.stop(t + 0.02);
  } catch {}
}

/* ============ 跳错音效 ============ */
export function playJumpSound() {
  try {
    const ctx = ensureAudioCtx();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1600, t);
    osc.frequency.exponentialRampToValueAtTime(2400, t + 0.08);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  } catch {}
}

/* ============ 成功音效 ============ */
export function playSuccessSound() {
  try {
    const ctx = ensureAudioCtx();
    const t = ctx.currentTime;
    [1500, 2200].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = t + i * 0.07;
      gain.gain.setValueAtTime(0.38, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  } catch {}
}

/* ============ 错误音效 ============ */
export function playErrorSound() {
  try {
    const ctx = ensureAudioCtx();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(800, t);
    osc.frequency.exponentialRampToValueAtTime(400, t + 0.15);
    gain.gain.setValueAtTime(0.38, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  } catch {}
}

/* ============================================================
   日语发音 —— 2026-12-26 起取消所有预生成 mp3：
   内置离线引擎（原生、装了模型）→ 系统 TTS（原生）→ 浏览器 TTS（网页）
   ============================================================ */

/* ============================================================
   网页端发音设置：浏览器自带语音（speechSynthesis）的语速 / 语音选择
   2026-12-26：取消所有预生成 mp3（public/audio 已删），网页端直接用浏览器自己的 TTS 发声
   ============================================================ */
export const BROWSER_RATE_CHOICES = [0.6, 0.75, 0.9, 1.0, 1.1, 1.25, 1.5];
const BROWSER_VOICE_KEY = "jp-web-voice";
const BROWSER_RATE_KEY = "jp-web-rate";

function loadBrowserVoice(): string {
  try { return localStorage.getItem(BROWSER_VOICE_KEY) || ""; } catch { return ""; }
}
function loadBrowserRate(): number {
  try { const r = Number(localStorage.getItem(BROWSER_RATE_KEY)); if (Number.isFinite(r) && r >= 0.5 && r <= 2) return r; } catch {}
  return 1.0;
}

export type BrowserVoiceOption = { uri: string; name: string; lang: string };
/** 浏览器里可用的日语语音（getVoices() 异步就绪，voiceschanged 时刷新） */
export const browserVoiceOptions = ref<BrowserVoiceOption[]>([]);
/** 选中的浏览器语音 voiceURI（空 = 自动挑最合适的日语语音） */
export const browserVoiceURI = ref(loadBrowserVoice());
export const browserSpeechRate = ref(loadBrowserRate());

export function refreshBrowserVoiceOptions() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const all = window.speechSynthesis.getVoices() || [];
  browserVoiceOptions.value = all
    .filter((v) => (v.lang || "").toLowerCase().startsWith("ja"))
    .map((v) => ({ uri: v.voiceURI || v.name, name: v.name, lang: v.lang }));
}

export function setBrowserVoice(uri: string) {
  browserVoiceURI.value = uri || "";
  try { localStorage.setItem(BROWSER_VOICE_KEY, browserVoiceURI.value); } catch {}
}

export function setBrowserSpeechRate(rate: number) {
  const n = Number(rate);
  if (!Number.isFinite(n)) return;
  browserSpeechRate.value = Math.round(Math.min(2, Math.max(0.5, n)) * 100) / 100;
  try { localStorage.setItem(BROWSER_RATE_KEY, String(browserSpeechRate.value)); } catch {}
}

// 去掉所有空白后的假名串作为查表键（与旧 mp3 manifest 保持一致的习惯，浏览器 TTS 用不到也无妨）
function normalizeKey(text: string): string {
  return text.replace(/\s+/g, "");
}

/* ---- 兜底：浏览器自带 TTS ---- */

// 唯一还在用的 <audio>：播内置离线引擎合成出来的本地 WAV（原生端）
let audioEl: HTMLAudioElement | null = null;
function ensureAudioEl(): HTMLAudioElement {
  if (!audioEl) audioEl = new Audio();
  return audioEl;
}

// 优先级列表：越靠前越优先
const PREFERRED_VOICES = [
  "Microsoft Nanami Online (Natural) - Japanese (Japan)",
  "Microsoft Keita Online (Natural) - Japanese (Japan)",
  "Microsoft Aoi Online (Natural) - Japanese (Japan)",
  "Microsoft Daichi Online (Natural) - Japanese (Japan)",
  "Microsoft Mayu Online (Natural) - Japanese (Japan)",
  "Microsoft Shiori Online (Natural) - Japanese (Japan)",
  "Microsoft Ichiro Online (Natural) - Japanese (Japan)",
  "Microsoft Nanami Online",
  "Microsoft Keita Online",
  "Microsoft Aoi Online",
  "Google 日本語",
  "Google Japanese",
  "Kyoko",
  "Otoya",
  "Hattori",
];

let cachedVoice: SpeechSynthesisVoice | null = null;

function pickBestJapaneseVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice) return cachedVoice;
  if (typeof window === "undefined" || !window.speechSynthesis) return null;

  const voices = speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const jaVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("ja"));
  if (jaVoices.length === 0) return null;

  for (const name of PREFERRED_VOICES) {
    const match = jaVoices.find((v) => v.name === name || v.name.includes(name));
    if (match) {
      cachedVoice = match;
      return match;
    }
  }

  const natural = jaVoices.find(
    (v) =>
      v.name.toLowerCase().includes("natural") ||
      v.name.toLowerCase().includes("online"),
  );
  if (natural) {
    cachedVoice = natural;
    return natural;
  }

  cachedVoice = jaVoices[0];
  return cachedVoice;
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  speechSynthesis.getVoices();
  refreshBrowserVoiceOptions();
  speechSynthesis.onvoiceschanged = () => {
    cachedVoice = null;
    pickBestJapaneseVoice();
    refreshBrowserVoiceOptions();
  };
}

function speakViaWebSpeech(text: string, rate: number) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  speechSynthesis.cancel();

  const utt = new SpeechSynthesisUtterance(text);
  // 用户选的浏览器语音（voiceURI）优先；没选/找不到就自动挑 → 再用日语
  const wanted = browserVoiceURI.value
    ? speechSynthesis.getVoices().find((v) => (v.voiceURI || v.name) === browserVoiceURI.value) || null
    : null;
  const voice = wanted || pickBestJapaneseVoice();
  if (voice) {
    utt.voice = voice;
    utt.lang = voice.lang;
  } else {
    utt.lang = "ja-JP";
  }

  utt.rate = rate * browserSpeechRate.value; // 浏览器 TTS 的语速（用户「发音设置」）
  utt.pitch = 1.0;
  utt.volume = 1.0;
  speechSynthesis.speak(utt);
}

/**
 * 原生端兜底：Capacitor WebView 里 speechSynthesis 往往拿不到日语语音，
 * 改用系统 TTS（@capacitor-community/text-to-speech）。返回是否成功发声。
 *
 * 注意：安卓端 setLanguage() 的返回值被插件忽略，系统缺日语语音数据时
 * speak() 会「静默无声」而不是报错，所以这里先探测语言可用性：
 * ja-JP 不可用则退到 ja，两者都不可用就引导用户安装语音数据。
 */
let ttsInstallPrompted = false;

async function promptTtsInstallOnce(tts: {
  openInstall: () => Promise<void>;
}): Promise<void> {
  if (ttsInstallPrompted) return;
  ttsInstallPrompted = true;
  try {
    console.warn(
      "[jplingo] 系统 TTS 缺少日语语音：已尝试打开语音数据安装界面（也可在 系统设置 → 文字转语音 → 安装日语数据）。",
    );
    await tts.openInstall();
  } catch {
    /* 仅 Android 有效，其它平台忽略 */
  }
}

async function speakViaNativeTts(text: string, rate: number): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const { TextToSpeech } = await import("@capacitor-community/text-to-speech");

    let lang = "ja-JP";
    try {
      const jaJp = await TextToSpeech.isLanguageSupported({ lang: "ja-JP" });
      if (!jaJp?.supported) {
        const ja = await TextToSpeech.isLanguageSupported({ lang: "ja" });
        if (ja?.supported) {
          lang = "ja";
        } else {
          await promptTtsInstallOnce(TextToSpeech);
          return false;
        }
      }
    } catch {
      /* 探测失败（引擎未初始化等）时直接尝试合成 */
    }

    await TextToSpeech.stop();
    await TextToSpeech.speak({
      text,
      lang,
      rate,
      pitch: 1.0,
      volume: 1.0,
      category: "playback",
    });
    return true;
  } catch (err) {
    console.warn("[jplingo] 系统 TTS 合成失败：", err);
    return false;
  }
}

/**
 * 内置离线引擎（sherpa-onnx + Supertonic-3）：合成到本地 WAV 再播放。
 * 只有装了模型（「我的」页下载）才会真正发声，否则立刻返回 false 交给系统 TTS。
 * 导出给「我的」页试听用。
 */
export async function speakOfflineNow(text: string, rate = 1.0): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const path = await synthesizeOffline(text, rate);
  if (!path) return false;
  try {
    const el = ensureAudioEl();
    // 本地 WAV 走 Capacitor 的 file:// 转换地址；语速已在合成时生效，不再二次变速
    el.src = Capacitor.convertFileSrc(path);
    el.playbackRate = 1;
    el.currentTime = 0;
    await el.play();
    return true;
  } catch (err) {
    console.warn("[jplingo] 离线语音播放失败：", err);
    return false;
  }
}

/** 兜底发声：离线引擎（装了模型才有）→ 原生系统 TTS（APK）→ 浏览器 TTS（网页） */
async function speakFallback(text: string, rate: number): Promise<SpeakSource> {
  if (await speakOfflineNow(text, rate)) return "offline";
  if (await speakViaNativeTts(text, rate)) return "system-tts";
  speakViaWebSpeech(text, rate);
  return "web-speech";
}

// 每次发音一个序号：同一同步块里连点两次时，前一次让出微任务后作废（返回 none）
let speakToken = 0;

/** 远程单词高低音音频：成功开始播放返回 true；HTTP/网络/超时失败返回 false（交回原回退链）。 */
async function playRemoteWordAudio(url: string, timeoutMs = 3000): Promise<boolean> {
  const el = ensureAudioEl();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;
  try {
    el.src = url;
    el.playbackRate = 1;
    el.currentTime = 0;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve("timeout");
      }, timeoutMs);
    });
    const played = el
      .play()
      .then(() => "ok" as const)
      .catch(() => "fail" as const);
    const result = await Promise.race([played, timeout]);
    if (timer) clearTimeout(timer);
    if (timedOut) {
      try {
        el.pause();
      } catch {
        /* 旧浏览器/测试 mock 可能没有 pause */
      }
    }
    return result === "ok";
  } catch (err) {
    if (timer) clearTimeout(timer);
    console.warn("[jplingo] 高低音词音频播放失败，回退原发音链：", err);
    return false;
  }
}

/**
 * 词卡单词发音：
 *   配置了 NUXT_PUBLIC_WORD_TTS_URL 且有音调数据时，优先播放服务端按字典音调
 *   调整过的单词音频（保音色，F0 按一声/三声档位调整）；失败/超时/未配置则
 *   无缝回退 speakJapanese 原链（内置离线 → 系统 TTS → 浏览器 TTS）。
 *   仅原生 App 使用：电脑/手机网页端不请求服务端生成的音频，直接走浏览器自带 TTS。
 *   句子不使用这个函数（句调仍交给原引擎自然处理）。
 */
export async function speakJapaneseWord(
  reading: string,
  opts?: { accent?: number | null; baseUrl?: string | null; surface?: string },
): Promise<SpeakSource> {
  if (!reading) return "none";
  if (typeof window === "undefined") return "none";
  // 网页/电脑端不使用离线语音生成的音频：直接走浏览器自带 speechSynthesis。
  // 只有 Capacitor 原生 App（手机端）才保留远程高低音 WAV / 内置离线引擎。
  if (!Capacitor.isNativePlatform()) {
    return speakJapanese(reading, 1.0);
  }
  const url = wordPitchAudioUrl(opts?.baseUrl, reading, opts?.accent);
  if (!url) {
    // 没配置服务 / 没有音调数据 / 参数非法：直接走原来的发音链
    return speakJapanese(reading, 1.0);
  }
  const token = ++speakToken;
  const ok = await playRemoteWordAudio(url);
  if (token !== speakToken) return "none";
  if (ok) return "word-pitch";
  // 远程失败：回退原链（再次 ++speakToken，语义与连点作废一致）
  return speakJapanese(reading, 1.0);
}

/**
 * 发音实际走了哪条路。
 * - word-pitch：词卡高低音远程音频（第二期，仅原生 App 词卡单词、配置了服务时）
 * - offline：内置离线引擎
 * - system-tts：系统 TTS（安卓缺日语音色时会「静默无声」）
 * - web-speech：浏览器 TTS（WebView 里通常拿不到日语语音）
 * - none：过期回退（用户已经点了别的句子）
 */
export type SpeakSource = "audio" | "word-pitch" | "offline" | "system-tts" | "web-speech" | "none";

/**
 * 该不该建议用户去下载内置语音：原生端 + 没装模型 + 这一句没能靠音频/离线引擎出声。
 * 安卓缺日语音色时系统 TTS 不报错也不出声，用户只会觉得「点了没反应」，所以必须给提示。
 */
export function shouldSuggestOfflineEngine(source: SpeakSource): boolean {
  if (offlineTtsInstalled.value) return false;
  if (!Capacitor.isNativePlatform()) return false;
  return source === "system-tts" || source === "web-speech" || source === "none";
}

// 原生端启动时探一次离线引擎状态：装了模型就顺手预热，首次发音不必等模型加载
if (typeof window !== "undefined") {
  try {
    if (Capacitor.isNativePlatform()) refreshOfflineTtsStatus().catch(() => {});
  } catch {
    /* 桥未就绪时忽略，发音时会再探一次 */
  }
}

/**
 * 预合成：考点在于「内置引擎合成一句要几秒」（实测桌面 RTF≈0.32，手机更慢），
 * 如果等用户点发音才合成，长句会有好几秒静默。这里在切到下一题时就先把下一句合成好，
 * 等真要播放时直接命中缓存。
 *
 * 没装模型时 synthesizeOffline 内部会直接返回。
 */
export function prefetchJapanese(text: string) {
  if (!text) return;
  if (typeof window === "undefined") return;
  if (!Capacitor.isNativePlatform()) return;
  synthesizeOffline(text).catch(() => {});
}

/**
 * 按顺序预加载一整课的语音（学习页用，给随后的练习页铺路）。
 *
 * - 严格按传入顺序逐句合成（原生合成本来串行，这里再保证顺序）
 * - 已经合成过的会被 synthesizeOffline 的缓存跳过
 * - 非原生端直接返回；首启正在把内置模型拷到应用目录时，最多等 90 秒再开始
 * - 离开学习页**不取消**（练习页马上要用）；只有再次调用或显式 cancel 才中止上一轮
 */
export const preloadProgress = ref<{ done: number; total: number }>({ done: 0, total: 0 });

let preloadToken = 0;

export function cancelJapanesePreload() {
  preloadToken++;
  preloadProgress.value = { done: 0, total: 0 };
}

async function waitForOfflineReady(timeoutMs = 90_000): Promise<boolean> {
  if (offlineTtsInstalled.value) return true;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 500));
    if (offlineTtsInstalled.value) return true;
  }
  return offlineTtsInstalled.value;
}

export async function preloadJapaneseInOrder(texts: string[]): Promise<void> {
  preloadProgress.value = { done: 0, total: 0 };
  if (typeof window === "undefined") return;
  if (!Capacitor.isNativePlatform()) return;
  const token = ++preloadToken;

  // 去重（不再有预生成 mp3 要跳过）
  const targets: string[] = [];
  for (const raw of texts) {
    const key = normalizeKey(raw || "");
    if (!key || targets.includes(key)) continue;
    targets.push(key);
  }
  if (!targets.length) return;

  preloadProgress.value = { done: 0, total: targets.length };
  const ready = await waitForOfflineReady();
  if (token !== preloadToken) return; // 期间被取消或换了课
  if (!ready) {
    preloadProgress.value = { done: 0, total: 0 };
    return;
  }

  for (let i = 0; i < targets.length; i++) {
    if (token !== preloadToken) return;
    await synthesizeOffline(targets[i]);
    // 合成期间可能被取消/换课：不能把已经清掉的进度又写回去
    if (token !== preloadToken) return;
    preloadProgress.value = { done: i + 1, total: targets.length };
  }
}

/**
 * 日语发音（2026-12-26 起取消所有预生成 mp3）
 * 优先级：内置离线引擎（原生端装了模型）→ 系统 TTS（原生 App）→ 浏览器 TTS（网页 / 兜底）
 * @param text 要发音的文本（假名或句子）
 * @param rate 语速（走 TTS 自身语速参数；网页端还会叠加上「发音设置」里的语速）
 * @returns 实际走的哪条路（调用方可据此决定是否提示去下载内置语音）
 */
export function speakJapanese(text: string, rate = 1.0): Promise<SpeakSource> {
  if (!text) return Promise.resolve("none");
  if (typeof window === "undefined") return Promise.resolve("none");
  const token = ++speakToken;
  // 孤立单假名「は」会被引擎读成 ba：送 TTS 前替身成同音字「歯」。
  // 句子（含「わたしわ…」等改写结果）长度 > 1，不受影响。
  const spoken = normalizeIsolatedSpeechText(text);
  // 让出一次微任务：同一同步块里的第二次点击会先作废第一次
  return Promise.resolve().then((): Promise<SpeakSource> | SpeakSource =>
    token !== speakToken ? "none" : speakFallback(spoken, rate),
  );
}

/**
 * 获取当前使用的语音名称（用于诊断）
 */
export function getCurrentVoiceName(): string {
  const v = pickBestJapaneseVoice();
  return v ? v.name : "(未找到日语语音)";
}
