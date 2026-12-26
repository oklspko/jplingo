// useJpSound.speakJapanese 的发音回退链测试（真实代码 + mock 插件/浏览器 API）
// 运行：node tests/offline-tts/run.cjs
//
// 发音链（2026-12-26 起已取消预生成 mp3）：内置离线引擎（装了模型）→ 系统 TTS → 浏览器 TTS
// 这里不仅断言各级是否被调用，还断言 speakJapanese 返回的「实际走了哪条路」，
// 以及据此给出的「去下载内置语音」提示判定。
import { Capacitor, mockState, pluginState, speakHook } from "@capacitor/core";
import { fsState } from "@capacitor/filesystem";
import { TextToSpeech, ttsState } from "@capacitor-community/text-to-speech";
import {
  shouldSuggestOfflineEngine,
  speakJapanese,
  speakJapaneseWord,
  prefetchJapanese,
} from "../../app/composables/jp/useJpSound";
import { wordPitchAudioUrl } from "../../app/utils/jpWordPitchAudio";
import {
  TTS_MODEL_BYTES,
  downloadOfflineTtsModel,
  deleteOfflineTtsModel,
} from "../../app/composables/jp/useJpTts";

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

// ---- 全局浏览器 API 桩 ----
const trace: string[] = [];
const audioState = { playResults: [] as Array<"ok" | "fail"> };

class FakeAudio {
  src = "";
  playbackRate = 1;
  currentTime = 0;
  private listeners: Record<string, Array<() => void>> = {};
  addEventListener(type: string, fn: () => void) {
    (this.listeners[type] ||= []).push(fn);
  }
  async play() {
    const next = audioState.playResults.shift() ?? "ok";
    trace.push(`audio.play(${this.src})`);
    if (next === "fail") {
      // 真实浏览器里 play() 失败既会 reject 也会触发 error 事件（两条回退路径）
      (this.listeners["error"] || []).forEach((fn) => fn());
      throw new Error("播放失败");
    }
    return undefined;
  }
}

function installGlobals(manifest: Record<string, string>) {
  const g = globalThis as unknown as Record<string, unknown>;
  g.Audio = FakeAudio;
  g.fetch = async (url: string) => {
    trace.push(`fetch(${url})`);
    return {
      ok: true,
      async json() {
        return manifest;
      },
    };
  };
  g.speechSynthesis = {
    getVoices: () => [
      { name: "Microsoft Nanami Online (Natural) - Japanese (Japan)", lang: "ja-JP" },
    ],
    cancel: () => trace.push("webSpeech.cancel"),
    speak: (u: { text: string }) => trace.push(`webSpeech.speak:${u.text}`),
    onvoiceschanged: null,
  };
  g.SpeechSynthesisUtterance = class {
    text: string;
    lang = "ja";
    rate = 1;
    pitch = 1;
    volume = 1;
    constructor(text: string) {
      this.text = text;
    }
  };
}

async function settle(times = 16) {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0));
}

async function main() {
  fsState.fullSize = TTS_MODEL_BYTES;
  mockState.native = true;
  mockState.pluginAvailable = true;
  speakHook.onResult = (name) => fsState.files.set(`CACHE/tts/${name}`, 48044);

  // 预生成音频清单：只有「こんにちは」有 mp3
  installGlobals({ こんにちは: "abc123.mp3" });

  console.log("\n[2] 已无预生成音频 + 装了模型：走内置离线引擎");
  pluginState.ready = true;
  await downloadOfflineTtsModel(); // 让 installed=true（走真实的下载+安装流程）
  trace.length = 0;
  pluginState.calls.length = 0;
  ttsState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("返回 offline", await speakJapanese("ありがとう"), "offline");
  await settle();
  eq("调了内置离线引擎合成一次", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 1);
  check(
    "播放的是 convertFileSrc 后的本地 WAV",
    trace.some((t) => t.startsWith("audio.play(https://localhost/_capacitor_file_") && t.endsWith(".wav)")),
    trace.join(" | "),
  );
  eq("没调系统 TTS", ttsState.calls.filter((c) => c.startsWith("speak:")).length, 0);
  eq("装了模型就不再提示", shouldSuggestOfflineEngine("offline"), false);

  console.log("\n[2b] 孤立单词「は」：送引擎前替身为同音字「歯」，不再读成 ba");
  trace.length = 0;
  pluginState.calls.length = 0;
  ttsState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("返回 offline", await speakJapanese("は"), "offline");
  await settle();
  check(
    "送离线引擎的是 歯",
    pluginState.calls.some((c) => c.startsWith("speak:歯")),
    pluginState.calls.join(" | "),
  );
  check(
    "没有把裸 は 送进离线引擎",
    !pluginState.calls.includes("speak:は"),
    pluginState.calls.join(" | "),
  );
  trace.length = 0;
  pluginState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("句子（助词已改写）仍走 offline", await speakJapanese("わたしわごはんおたべます"), "offline");
  await settle();
  check(
    "句子不会被替身成 歯",
    pluginState.calls.some((c) => c.startsWith("speak:わたしわごはんおたべます")),
    pluginState.calls.join(" | "),
  );

  console.log("\n[3] 没音频 + 没装模型：退到系统 TTS，并给出「去装内置语音」提示");
  await deleteOfflineTtsModel(); // installed=false
  trace.length = 0;
  pluginState.calls.length = 0;
  ttsState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("返回 system-tts", await speakJapanese("さようなら"), "system-tts");
  await settle();
  eq("内置引擎一次都没调（没模型就不白调原生）", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 0);
  check(
    "系统 TTS 接到日语",
    ttsState.calls.some((c) => c.startsWith("speak:ja-JP:さようなら")),
    ttsState.calls.join(" | "),
  );
  eq("此时要提示用户去下载内置语音", shouldSuggestOfflineEngine("system-tts"), true);

  console.log("\n[4] 系统 TTS 也失败：最后退到浏览器 TTS");
  trace.length = 0;
  ttsState.calls.length = 0;
  ttsState.failSpeak = true;
  audioState.playResults = ["ok"];
  eq("返回 web-speech", await speakJapanese("おやすみ"), "web-speech");
  await settle();
  eq("系统 TTS 抛错", ttsState.calls.filter((c) => c.startsWith("speak:")).length, 1);
  check(
    "浏览器 TTS 兜底发声",
    trace.some((t) => t.startsWith("webSpeech.speak:おやすみ")),
    trace.join(" | "),
  );
  ttsState.failSpeak = false;

  console.log("\n[6] 网页端（非原生）：不应调用任何原生插件、也不提示");
  mockState.native = false;
  trace.length = 0;
  pluginState.calls.length = 0;
  ttsState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("返回 web-speech", await speakJapanese("こんばんは"), "web-speech");
  await settle();
  eq("没调内置引擎", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 0);
  eq("没调系统 TTS", ttsState.calls.filter((c) => c.startsWith("speak:")).length, 0);
  check(
    "走浏览器 TTS",
    trace.some((t) => t.startsWith("webSpeech.speak:こんばんは")),
    trace.join(" | "),
  );
  eq("网页端不提示（浏览器自带语音是正常的）", shouldSuggestOfflineEngine("web-speech"), false);
  mockState.native = true;

  console.log("\n[7] 预合成下一题（避免长句等 8-15 秒才出声）");
  pluginState.ready = true;
  await downloadOfflineTtsModel();
  trace.length = 0;
  pluginState.calls.length = 0;
  audioState.playResults = ["ok"];
  prefetchJapanese("いただきます"); // 没合成过 → 提前合成
  prefetchJapanese("こんにちは"); // 已无 mp3 清单 → 同样要预合成
  await settle();
  eq("两句都做了预合成（不再有 mp3 清单可跳过）", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 2);
  eq("预合成不播放", trace.filter((t) => t.startsWith("audio.play")).length, 0);
  trace.length = 0;
  pluginState.calls.length = 0;
  eq("播放时命中预合成缓存，返回 offline", await speakJapanese("いただきます"), "offline");
  eq("不再调原生合成", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 0);
  check(
    "直接播出预合成的 WAV",
    trace.some((t) => t.startsWith("audio.play(https://localhost/_capacitor_file_")),
    trace.join(" | "),
  );

  console.log("\n[8] 连点两次发音：先点的那个回退作废（不能两句都出声）");
  pluginState.ready = true;
  // 必须在同一个同步块里连点：只要让出一次微任务，第一次回退就已经落地了
  const first = speakJapanese("いちばんめ");
  const second = speakJapanese("にばんめ");
  const [r1, r2] = await Promise.all([first, second]);
  eq("先点的返回 none（被作废）", r1, "none");
  eq("后点的正常走离线引擎", r2, "offline");

  console.log("\n[9] 第二期：词卡单词优先远程高低音音频，失败回退原链");
  eq("URL 生成：完整端点 + 假名 + accent",
    wordPitchAudioUrl("https://api.jplingo.cn/tts/word", "はし", 2),
    "https://api.jplingo.cn/tts/word?reading=%E3%81%AF%E3%81%97&accent=2&v=3");
  eq("URL 生成：无 baseUrl / 无 accent / 非法 accent → null", [
    wordPitchAudioUrl("", "はし", 2),
    wordPitchAudioUrl("https://api.jplingo.cn/tts/word", "はし", undefined),
    wordPitchAudioUrl("https://api.jplingo.cn/tts/word", "はし", -1),
    wordPitchAudioUrl("not a url", "はし", 2),
  ], [null, null, null, null]);

  mockState.native = true;
  pluginState.ready = true;
  trace.length = 0;
  pluginState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("远程成功 → word-pitch", await speakJapaneseWord("はし", {
    baseUrl: "https://api.jplingo.cn/tts/word", accent: 2,
  }), "word-pitch");
  await settle();
  check("播放的是远程词音频 URL",
    trace.some((t) => t.startsWith("audio.play(https://api.jplingo.cn/tts/word?reading=")),
    trace.join(" | "));
  eq("远程成功时不调用离线引擎", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 0);

  trace.length = 0;
  pluginState.calls.length = 0;
  audioState.playResults = ["fail", "ok"];
  eq("远程失败 → 回退离线引擎", await speakJapaneseWord("はし", {
    baseUrl: "https://api.jplingo.cn/tts/word", accent: 2,
  }), "offline");
  await settle();
  check("回退合成的是原词 はし（由 offline 引擎播放）",
    pluginState.calls.some((c) => c.startsWith("speak:はし")),
    pluginState.calls.join(" | "));
  eq("回退时实际至少尝试了离线 play", trace.some((t) => t.includes("_capacitor_file_")), true);

  trace.length = 0;
  pluginState.calls.length = 0;
  audioState.playResults = ["ok"];
  eq("无 baseUrl（功能关闭）→ 直接走原链 offline", await speakJapaneseWord("はし", {}), "offline");
  await settle();
  eq("无 baseUrl 时不发远程请求",
    trace.some((t) => t.includes("/tts/word?")), false);

  trace.length = 0;
  pluginState.calls.length = 0;
  mockState.native = false;
  eq("网页/电脑端：即使有 baseUrl + accent，也不请求远程 WAV，直接走浏览器 TTS",
    await speakJapaneseWord("はし", {
      baseUrl: "https://api.jplingo.cn/tts/word", accent: 2,
    }), "web-speech");
  await settle();
  eq("网页端没有请求 /tts/word", trace.some((t) => t.includes("/tts/word?")), false);
  eq("网页端没有调用离线合成", pluginState.calls.filter((c) => c.startsWith("speak:")).length, 0);
  check("网页端直接用了浏览器 speechSynthesis",
    trace.some((t) => t.startsWith("webSpeech.speak:")), trace.join(" | "));
  mockState.native = true;

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail ?? ""}`);
    process.exit(1);
  }
  void Capacitor;
}

main().catch((err) => {
  console.error("测试自身异常：", err);
  process.exit(2);
});
