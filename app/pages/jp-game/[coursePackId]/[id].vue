<template>
  <div class="jp-game-wrap">
    <div class="jp-game-container">
      <JpTopbar
        :course-title="courseTitle"
        :course-pack-id="coursePackId"
        :current-index="isCycleTest ? cyclePassed.length - 1 : currentIndex"
        :total="isCycleTest ? cycleTotal : statements.length"
        :progress-percent="progressPercent"
        :show-romaji="showRomajiHint"
        :show-kana="showKanaHint"
        :formatted-time="formattedTime"
        :has-prev="hasPrevCourse"
        :has-next="hasNextCourse"
        @toggle-romaji="showRomajiHint = !showRomajiHint"
        @toggle-kana="showKanaHint = !showKanaHint"
        @prev="gotoPrevCourse"
        @next="gotoNextCourse"
      />

      <main v-if="currentStatement" class="jp-main">
        <div class="jp-chinese">{{ currentStatement.chinese }}</div>

        <div v-if="isCycleTest" class="jp-cycle-tip">
          <span class="jp-cycle-rule">连续答对 <b>3</b> 次才通过并计入记录</span>
          <span class="jp-cycle-now">
            当前连续
            <span class="jp-cycle-dots">
              <i v-for="n in 3" :key="n" :class="{ on: n <= currentStreak }"></i>
            </span>
            <b>{{ currentStreak }}/3</b>
          </span>
        </div>

        <JpHints
          :romaji="currentStatement.romaji"
          :kana="currentStatement.kana"
          :show-romaji="showRomajiHint"
          :show-kana="showKanaHint"
        />

        <transition name="pop">
          <div v-if="showSpaceHint && showSpaceHintCard" class="space-hint">
            <div class="space-hint-icon">⌨️</div>
            <div class="space-hint-text">
              输入完一个意群后按
              <span class="key">空格</span>
              跳到下一空
            </div>
            <button class="space-hint-close" @click="toggleSpaceHintConfirm" title="关闭">×</button>
            <div v-if="spaceHintConfirmOpen" class="space-hint-confirm" @click.stop>
              <div class="space-hint-confirm-text">不再显示此提示？</div>
              <div class="space-hint-confirm-actions">
                <button class="space-hint-confirm-btn" @click="dismissSpaceHintForever">不再显示</button>
                <button class="space-hint-confirm-btn ghost" @click="dismissSpaceHintOnce">仅本次关闭</button>
              </div>
            </div>
          </div>
        </transition>

        <div class="jp-input-area" @click="focusInput">
          <div class="jp-words">
            <div
              v-for="(word, i) in userInputWords"
              :key="i"
              class="jp-word"
              :class="wordClass(word)"
              :style="{ minWidth: wordWidth(word) + 'ch' }"
            >
              <div class="jp-word-input">{{ displayFor(word) }}</div>
              <div v-if="word.incorrect" class="jp-word-answer">{{ word.text }}</div>
            </div>
          </div>
          <input
            ref="inputRef"
            :value="inputValue"
            class="jp-hidden-input"
            type="text"
            autocapitalize="off"
            autocorrect="off"
            autocomplete="off"
            spellcheck="false"
            @keydown="handleKeydown"
            @focus="restoreInputCursor"
            @compositionstart="isComposing = true"
            @compositionend="isComposing = false"
            @input="onInput"
            @beforeinput="onBeforeInput"
          />
        </div>

        <div class="jp-result-slot">
          <transition name="pop">
            <div v-if="result" class="jp-result jp-answer-card" :class="result">
              <div class="jp-result-head">
                <span v-if="result === 'correct'" class="jp-result-status">✅ 正确！按 <kbd>空格</kbd> 进入下一句</span>
                <span v-else class="jp-result-status">❌ 错误，按 <kbd>空格</kbd> 跳到错误处修改</span>
                <span v-if="!isSingleKana" class="jp-result-sub">
                  {{ answerWordMiss || (answerWordCard ? "再点一次收起 ▲" : "点单词，看单词卡 ▾") }}
                </span>
              </div>
              <p v-if="!isSingleKana" class="jp-answer jp-answer-words">
                <span
                  v-for="(t, i) in currentStatement.tokens"
                  :key="i"
                  class="jp-answer-word"
                  :class="{ 'is-open': answerWordIndex === i && !!answerWordCard }"
                  role="button"
                  tabindex="0"
                  :title="`查看「${t.text}」的单词卡`"
                  :aria-label="`查看 ${t.text} 的单词卡`"
                  :aria-expanded="answerWordIndex === i && !!answerWordCard"
                  @click.stop="toggleAnswerWord(i)"
                  @keydown.enter.prevent.stop="toggleAnswerWord(i)"
                ><ruby>{{ t.text }}<rt>{{ t.kana }}</rt></ruby></span>
              </p>
              <p v-else class="jp-answer-romaji">{{ currentStatement.romaji }}</p>
              <transition name="pop">
                <div v-if="answerWordCard" class="jp-answer-wordcard">
                  <JpWordFunctionalCard
                    :card="answerWordCard"
                    layout="inline"
                    :playing="wordSpeakingId === answerWordCard.id"
                    :accents="pitchAccentsFor(answerWordCard)"
                    @speak="speakWordCard"
                    @details="openWordDetail"
                  />
                </div>
              </transition>
            </div>
          </transition>
        </div>

        <div class="jp-actions">
          <button class="jp-btn primary" @click="submitAnswer">
            提交<span class="shortcut">↵</span>
          </button>
          <button class="jp-btn" @click="playAudio">
            {{ synthesizing > 0 ? "🔊 合成中…" : "🔊 发音" }}
          </button>
          <button class="jp-btn" @click="showAnswer = !showAnswer">
            {{ showAnswer ? "隐藏答案" : "显示答案" }}
            <span class="shortcut">Ctrl ;</span>
          </button>
          <button class="jp-btn" @click="reset">重置</button>
          <button v-if="isMixed" class="jp-btn" @click="resetMixedMemory">🔄 重置记忆</button>
          <button
            v-if="result === 'correct' && !isLastQuestion"
            class="jp-btn next"
            @click="next"
          >
            下一题 →<span class="shortcut">↵</span>
          </button>
          <button
            v-if="isLastQuestion && result === 'correct'"
            class="jp-btn next"
            @click="showCompleteModal = true"
          >
            完成课程 🎉
          </button>
        </div>

        <div v-if="showTtsTip" class="jp-tts-tip">
          <span class="jp-tts-tip-text">
            🔇 这句没能发声：手机系统缺日语音色。
            <a href="/jp-me" class="jp-tts-tip-link">去「我的 → 离线发音」下载内置语音</a>
            （约 123MB，装好后没音频的词句也能离线发音）
          </span>
          <button class="jp-tts-tip-close" title="不再提示" @click="dismissTtsTip">✕</button>
        </div>

        <transition name="pop">
          <div v-if="showAnswer" class="jp-answer-tip">
            <template v-if="!isSingleKana">
              <ruby v-for="(t, i) in currentStatement.tokens" :key="i">
                {{ t.text }}<rt>{{ t.kana }}</rt>
              </ruby>
            </template>
            <template v-else>
              <span class="tip-romaji">{{ currentStatement.romaji }}</span>
            </template>
          </div>
        </transition>
      </main>

      <div v-else-if="mixedEmpty" class="jp-empty-panel">
        <div class="jp-empty-icon">🎯</div>
        <h2 class="jp-empty-title">无分类测试已全部掌握</h2>
        <p class="jp-empty-text">
          这个词库里已经没有需要考的单词了（连对 5 次或循环测试连对 3 次都算已掌握）。<br />
          要不要重置一次，把整库重新从头测一遍？
        </p>
        <div class="jp-empty-actions">
          <button class="jp-btn primary" @click="confirmResetMixed">🔄 重置并重新测试</button>
          <button class="jp-btn" @click="leaveMixed">返回课程</button>
        </div>
      </div>

      <div v-else-if="allMastered" class="jp-all-mastered">
        <div class="all-mastered-icon">🎉</div>
        <h2 class="all-mastered-title">当前词库是空的</h2>
        <p class="all-mastered-desc">这个词汇包没有可测试的单词。</p>
        <button class="jp-btn primary" @click="goHome">返回首页</button>
      </div>

      <div v-else class="jp-loading">加载中…</div>
    </div>

    <JpCompleteModal
      :show="showCompleteModal"
      :motivation="randomMotivation"
      :formatted-time="formattedTime"
      :has-next="hasNextCourse"
      @next="gotoNextCourse"
      @home="goHome"
    />

    <JpWordDetailDialog
      v-if="answerDetailCard"
      :card="answerDetailCard"
      :examples="answerDetailExamples"
      :source="wordExamplesSource"
      :playing="wordSpeakingId === answerDetailCard.id"
      :playing-example-id="wordSpeakingExampleId"
      :accents="pitchAccentsFor(answerDetailCard)"
      @close="closeWordDetail"
      @speak="speakWordCard"
      @speak-example="speakWordExample"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import JpTopbar from "~/components/jp/game/JpTopbar.vue";
import JpHints from "~/components/jp/game/JpHints.vue";
import JpCompleteModal from "~/components/jp/game/JpCompleteModal.vue";
import JpWordFunctionalCard from "~/components/jp/JpWordFunctionalCard.vue";
import JpWordDetailDialog from "~/components/jp/JpWordDetailDialog.vue";
import {
  playTypingSound,
  playJumpSound,
  playSuccessSound,
  playErrorSound,
  speakJapanese,
  speakJapaneseWord,
  prefetchJapanese,
  shouldSuggestOfflineEngine,
} from "~/composables/jp/useJpSound";
import { useJpTts } from "~/composables/jp/useJpTts";
import { useJpTimer } from "~/composables/jp/useJpTimer";
import { useJpStorage } from "~/composables/jp/useJpStorage";
import {
  isSingleKanaCourseId,
  calcWordWidth,
  romajiToKanaForDisplay,
  kanaToInputRomaji,
} from "~/composables/jp/useJpRomaji";
import { useJpInput } from "~/composables/jp/useJpInput";
import { useJpGlobalKeyboard } from "~/composables/jp/useJpKeyboard";
import {
  fetchCoursePacks,
  fetchCourse,
  buildPracticeOrder,
  shuffle,
  isMixedCourse,
  isKanaPack,
  isVocabPack,
  isCycleTestPack,
} from "~/composables/jp/useJpCourses";
import {
  CYCLE_PASS_STREAK,
  CYCLE_EXTRA_BATCH,
  CYCLE_MAX_EXTRA_BATCHES,
  buildCycleQueue,
  insertSpacedCopies,
  dropFutureCopies,
} from "~/composables/jp/useJpCycleTest";
import { useJpVocabMemory, GAOKAO_MASTER_THRESHOLD } from "~/composables/jp/useJpGaokaoMemory";
import { speechTextForStatement } from "~/utils/jpTtsText";
import { fetchDataJson } from "~/composables/jp/useJpData";
import { lookupPitchAccents, type PitchAccentFile } from "~/utils/jpPitchAccent";
import {
  buildDictWordCards,
  cleanWordSurface,
  normalizeDictText,
  wordCardId,
  type DictWordCard,
  type DictWordExample,
  type DictWordExampleFile,
  type DictWordExampleSource,
  type DictWordRow,
} from "~/utils/jpWordCards";
import type { JpStatement } from "~/types/jp";

const route = useRoute();
const statements = ref<JpStatement[]>([]);
const currentIndex = ref(0);
const result = ref<"" | "correct" | "wrong">("");
const isComposing = ref(false);
const inputRef = ref<HTMLInputElement>();
const showAnswer = ref(false);
const showCompleteModal = ref(false);
const showRomajiHint = ref(true);
const showKanaHint = ref(false);
const courseTitle = ref("");
const showSpaceHint = ref(true);
const hadWrongAttempt = ref(false);
const allMastered = ref(false);
// 无分类测试里已经没有要考的单词（全部已掌握）→ 询问是否重置
const mixedEmpty = ref(false);

const vocabMemory = useJpVocabMemory(route.params.coursePackId as string);

const coursePackId = computed(() => route.params.coursePackId as string);
const courseId = computed(() => route.params.id as string);
const isSingleKana = computed(() => isSingleKanaCourseId(courseId.value));
const isMixed = computed(
  () => isMixedCourse(coursePackId.value, courseId.value),
);

// ===== 单词「循环测试」：连续答对 3 次才通过并写入记录（分类单词课 + 无分类测试共用）=====
// 循环测试（底层规则）：词汇包 / 五十音 / 任意单词型课程（含上传导入的单词课程）→ loadCourseData 里按语句判定
const isCycleTest = ref(false);
/** 每个词已追加过的批次（上限 CYCLE_MAX_EXTRA_BATCHES；仅本次会话） */
const cycleExtras = reactive<Record<string, number>>({});
/** 本次会话已通过（连对 3 次）的词 —— 只用于进度条显示，不是「已掌握」的判定数据 */
const cyclePassed = ref<string[]>([]);
const cycleTotal = ref(0);

/** 当前题这个词已连续答对几次 —— 读词级掌握状态（唯一数据源），不再另存一份 cycleStreak */
const currentStreak = computed(() => {
  const s = currentStatement.value;
  if (!s) return 0;
  return vocabMemory.count(s.japanese);
});

function resetCycleState() {
  for (const k of Object.keys(cycleExtras)) delete cycleExtras[k];
  cyclePassed.value = [];
}

const showSpaceHintCard = computed(() => {
  const stmt = currentStatement.value;
  if (!stmt) return false;
  if (isSingleKana.value) return false;
  return stmt.tokens.length > 1;
});

const allCourses = ref<string[]>([]);
const courseIndex = ref(-1);
const hasPrevCourse = computed(() => courseIndex.value > 0);
const hasNextCourse = computed(
  () => courseIndex.value >= 0 && courseIndex.value < allCourses.value.length - 1,
);
const isLastQuestion = computed(
  () => currentIndex.value === statements.value.length - 1,
);

const { formattedTime, elapsedSeconds, start: startTimer } = useJpTimer();
const { recordStatement, recordCourseCompleted, addStudyTime } = useJpStorage();

// ===== 学习时长上报 =====
let lastFlushedSeconds = 0;
let timeHeartbeat: ReturnType<typeof setInterval> | null = null;
function flushStudyTime() {
  const delta = elapsedSeconds.value - lastFlushedSeconds;
  if (delta > 0) {
    addStudyTime(delta);
    lastFlushedSeconds = elapsedSeconds.value;
  }
}

function handleBeforeUnload() {
  flushStudyTime();
  saveResume();
}

const currentStatement = computed(() => statements.value[currentIndex.value]);

// ===== 答完后的答案卡片：点单词 → 展开单词卡（2026-12-26） =====
const answerWordIndex = ref<number | null>(null);
const answerWordMiss = ref("");
const wordDictLoaded = ref(false);
const wordDictLoading = ref(false);
const wordCardsById = ref<Map<string, DictWordCard>>(new Map());
const wordExamplesByCard = ref<Record<string, DictWordExampleFile["examples"][string]>>({});
const wordExamplesSource = ref<DictWordExampleSource | null>(null);
const wordAccentFile = ref<PitchAccentFile | null>(null);
const wordDetailId = ref<string | null>(null);
const wordSpeakingId = ref("");
const wordSpeakingExampleId = ref<number | null>(null);
const runtimeConfig = useRuntimeConfig();
const wordTtsUrl = String(runtimeConfig.public.wordTtsUrl || "");

function wordCardIdFor(text: string, kana: string): string {
  const surface = cleanWordSurface(text);
  const reading = normalizeDictText(kana) || surface;
  return wordCardId(surface, reading);
}

/** 词典懒加载：第一次点答案卡上的单词时才拉数据 */
async function loadWordDictOnce(): Promise<void> {
  if (wordDictLoaded.value || wordDictLoading.value) return;
  wordDictLoading.value = true;
  try {
    const [wordsData, examplesData, accentsData] = await Promise.all([
      fetchDataJson<{ levels?: unknown[]; words?: DictWordRow[] }>("dict/words.json"),
      fetchDataJson<DictWordExampleFile>("dict/word-examples.json").catch(() => null),
      fetchDataJson<PitchAccentFile>("dict/word-accents.json").catch(() => null),
    ]);
    const cards = buildDictWordCards(
      wordsData.words || [],
      (wordsData.levels || []) as Parameters<typeof buildDictWordCards>[1],
    );
    const map = new Map<string, DictWordCard>();
    for (const card of cards) map.set(card.id, card);
    wordCardsById.value = map;
    wordExamplesByCard.value = examplesData?.examples || {};
    wordExamplesSource.value = examplesData?.source || null;
    wordAccentFile.value = accentsData || null;
    wordDictLoaded.value = true;
  } catch (err) {
    console.warn("加载词库数据失败（答案卡单词卡暂不可用）：", err);
  } finally {
    wordDictLoading.value = false;
  }
}

function tokenCardFor(t: { text: string; kana: string }): DictWordCard | null {
  return wordCardsById.value.get(wordCardIdFor(t.text, t.kana)) || null;
}

const answerWordCard = computed<DictWordCard | null>(() => {
  if (answerWordIndex.value === null) return null;
  const t = currentStatement.value?.tokens?.[answerWordIndex.value];
  return t ? tokenCardFor(t) : null;
});

async function toggleAnswerWord(i: number): Promise<void> {
  const stmt = currentStatement.value;
  const t = stmt?.tokens?.[i];
  if (!t) return;
  if (answerWordIndex.value === i && answerWordCard.value) {
    answerWordIndex.value = null;
    answerWordMiss.value = "";
    return;
  }
  answerWordIndex.value = i;
  answerWordMiss.value = "";
  if (!wordDictLoaded.value) await loadWordDictOnce();
  if (answerWordIndex.value !== i) return;
  if (!tokenCardFor(t)) {
    answerWordIndex.value = null;
    answerWordMiss.value = `「${t.text}」暂时没有单词卡`;
  }
}

function openWordDetail(card: DictWordCard): void {
  wordSpeakingExampleId.value = null;
  wordDetailId.value = card.id;
}
function closeWordDetail(): void {
  wordDetailId.value = null;
}
const answerDetailCard = computed(() =>
  wordDetailId.value ? wordCardsById.value.get(wordDetailId.value) || null : null,
);
const answerDetailExamples = computed(() =>
  answerDetailCard.value ? wordExamplesByCard.value[answerDetailCard.value.id] || [] : [],
);
function pitchAccentsFor(card: DictWordCard): number[] {
  return lookupPitchAccents(wordAccentFile.value, card.surface, card.reading);
}

let wordSpeakingTimer: ReturnType<typeof setTimeout> | null = null;
function clearWordSpeakingTimer(): void {
  if (wordSpeakingTimer) {
    clearTimeout(wordSpeakingTimer);
    wordSpeakingTimer = null;
  }
}
async function speakWordCard(card: DictWordCard): Promise<void> {
  clearWordSpeakingTimer();
  wordSpeakingExampleId.value = null;
  wordSpeakingId.value = card.id;
  try {
    const accents = pitchAccentsFor(card);
    await speakJapaneseWord(card.audioText || card.reading, {
      accent: accents[0],
      baseUrl: wordTtsUrl,
      surface: card.surface,
    });
  } catch (err) {
    console.warn("播放单词发音失败：", err);
  }
  if (wordSpeakingId.value !== card.id) return;
  wordSpeakingTimer = setTimeout(() => {
    if (wordSpeakingId.value === card.id) wordSpeakingId.value = "";
    wordSpeakingTimer = null;
  }, 600);
}
async function speakWordExample(example: DictWordExample): Promise<void> {
  const exampleId = example.jaId;
  clearWordSpeakingTimer();
  wordSpeakingId.value = "";
  wordSpeakingExampleId.value = exampleId;
  try {
    await speakJapanese(example.japanese);
  } catch (err) {
    console.warn("播放例句发音失败：", err);
  }
  if (wordSpeakingExampleId.value !== exampleId) return;
  wordSpeakingTimer = setTimeout(() => {
    if (wordSpeakingExampleId.value === exampleId) wordSpeakingExampleId.value = null;
    wordSpeakingTimer = null;
  }, 600);
}

// 换题/清空结果时收起单词卡
watch(currentStatement, () => {
  answerWordIndex.value = null;
  answerWordMiss.value = "";
  wordDetailId.value = null;
});
watch(result, (v) => {
  if (!v) {
    answerWordIndex.value = null;
    answerWordMiss.value = "";
    wordDetailId.value = null;
  }
});
onUnmounted(() => {
  clearWordSpeakingTimer();
});

// ===== 输入状态机（对齐 earthworm-main 的 question.ts）：incorrect 只在提交时一次性标记 =====
function setInputCursorPosition(position: number) {
  const el = inputRef.value;
  if (!el) return;
  // 隐藏输入框里只有当前活动意群的文本，光标只能落在 [0, len] 内。
  const pos = Math.max(0, Math.min(position, el.value.length));
  el.setSelectionRange(pos, pos);
}

const input = useJpInput({
  tokens: () => currentStatement.value?.tokens || [],
  isSingleKana: () => isSingleKana.value,
  setInputCursorPosition,
  fixCallback: () => playJumpSound(),
});
// 模板里不能用嵌套 ref（input.inputValue 不会自动解包，会变成 "[object Object]"），
// 拆到顶层供模板自动解包；input 本身仍保留给脚本里的方法调用（initialize / applyTypedInput 等）。
const { inputValue, userInputWords } = input;

const progressPercent = computed(() => {
  // 循环测试：题目会随答错动态追加，用「已通过词数 / 总词数」算进度，避免进度条倒退
  if (isCycleTest.value) {
    if (cycleTotal.value === 0) return 0;
    return (cyclePassed.value.length / cycleTotal.value) * 100;
  }
  if (statements.value.length === 0) return 0;
  return ((currentIndex.value + 1) / statements.value.length) * 100;
});

// 展示用：单假名课程直接显示原始罗马字，普通课程把罗马字转成假名
function displayFor(word: { userInput: string; kana: string }): string {
  return isSingleKana.value
    ? word.userInput
    : romajiToKanaForDisplay(word.userInput, word.kana);
}

// 词块样式：wrong 态下，正确词「锁定」，当前修复词「editing」，其余错误词红；
// 输入态下，给当前正在输入的意群加「active」高亮，方便区分正在输入哪个意群。
function wordClass(word: { incorrect: boolean; isActive: boolean }) {
  if (result.value === "wrong") {
    if (!word.incorrect) return "locked";
    if (word.isActive) return "incorrect editing";
    return "incorrect";
  }
  if (word.isActive) return "active";
  return "";
}

function wordWidth(word: { kana: string }) {
  return calcWordWidth(word.kana, isSingleKana.value);
}

const motivations = [
  "素晴らしい！よくできました！",
  "頑張りましたね！次へ進みましょう！",
  "お疲れ様でした！また次回も頑張りましょう！",
  "完璧です！あなたの努力は素晴らしい！",
  "すごい！上達が早いですね！",
  "よくできました！この調子で続けましょう！",
  "お見事です！日本語の達人に一歩近づきました！",
  "やったね！自信を持って次に進みましょう！",
  "最高です！あなたは本当に優秀です！",
  "努力は裏切らない！この調子で頑張って！",
];
const randomMotivation = ref("");
function pickRandomMotivation() {
  randomMotivation.value = motivations[Math.floor(Math.random() * motivations.length)];
}

const spaceHintConfirmOpen = ref(false);
function toggleSpaceHintConfirm() {
  spaceHintConfirmOpen.value = !spaceHintConfirmOpen.value;
}
function dismissSpaceHintForever() {
  showSpaceHint.value = false;
  spaceHintConfirmOpen.value = false;
  localStorage.setItem("jp-space-hint-dismissed", "true");
}
function dismissSpaceHintOnce() {
  showSpaceHint.value = false;
  spaceHintConfirmOpen.value = false;
}

// ===== 练习进度续学：退出时记录当前词，重进时恢复到该词 =====
const RESUME_KEY = "jp-study-resume";
const courseCompleted = ref(false);

function resumeKey() {
  return `${coursePackId.value}/${courseId.value}`;
}

function saveResume() {
  if (courseCompleted.value) return; // 已完成课程不再续学
  const stmt = currentStatement.value;
  if (!stmt) return;
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[resumeKey()] = { japanese: stmt.japanese, index: currentIndex.value };
    localStorage.setItem(RESUME_KEY, JSON.stringify(map));
  } catch {}
}

function clearResume() {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    if (!raw) return;
    const map = JSON.parse(raw);
    delete map[resumeKey()];
    localStorage.setItem(RESUME_KEY, JSON.stringify(map));
  } catch {}
}

function loadResume(): { japanese: string; index: number } | null {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    return JSON.parse(raw)[resumeKey()] || null;
  } catch {
    return null;
  }
}

// 由退出时记录的「词 + 索引」恢复当前题号。练习顺序可能因随机复习/无分类打乱而
// 变化，故先按索引对号，对不上再按词文本查找；词已被掌握移除时回退到最近位置。
function restoreIndex(): number {
  const r = loadResume();
  const n = statements.value.length;
  if (!r || n === 0) return 0;
  if (statements.value[r.index]?.japanese === r.japanese) return r.index;
  for (let i = r.index; i < n; i++) {
    if (statements.value[i].japanese === r.japanese) return i;
  }
  for (let i = 0; i < r.index; i++) {
    if (statements.value[i].japanese === r.japanese) return i;
  }
  return Math.min(r.index, n - 1);
}

useJpGlobalKeyboard({
  onToggleRomaji: () => (showRomajiHint.value = !showRomajiHint.value),
  onToggleKana: () => (showKanaHint.value = !showKanaHint.value),
  onToggleAnswer: () => (showAnswer.value = !showAnswer.value),
  onCompleteModalKey: (e) => {
    if (!showCompleteModal.value) return false;
    if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); gotoNextCourse(); return true; }
    if (e.code === "Escape") { e.preventDefault(); goHome(); return true; }
    return true;
  },
});

onMounted(async () => {
  await loadCourseData();
  const savedR = localStorage.getItem("jp-romaji-hint");
  if (savedR !== null) showRomajiHint.value = savedR === "true";
  else showRomajiHint.value = !isSingleKana.value;
  const savedK = localStorage.getItem("jp-kana-hint");
  if (savedK !== null) showKanaHint.value = savedK === "true";
  else showKanaHint.value = isSingleKana.value;
  const dismissed = localStorage.getItem("jp-space-hint-dismissed");
  if (dismissed === "true") showSpaceHint.value = false;
  startTimer();
  timeHeartbeat = setInterval(flushStudyTime, 5000);
  window.addEventListener("beforeunload", handleBeforeUnload);
});

onUnmounted(() => {
  flushStudyTime();
  saveResume();
  if (timeHeartbeat) clearInterval(timeHeartbeat);
  window.removeEventListener("beforeunload", handleBeforeUnload);
});

watch(showRomajiHint, (v) => localStorage.setItem("jp-romaji-hint", v ? "true" : "false"));
watch(showKanaHint, (v) => localStorage.setItem("jp-kana-hint", v ? "true" : "false"));

function resetInput() {
  input.initialize();
  result.value = "";
  showAnswer.value = false;
  hadWrongAttempt.value = false;
  // inputValue 可能前后都是 ""（Vue 不会重写 DOM 的 value），显式把输入框与模型对齐。
  nextTick(() => syncDomInput());
}

watch(currentIndex, () => {
  saveResume();
  resetInput();
  nextTick(() => {
    inputRef.value?.focus();
    setTimeout(() => playAudio(), 200);
    // 切题后就把下一句的发音准备好（没有预生成音频时靠内置引擎合成，要几秒）
    prefetchNextAudio();
  });
});

watch(showCompleteModal, (v) => {
  if (v) inputRef.value?.blur();
  else nextTick(() => inputRef.value?.focus());
});

async function loadCourseData() {
  const packId = coursePackId.value;
  const id = courseId.value;
  try {
    const packs = await fetchCoursePacks();
    const pack = packs.find((p) => p.id === packId);
    if (pack) {
      allCourses.value = pack.courses || [];
      courseIndex.value = allCourses.value.indexOf(id);
    }
  } catch {}
  const data = await fetchCourse(packId, id);
  let list = data.statements || [];
  isCycleTest.value = isCycleTestPack(packId, list);
  allMastered.value = false;
  mixedEmpty.value = false;
  if (isMixed.value) {
    // 已掌握 = 连对 5 次（原有规则）或 循环测试连对 3 次通过（辅助规则），两者都不再出现在测试里
    list = list.filter((s) => !vocabMemory.isMastered(s.japanese));
    if (list.length === 0 && (data.statements || []).length > 0) {
      // 整个词库都掌握了：不自动重置，先询问用户（见模板里的重置面板）
      mixedEmpty.value = true;
    }
  }
  resetCycleState();
  if (isCycleTest.value) {
    // 循环测试：每个词先只排一次，之后按「连续答对 3 次」动态追加（见 onCorrect / onWrong）
    list = buildCycleQueue(list, shuffle, isMixed.value || isKanaPack(packId));
    cycleTotal.value = list.length;
  }
  statements.value = (
    isCycleTest.value ? list : buildPracticeOrder(packId, list, 6)
  ).map((s) => ({
    ...s,
    // 提示用罗马字须是「可输入的」IME 拼写（づ→du、っち→cchi、ん+元音→n' 等），
    // 存储的 romaji 是 Hepburn 展示写法，照着打不出正确假名，故运行时按 kana 重算。
    romaji: kanaToInputRomaji(s.kana),
  }));
  if (isMixed.value && statements.value.length === 0) allMastered.value = true;
  courseTitle.value = data.title || id;
  currentIndex.value = restoreIndex();
  resetInput();
  nextTick(() => {
    inputRef.value?.focus();
    setTimeout(() => playAudio(), 500);
    prefetchNextAudio();
  });
}

function gotoPrevCourse() {
  if (!hasPrevCourse.value) return;
  const prevId = allCourses.value[courseIndex.value - 1];
  window.location.href = `/jp-study/${coursePackId.value}/${prevId}`;
}

function gotoNextCourse() {
  if (!hasNextCourse.value) { goHome(); return; }
  const nextId = allCourses.value[courseIndex.value + 1];
  window.location.href = `/jp-study/${coursePackId.value}/${nextId}`;
}

function goHome() { window.location.href = "/jp-home"; }

function advanceOrComplete() {
  if (isLastQuestion.value) { pickRandomMotivation(); showCompleteModal.value = true; }
  else next();
}

function handleKeydown(e: KeyboardEvent) {
  if (showCompleteModal.value) return;
  if (e.code === "Enter") {
    if (isComposing.value) return;
    e.preventDefault();
    if (result.value === "correct") advanceOrComplete();
    else submitAnswer();
    return;
  }
  if (e.code === "Space" && result.value === "correct") {
    e.preventDefault();
    advanceOrComplete();
    return;
  }
  input.handleKeyboardInput(e, () => submitAnswer());
}

// 移动端输入法可能不触发可识别的 keydown（code 为 Unidentified）：
// 用 beforeinput 兜住「空位退格回删」；当前词有字时 handleBackspace 返回 false，交给浏览器正常删。
function onBeforeInput(e: Event) {
  const ie = e as InputEvent;
  if (ie.inputType !== "deleteContentBackward" && ie.inputType !== "deleteWordBackward") return;
  if (input.handleBackspace()) e.preventDefault();
}

// 隐藏输入框的 DOM 值 → 活动意群。空格命令被消费后必须调用：
// DOM 里残留的空格不能留到下一次输入，否则会被当成词的一部分。
function syncDomInput(el: HTMLInputElement | null = inputRef.value) {
  if (!el) return;
  const val = inputValue.value;
  if (el.value !== val) el.value = val;
  const end = val.length;
  el.setSelectionRange(end, end);
}

// 重新聚焦/点击输入区后把光标交回活动意群末尾。
// Android WebView 会按触点（以及键盘弹出后）重排光标，这里同步 + nextTick 各锁一次。
function restoreInputCursor() {
  input.restoreCursor();
  nextTick(() => input.restoreCursor());
  setTimeout(() => input.restoreCursor(), 0);
}

function onInput(e: Event) {
  playTypingSound();
  const el = e.target as HTMLInputElement;
  if (isComposing.value) {
    // IME 组合中：只把组合文本写入当前活动词，不做空格/提交判定
    input.setActiveWordInput(el.value);
    return;
  }
  if (result.value === "correct") {
    // 手机虚拟键盘按空格常不触发 keydown；答对后空格 = 进入下一题（与桌面空格一致）。
    if (el.value.includes(" ")) {
      advanceOrComplete();
      syncDomInput(el);
    }
    return;
  }
  // 隐藏输入框只承载当前活动词的文本；空格无论出现在哪里都是命令，不是词内字符。
  // 旧实现只在整串 endsWith(" ") 时识别空格，修复中间错词时会把空格写进词里并整串重排。
  if (input.applyTypedInput(el.value, () => submitAnswer())) {
    syncDomInput(el);
  }
}

function onCorrect(stmt: JpStatement) {
  result.value = "correct";
  playSuccessSound(); playAudio();
  if (isCycleTest.value) {
    // 循环测试：连续答对 3 次即通过（辅助判定），不足 3 次则 5–7 词后再出现一次
    const key = stmt.japanese;
    // 每一次答对都累加「连续答对次数」（唯一存放在 useJpVocabMemory，见 RULES.md）
    const newCount = vocabMemory.recordCorrect(key);
    if (newCount >= CYCLE_PASS_STREAK) {
      if (!cyclePassed.value.includes(key)) cyclePassed.value = [...cyclePassed.value, key];
      // 规则②：循环测试通过 → 记为已掌握（isMastered 由「连对 5 次 ∪ 循环通过」唯一判定）
      vocabMemory.markPassed(key);
      recordStatement(courseId.value, stmt.id);
      // 已通过：把后面还会出现的同一个词删掉，不再重复考
      dropFutureCopies(statements.value, currentIndex.value, key);
    } else {
      if (newCount >= GAOKAO_MASTER_THRESHOLD) {
        // 规则①：这一轮里已经连对 5 次 → 直接算掌握，不必等循环通过
        vocabMemory.markPassed(key);
        recordStatement(courseId.value, stmt.id);
        dropFutureCopies(statements.value, currentIndex.value, key);
      } else {
        insertSpacedCopies(statements.value, currentIndex.value, stmt, 1);
      }
    }
  } else if (isMixed.value) {
    // 兼容分支（词汇包现在都走上面的循环测试）：不再写「已掌握」，只记学习记录
    recordStatement(courseId.value, stmt.id);
    const newCount = vocabMemory.recordCorrect(stmt.japanese);
    if (newCount >= GAOKAO_MASTER_THRESHOLD) removeFutureCopies(stmt.japanese);
  } else {
    recordStatement(courseId.value, stmt.id);
  }
  if (isLastQuestion.value) {
    recordCourseCompleted(courseId.value);
    courseCompleted.value = true;
    clearResume();
    pickRandomMotivation();
    setTimeout(() => (showCompleteModal.value = true), 800);
  }
}

function onWrong(stmt: JpStatement) {
  result.value = "wrong";
  hadWrongAttempt.value = true;
  playErrorSound();
  if (isCycleTest.value) {
    // 答错：连续计数清零 + 撤销 passed（recordWrong 一起做），并自动追加 5 次重复
    const key = stmt.japanese;
    vocabMemory.recordWrong(key);
    // 2026-12-30 优化：错词不会在接下来 3 个单词内再训练 —— 先清掉紧邻的副本（若有），再按 5–7 词间隔插入
    for (let i = Math.min(statements.value.length - 1, currentIndex.value + 3); i > currentIndex.value; i--) {
      if (statements.value[i]?.japanese === key) statements.value.splice(i, 1);
    }
    const batches = cycleExtras[key] || 0;
    if (batches < CYCLE_MAX_EXTRA_BATCHES) {
      cycleExtras[key] = batches + 1;
      insertSpacedCopies(statements.value, currentIndex.value, stmt, CYCLE_EXTRA_BATCH);
    }
  } else if (isMixed.value) {
    vocabMemory.recordWrong(stmt.japanese);
  }
}

function submitAnswer() {
  const stmt = currentStatement.value;
  if (!stmt) return;
  input.submitAnswer(
    () => onCorrect(stmt),
    () => onWrong(stmt),
  );
}

function reset() {
  resetInput();
  nextTick(() => inputRef.value?.focus());
}

function focusInput() {
  const el = inputRef.value;
  if (!el) return;
  el.focus({ preventScroll: true });
  restoreInputCursor();
}

function next() {
  if (currentIndex.value < statements.value.length - 1) currentIndex.value++;
}

// 高考无分类测试：某词连续答对达到阈值后，从当前题之后移除该词的所有后续出现
function removeFutureCopies(japanese: string) {
  const idx = currentIndex.value;
  for (let i = statements.value.length - 1; i > idx; i--) {
    if (statements.value[i].japanese === japanese) statements.value.splice(i, 1);
  }
}

async function resetMixedMemory() {
  vocabMemory.resetAll();
  allMastered.value = false;
  mixedEmpty.value = false;
  courseCompleted.value = false;
  clearResume();
  await loadCourseData();
}

/** 无分类测试「已全部掌握」面板：确认重置并重新测试 */
async function confirmResetMixed() {
  await resetMixedMemory();
}

/** 无分类测试「已全部掌握」面板：不重置，回课程列表 */
function leaveMixed() {
  goHome();
}

// 「去装内置语音」的提示只在用户没关过时出现（关过一次就不再打扰）
const TTS_TIP_KEY = "jp-tts-tip-dismissed";
const showTtsTip = ref(false);
const ttsTipDismissed = ref(false);

onMounted(() => {
  try {
    if (localStorage.getItem(TTS_TIP_KEY) === "1") ttsTipDismissed.value = true;
  } catch {
    /* 隐私模式忽略 */
  }
});

function dismissTtsTip() {
  ttsTipDismissed.value = true;
  showTtsTip.value = false;
  try {
    localStorage.setItem(TTS_TIP_KEY, "1");
  } catch {
    /* 忽略 */
  }
}

async function playAudio() {
  const stmt = currentStatement.value;
  if (!stmt) return;
  // 单词原样读；句子把独立助词 は/へ/を 换成实际读音（わ/え/お）再送离线引擎
  const source = await speakJapanese(speechTextForStatement(stmt));
  // 安卓缺日语音色时系统 TTS 静默无声：此时别再让用户干瞪眼，直接告诉他怎么修
  if (!ttsTipDismissed.value && shouldSuggestOfflineEngine(source)) {
    showTtsTip.value = true;
  }
}

// 内置离线引擎合成一句要几秒（长句更久），切题时先把下一句合成好，别等点了发音才等
function prefetchNextAudio() {
  const next = statements.value[currentIndex.value + 1];
  if (!next) return;
  prefetchJapanese(speechTextForStatement(next));
}

const { synthesizing } = useJpTts();
</script>

<style scoped>
.jp-game-wrap {
  position: relative;
  min-height: 100vh;
  background: linear-gradient(135deg, #f8fcff 0%, #f5fbff 40%, #fbfeff 100%);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 32px 20px 60px;
  overflow-x: hidden;
  box-sizing: border-box;
}

.jp-game-container {
  width: 100%;
  max-width: 1600px;
  padding: 0;
  font-family: -apple-system, "Segoe UI", "Noto Sans JP", sans-serif;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.jp-main {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
}

.jp-chinese {
  text-align: center;
  font-size: clamp(32px, 5vw, 63px);
  color: #075985;
  letter-spacing: clamp(2px, 0.5vw, 6px);
  padding: 16px 0 8px;
  font-weight: 500;
  font-family: "Noto Sans JP", sans-serif;
  line-height: 1.2;
  word-break: break-word;
}

/* 无分类测试「已全部掌握 → 是否重置」面板 */
.jp-empty-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin: clamp(24px, 8vh, 90px) auto 0;
  max-width: 560px;
  padding: 28px 24px;
  border-radius: 18px;
  background: #fff;
  border: 1px solid #e2eef7;
  box-shadow: 0 10px 30px rgba(15, 80, 120, 0.08);
  text-align: center;
}

.jp-empty-icon {
  font-size: 44px;
  line-height: 1;
}

.jp-empty-title {
  margin: 0;
  font-size: 20px;
  color: #075985;
}

.jp-empty-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: #5b7a8c;
}

.jp-empty-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 6px;
}

/* 循环测试提示条：连续答对 3 次才通过 */
.jp-cycle-tip {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: -10px;
  padding: 7px 16px;
  border-radius: 999px;
  background: #f0f9ff;
  border: 1px solid #dbeafe;
  font-size: 13px;
  color: #0369a1;
}

.jp-cycle-rule b {
  color: #b45309;
}

.jp-cycle-now {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #075985;
}

.jp-cycle-dots {
  display: inline-flex;
  gap: 4px;
}

.jp-cycle-dots i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #cfe3f2;
  display: inline-block;
  transition: background 0.2s;
}

.jp-cycle-dots i.on {
  background: #16a34a;
}

@media (max-width: 768px) {
  .jp-cycle-tip {
    font-size: 12px;
    padding: 6px 12px;
    gap: 6px 12px;
  }
}

.space-hint {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 12px 40px 12px 20px;
  background: linear-gradient(135deg, #fffef5 0%, #fef3c7 100%);
  border: 2px dashed #fbbf24;
  border-radius: 14px;
  max-width: 100%;
  width: fit-content;
  box-sizing: border-box;
  animation: hintPulse 2s ease-in-out infinite;
}

@keyframes hintPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(251, 191, 36, 0.4); }
  50% { box-shadow: 0 0 0 8px rgba(251, 191, 36, 0); }
}

.space-hint-icon { font-size: 22px; flex-shrink: 0; }
.space-hint-text { flex: 1; font-size: 14px; color: #78350f; line-height: 1.6; font-weight: 500; }

.space-hint-text .key {
  display: inline-block;
  padding: 2px 8px;
  margin: 0 3px;
  background: #fff;
  border: 1px solid #fbbf24;
  border-radius: 6px;
  font-family: monospace;
  font-weight: 700;
  color: #92400e;
  box-shadow: 0 2px 0 #fbbf24;
  font-size: 13px;
}

.space-hint-close {
  position: absolute;
  top: 8px; right: 10px;
  width: 22px; height: 22px;
  border: none; background: transparent;
  color: #b45309; font-size: 18px; line-height: 1;
  cursor: pointer; border-radius: 50%;
  transition: all 0.2s;
  display: flex; align-items: center; justify-content: center;
}

.space-hint-close:hover { background: #fde68a; color: #78350f; }

.space-hint-confirm {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  min-width: 220px;
  background: #ffffff;
  border: 1px solid #fde68a;
  border-radius: 10px;
  box-shadow: 0 10px 28px rgba(7, 89, 133, 0.18);
  padding: 10px 12px;
  z-index: 30;
}

.space-hint-confirm-text {
  font-size: 13px;
  color: #78350f;
  font-weight: 600;
  margin-bottom: 8px;
}

.space-hint-confirm-actions {
  display: flex;
  gap: 8px;
}

.space-hint-confirm-btn {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid #e0f2fe;
  border-radius: 7px;
  background: #f0f9ff;
  color: #0369a1;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
  white-space: nowrap;
}

.space-hint-confirm-btn:hover {
  background: #e0f2fe;
  color: #0284c7;
}

.space-hint-confirm-btn.ghost {
  background: #fff;
  border-color: #fde68a;
  color: #b45309;
}

.space-hint-confirm-btn.ghost:hover {
  background: #fef3c7;
  color: #92400e;
}

.jp-input-area { position: relative; padding: 12px 0; width: 100%; }
.jp-words { display: flex; flex-wrap: wrap; justify-content: center; gap: clamp(12px, 2vw, 30px); min-height: 90px; }

.jp-word {
  display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
  min-height: clamp(80px, 10vw, 108px);
  padding: 0 8px;
  border-bottom: 4px solid #bae6fd;
  font-size: clamp(28px, 4vw, 48px);
  color: #075985;
  transition: all 0.2s;
  font-family: "Noto Sans JP", "JetBrains Mono", monospace;
  word-break: break-all;
}

.jp-word.incorrect { border-bottom-color: #ef4444; color: #ef4444; }

.jp-word.active {
  border-bottom-color: #0ea5e9;
}

.jp-word.locked { border-bottom-color: #10b981; color: #059669; }

.jp-word.incorrect.editing {
  border-bottom-color: #f59e0b;
  color: #f59e0b;
}

.jp-word-input { line-height: 1; }
.jp-word-answer { font-size: clamp(12px, 1.5vw, 19px); color: #ef4444; margin-top: 6px; }

.jp-hidden-input {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  width: 100%; height: 100%;
  opacity: 0; cursor: text;
  font-size: 16px;
  touch-action: manipulation;
}

.jp-result-slot {
  width: 100%; min-height: 120px;
  display: flex; flex-direction: column;
  justify-content: flex-end; align-items: center;
}

.jp-result {
  padding: clamp(20px, 2.6vw, 30px);
  border-radius: 20px; text-align: center;
  font-weight: 600;
  width: 100%; box-sizing: border-box; word-break: break-word;
  background: #ffffff;
  border: 1px solid #e0f2fe;
  box-shadow: 0 6px 20px rgba(186, 230, 253, 0.16);
}

.jp-result-status {
  display: block;
  font-size: clamp(16px, 2vw, 20px);
  line-height: 1.7;
}

.jp-result.correct { border-color: #a7f3d0; box-shadow: 0 6px 20px rgba(110, 231, 183, 0.22); }
.jp-result.correct .jp-result-status { color: #059669; }

.jp-result.wrong { border-color: #fecaca; box-shadow: 0 6px 20px rgba(252, 165, 165, 0.22); }
.jp-result.wrong .jp-result-status { color: #dc2626; }

.jp-result kbd {
  display: inline-block; padding: 2px 8px; background: #f5fbff;
  border: 1px solid #e0f2fe; border-radius: 6px;
  font-family: ui-monospace, "SF Mono", "Consolas", "Courier New", monospace;
  font-size: 0.8em; font-weight: 600;
  color: #0369a1; margin: 0 4px;
  box-shadow: 0 2px 0 #e0f2fe;
}

.jp-answer {
  font-size: clamp(24px, 3vw, 45px);
  margin: 16px 0 0; padding-top: 14px;
  border-top: 1px dashed #e0f2fe;
  color: #075985;
  font-family: "Yu Gothic UI", "Meiryo", "Hiragino Kaku Gothic ProN", "Hiragino Sans GB", "Noto Sans JP", sans-serif;
  font-weight: 400; word-break: break-word;
}

.jp-answer ruby rt { font-size: 0.45em; color: #38bdf8; }

.jp-answer-romaji {
  font-size: clamp(24px, 3vw, 45px);
  margin: 16px 0 0; padding-top: 14px;
  border-top: 1px dashed #e0f2fe;
  color: #075985;
  font-family: ui-monospace, "SF Mono", "Consolas", "Courier New", monospace;
  font-weight: 600; letter-spacing: 3px; word-break: break-all;
}

.jp-actions {
  display: flex; justify-content: center;
  gap: clamp(8px, 1vw, 18px); flex-wrap: wrap;
  margin-top: clamp(24px, 4vw, 60px); width: 100%;
}

.jp-btn {
  display: inline-flex; align-items: center; gap: 7px;
  padding: clamp(10px, 1.5vw, 18px) clamp(18px, 2.5vw, 36px);
  font-size: clamp(14px, 1.6vw, 22px); font-weight: 500;
  border: 3px solid #e8f6ff; border-radius: 18px;
  background: #fff; cursor: pointer;
  transition: all 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  color: #0369a1; font-family: inherit; white-space: nowrap;
}

.jp-btn:hover {
  background: #f5fbff; border-color: #bae6fd; color: #0284c7;
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(186, 230, 253, 0.25);
}

.jp-btn:active { transform: translateY(0) scale(0.98); }

.jp-btn.primary {
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
  color: #075985; border-color: transparent;
  box-shadow: 0 8px 28px rgba(186, 230, 253, 0.4);
}

.jp-btn.primary:hover {
  background: linear-gradient(135deg, #bae6fd 0%, #7dd3fc 100%);
  box-shadow: 0 10px 32px rgba(186, 230, 253, 0.55);
}

.jp-btn.next {
  background: linear-gradient(135deg, #6ee7b7 0%, #34d399 100%);
  color: #fff; border-color: transparent;
  box-shadow: 0 8px 28px rgba(52, 211, 153, 0.35);
}

.jp-btn.next:hover {
  background: linear-gradient(135deg, #34d399 0%, #10b981 100%);
  box-shadow: 0 10px 32px rgba(52, 211, 153, 0.45);
}

.shortcut {
  font-size: clamp(10px, 1vw, 15px);
  padding: 2px 7px; background: rgba(255, 255, 255, 0.5);
  border-radius: 6px; font-family: monospace;
}

.jp-btn:not(.primary):not(.next) .shortcut {
  background: #f0f9ff; color: #7dd3fc;
}

.jp-tts-tip {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  box-sizing: border-box;
  margin-top: 12px;
  padding: 12px 16px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 14px;
  font-size: clamp(12px, 1.2vw, 14px);
  line-height: 1.6;
  color: #92400e;
}

.jp-tts-tip-text {
  flex: 1;
}

.jp-tts-tip-link {
  color: #b45309;
  font-weight: 600;
  text-decoration: underline;
}

.jp-tts-tip-close {
  flex-shrink: 0;
  border: none;
  background: transparent;
  color: #b45309;
  font-size: 14px;
  cursor: pointer;
  padding: 0 2px;
  font-family: inherit;
}

.jp-answer-tip {
  padding: clamp(16px, 2vw, 30px);
  background: linear-gradient(135deg, #f5fbff 0%, #e8f6ff 100%);
  border: 1px solid #e0f2fe; border-radius: 21px;
  text-align: center; font-size: clamp(24px, 3vw, 42px);
  color: #075985; font-family: "Yu Gothic UI", "Meiryo", "Hiragino Kaku Gothic ProN", "Hiragino Sans GB", "Noto Sans JP", sans-serif;
  width: 100%; box-sizing: border-box; word-break: break-word;
}

.jp-answer-tip ruby rt { font-size: 0.45em; color: #0284c7; }

.tip-romaji {
  font-family: ui-monospace, "SF Mono", "Consolas", "Courier New", monospace;
  font-weight: 600; letter-spacing: 4px; color: #0284c7;
}

.pop-enter-active { animation: popIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
.pop-leave-active { transition: opacity 0.15s; }
.pop-leave-to { opacity: 0; }

@keyframes popIn {
  0% { opacity: 0; transform: scale(0.9) translateY(-8px); }
  100% { opacity: 1; transform: scale(1) translateY(0); }
}

.jp-loading { text-align: center; color: #999; padding: 60px 0; }

.jp-all-mastered {
  text-align: center;
  padding: 60px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.all-mastered-icon { font-size: 64px; }
.all-mastered-title { font-size: 28px; color: #075985; margin: 0; }
.all-mastered-desc { font-size: 15px; color: #7dd3fc; margin: 0 0 8px; }

@media (max-width: 768px) {
  .jp-game-wrap { padding: 16px 12px 32px; }
  .jp-main { gap: 16px; }
  .jp-chinese { padding: 12px 0 4px; letter-spacing: 2px; }
  .jp-words { gap: 12px; min-height: 70px; }
  .jp-word { padding: 0 5px; border-bottom-width: 3px; }
  .jp-word-answer { font-size: 12px; margin-top: 3px; }
  .jp-result-slot { min-height: 96px; }
  .jp-result { border-radius: 16px; padding: 16px; }
  .jp-actions { margin-top: 20px; gap: 8px; }
  .jp-btn {
    padding: 10px 16px; font-size: 14px;
    border-radius: 12px; border-width: 2px; gap: 5px;
    flex: 1 1 calc(50% - 4px); justify-content: center;
  }
  .shortcut { display: none; }

  .space-hint { padding: 10px 36px 10px 14px; gap: 8px; }
  .space-hint-icon { font-size: 18px; }
  .space-hint-text { font-size: 12px; }
  .space-hint-text .key { font-size: 11px; padding: 1px 6px; }
}

@media (max-width: 480px) {
  .jp-chinese { font-size: 28px; }
  .jp-word { font-size: 26px; min-height: 64px; }
  .jp-answer-romaji { letter-spacing: 1px; }
  .space-hint-text { font-size: 11px; line-height: 1.5; }
  .space-hint-text .key { margin: 0 1px; }
}

/* ===== 答完后的答案卡片：统一外观 + 可点单词看词卡（2026-12-26） ===== */
.jp-result.jp-answer-card {
  background: linear-gradient(180deg, #ffffff 0%, var(--jp-surface-soft) 100%);
  padding: clamp(16px, 2vw, 24px) clamp(16px, 2.4vw, 30px) clamp(18px, 2.2vw, 26px);
  transition:
    border-color var(--jp-dur-base) var(--jp-ease-out),
    box-shadow var(--jp-dur-base) var(--jp-ease-out);
}
.jp-answer-card .jp-result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px 16px;
  flex-wrap: wrap;
  text-align: left;
}
.jp-answer-card .jp-result-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: clamp(14px, 1.5vw, 18px);
  line-height: 1.6;
}
.jp-answer-card .jp-result-sub {
  font-size: 12px;
  font-weight: 500;
  color: var(--jp-text-3);
  white-space: nowrap;
}
.jp-answer-words {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: baseline;
  gap: 2px 4px;
  margin: 10px 0 0;
  padding: 10px 0 0;
  border-top: 1px dashed #dbeefe;
}
.jp-answer-word {
  display: inline-block;
  padding: 2px 10px 4px;
  border: 1px solid transparent;
  border-radius: 12px;
  color: var(--jp-primary-deep);
  font-weight: 400;
  cursor: pointer;
  user-select: none;
  transition:
    background-color var(--jp-dur-fast) var(--jp-ease-out),
    color var(--jp-dur-fast) var(--jp-ease-out),
    border-color var(--jp-dur-fast) var(--jp-ease-out),
    transform var(--jp-dur-fast) var(--jp-ease-out);
}
.jp-answer-word:hover {
  background: var(--jp-primary-softer);
  border-color: var(--jp-primary-soft);
  color: var(--jp-primary-strong);
  transform: translateY(-1px);
}
.jp-answer-word:active {
  transform: scale(0.96);
}
.jp-answer-word.is-open {
  background: var(--jp-primary-soft);
  border-color: var(--jp-primary);
  color: var(--jp-primary-deep);
}
.jp-answer-word:focus-visible {
  outline: 2px solid rgba(14, 165, 233, 0.55);
  outline-offset: 2px;
}
.jp-answer-word ruby rt {
  pointer-events: none;
}
.jp-answer-wordcard {
  margin-top: 14px;
  text-align: left;
  animation: jp-rise var(--jp-dur-base) var(--jp-ease-out) both;
}

@media (max-width: 768px) {
  .jp-answer-card .jp-result-head {
    justify-content: center;
    text-align: center;
  }
  .jp-answer-word {
    padding: 2px 6px 3px;
  }
}
</style>
