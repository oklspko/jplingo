<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="study-container">
        <header class="study-header">
          <a href="/jp-home" class="study-back">← 课程列表</a>
          <div class="study-head-row">
            <div class="study-head-text">
              <span v-if="packTitle" class="study-pack">{{ packTitle }}</span>
              <h1 class="study-title">{{ courseTitle || "课程" }}</h1>
            </div>
            <a class="study-enter" :href="gameUrl">进入练习 →</a>
          </div>
          <p class="study-meta">
            学习 {{ uniqueStatements.length }} 项 · 练习 {{ practiceCount }} 题
          </p>
          <p v-if="preloadText" class="study-preload">{{ preloadText }}</p>
        </header>

        <div v-if="loading" class="study-loading">加载中…</div>

        <template v-else>
          <div v-if="statements.length === 0" class="study-empty">暂无学习内容</div>

          <template v-else>
            <nav class="study-nav">
              <a v-if="hasPrev" class="study-nav-link" :href="prevUrl">← 上一课</a>
              <span v-else class="study-nav-link disabled">← 上一课</span>
              <a v-if="hasNext" class="study-nav-link" :href="nextUrl">下一课 →</a>
              <span v-else class="study-nav-link disabled">下一课 →</span>
            </nav>

            <div class="study-list">
              <div
                v-for="(stmt, i) in uniqueStatements"
                :key="stmt.id"
                class="study-entry"
                :style="{ animationDelay: Math.min(i, 16) * 22 + 'ms' }"
              >
                <div
                  class="study-card"
                  :class="{
                    'study-card--clickable': wordCardEnabled || isGrowing,
                    'study-card--open': wordCardEnabled && expandedId === stmt.id,
                    'study-card--speaking': isGrowing && speakingSentenceId === stmt.id,
                  }"
                  :role="wordCardEnabled || isGrowing ? 'button' : undefined"
                  :tabindex="wordCardEnabled || isGrowing ? 0 : undefined"
                  :aria-expanded="wordCardEnabled ? expandedId === stmt.id : undefined"
                  @click="onStudyCardClick(stmt)"
                  @keydown.enter.prevent="onStudyCardClick(stmt)"
                  @keydown.space.prevent="onStudyCardClick(stmt)"
                >
                  <span class="study-index">{{ i + 1 }}</span>
                  <div class="study-body">
                    <div class="study-jp">
                      <template v-if="isGrowing && isSentenceStmt(stmt)">
                        <ruby
                          v-for="(t, ti) in stmt.tokens"
                          :key="ti"
                          class="study-token study-token--clickable"
                          role="button"
                          tabindex="0"
                          :title="`查看「${t.text}」的单词卡`"
                          :aria-label="`查看 ${t.text} 的单词卡`"
                          @click.stop="openTokenCard(t)"
                          @keydown.enter.prevent.stop="openTokenCard(t)"
                          @keydown.space.prevent.stop="openTokenCard(t)"
                        >{{ t.text }}<rt>{{ t.kana }}</rt></ruby>
                      </template>
                      <template v-else-if="stmt.japanese !== stmt.kana">
                        <ruby v-for="(t, ti) in stmt.tokens" :key="ti">
                          {{ t.text }}<rt>{{ t.kana }}</rt>
                        </ruby>
                      </template>
                      <template v-else>{{ stmt.japanese }}</template>
                    </div>
                    <div v-if="!isSingleKana" class="study-zh">{{ stmt.chinese }}</div>
                  </div>
                  <span v-if="wordCardEnabled && cardFor(stmt)" class="study-expand-hint" aria-hidden="true">
                    {{ expandedId === stmt.id ? "单词卡 ▲" : "单词卡 ▼" }}
                  </span>
                  <span
                    v-if="isGrowing"
                    class="study-grow-hint"
                    :class="{ 'is-speaking': speakingSentenceId === stmt.id }"
                    aria-hidden="true"
                  >
                    {{ isSentenceStmt(stmt) ? (speakingSentenceId === stmt.id ? "🔊 朗读中…" : "🔊 点击朗读") : "单词卡 ▼" }}
                  </span>
                </div>
                <div
                  v-if="wordCardEnabled && expandedId === stmt.id && expandedCard"
                  class="study-word-panel"
                >
                  <JpWordFunctionalCard
                    :card="expandedCard"
                    layout="inline"
                    :playing="speakingId === expandedCard.id"
                    :accents="pitchAccentsFor(expandedCard)"
                    @speak="speakCard"
                    @details="openDetail"
                  />
                </div>
              </div>
            </div>

            <div class="study-footer">
              <a class="study-enter" :href="gameUrl">进入练习 →</a>
            </div>
          </template>
        </template>
      </div>
    </main>

    <JpWordDetailDialog
      v-if="detailCard"
      :card="detailCard"
      :examples="detailExamples"
      :source="examplesSource"
      :playing="speakingId === detailCard.id"
      :playing-example-id="speakingExampleId"
      :accents="pitchAccentsFor(detailCard)"
      :base-word="baseWordInfo"
      @close="closeDetail"
      @speak="speakCard"
      @speak-example="speakExample"
      @open-base="openBaseWord"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import JpWordFunctionalCard from "~/components/jp/JpWordFunctionalCard.vue";
import JpWordDetailDialog from "~/components/jp/JpWordDetailDialog.vue";
import {
  fetchCoursePacks,
  fetchCourse,
  dedupeStatements,
  getPracticeCount,
  buildPracticeOrder,
  isMixedCourse,
  isVocabPack,
  isCycleTestPack,
  cycleTestCount,
} from "~/composables/jp/useJpCourses";
import { isSingleKanaCourseId } from "~/composables/jp/useJpRomaji";
import { preloadJapaneseInOrder, preloadProgress, speakJapanese, speakJapaneseWord } from "~/composables/jp/useJpSound";
import { fetchDataJson } from "~/composables/jp/useJpData";
import { lookupPitchAccents, type PitchAccentFile } from "~/utils/jpPitchAccent";
import {
  buildDictWordCards,
  cleanWordSurface,
  normalizeDictText,
  wordCardId,
  type DictLevel,
  type DictWordCard,
  type DictWordExample,
  type DictWordExampleFile,
  type DictWordExampleSource,
  type DictWordRow,
} from "~/utils/jpWordCards";
import { speechTextForStatement } from "~/utils/jpTtsText";
import { guessDictionaryForms } from "~/utils/jpConjugation";
import { getImportedPacks, refreshImportedCoursesFromDict } from "~/composables/jp/useJpImportedPacks";
import type { JpStatement } from "~/types/jp";

const route = useRoute();

const coursePackId = computed(() => route.params.coursePackId as string);
const courseId = computed(() => route.params.id as string);
const isSingleKana = computed(() => isSingleKanaCourseId(courseId.value));

const statements = ref<JpStatement[]>([]);
const courseTitle = ref("");
const packTitle = ref("");
const loading = ref(true);

const allCourses = ref<string[]>([]);
const courseIndex = ref(-1);
const hasPrev = computed(() => courseIndex.value > 0);
const hasNext = computed(
  () => courseIndex.value >= 0 && courseIndex.value < allCourses.value.length - 1,
);

const prevUrl = computed(
  () => `/jp-study/${coursePackId.value}/${allCourses.value[courseIndex.value - 1]}`,
);
const nextUrl = computed(
  () => `/jp-study/${coursePackId.value}/${allCourses.value[courseIndex.value + 1]}`,
);
const gameUrl = computed(() => `/jp-game/${coursePackId.value}/${courseId.value}`);

// 高考单词课同一词循环 3 遍，学习页按词去重展示
const uniqueStatements = computed<JpStatement[]>(() => dedupeStatements(statements.value));

// 练习题数：词汇课（含无分类测试）现在走「循环测试」——每词先排一次，
// 是否追加取决于答题情况，所以列表/题数按「词数（每词 1 遍）」显示。
const practiceCount = computed(() => {
  const st = statements.value;
  // 循环测试课程（词汇包 / 五十音 / 导入的单词课程）：题数 = 去重词数（高考 30 词 → 30 题，不再 90）
  if (isCycleTestPack(coursePackId.value, st)) return cycleTestCount(st);
  return getPracticeCount(coursePackId.value, st);
});

// ===== 单词课（jp-gaokao / jp-n5..jp-n1）：点击词条 → 原位展开单词卡（2026-12-26） =====
const isVocab = computed(() => isVocabPack(coursePackId.value));
// 2026-12-31：导入的单词型课程（教材分课单词等）也启用「点击词条 → 单词卡」
const isImportedWordCourse = computed(() => {
  if (isVocab.value || isGrowing.value || isSingleKana.value) return false;
  const st = statements.value;
  if (!st.length || !st.every((x) => (x.tokens?.length || 1) <= 1)) return false;
  return getImportedPacks().some((pk) => pk.id === coursePackId.value);
});
const wordCardEnabled = computed(() => isVocab.value || isImportedWordCourse.value);
// 句子生长课程（jp-growing）：句子点击朗读，句中单词可点击弹单词卡（2026-12-30）
const isGrowing = computed(() => coursePackId.value === "jp-growing");
const dictLevels = ref<DictLevel[]>([]);
const dictLoaded = ref(false);
const dictLoading = ref(false);
const cardsById = ref<Map<string, DictWordCard>>(new Map());
const examplesByCard = ref<Record<string, DictWordExampleFile["examples"][string]>>({});
const examplesSource = ref<DictWordExampleSource | null>(null);
const pitchAccentFile = ref<PitchAccentFile | null>(null);
const expandedId = ref<string | null>(null);
const detailId = ref<string | null>(null);
const speakingId = ref("");
const speakingExampleId = ref<number | null>(null);
const runtimeConfig = useRuntimeConfig();
const wordTtsUrl = String(runtimeConfig.public.wordTtsUrl || "");

/** 词条 → 词卡 id（和 jpWordCards.buildDictWordCards 用同一套清洗/归一化） */
function cardIdFor(stmt: JpStatement): string {
  const surface = cleanWordSurface(stmt.japanese);
  const reading = normalizeDictText(stmt.kana) || surface;
  return wordCardId(surface, reading);
}

function cardFor(stmt: JpStatement): DictWordCard | null {
  const direct = cardsById.value.get(cardIdFor(stmt));
  if (direct) return direct;
  // 2026-12-31：导入单词课程里的变形词（泊まります → 泊まる）→ 用去活用找原型词卡
  for (const bg of guessDictionaryForms(stmt.japanese, stmt.kana)) {
    for (const c of cardsById.value.values()) if (c.surface === bg.surface) return c;
  }
  return null;
}

const expandedCard = computed<DictWordCard | null>(() => {
  const stmt = uniqueStatements.value.find((s) => s.id === expandedId.value);
  return stmt ? cardFor(stmt) : null;
});

/** 词典数据懒加载：点开第一张单词卡时才拉（words.json ~4.7MB，别拖慢学习页首屏） */
async function loadDictOnce(): Promise<void> {
  if (dictLoaded.value || dictLoading.value) return;
  dictLoading.value = true;
  try {
    const [wordsData, examplesData, accentsData] = await Promise.all([
      fetchDataJson<{ levels?: DictLevel[]; words?: DictWordRow[] }>("dict/words.json"),
      fetchDataJson<DictWordExampleFile>("dict/word-examples.json").catch(() => null),
      fetchDataJson<PitchAccentFile>("dict/word-accents.json").catch(() => null),
    ]);
    dictLevels.value = wordsData.levels || [];
    const cards = buildDictWordCards(wordsData.words || [], dictLevels.value);
    const map = new Map<string, DictWordCard>();
    for (const card of cards) map.set(card.id, card);
    cardsById.value = map;
    examplesByCard.value = examplesData?.examples || {};
    examplesSource.value = examplesData?.source || null;
    pitchAccentFile.value = accentsData || null;
    dictLoaded.value = true;
  } catch (err) {
    console.warn("加载词库数据失败（学习页单词卡暂不可用）：", err);
  } finally {
    dictLoading.value = false;
  }
}

async function onStudyCardClick(stmt: JpStatement): Promise<void> {
  if (wordCardEnabled.value) {
    if (!dictLoaded.value) await loadDictOnce();
    if (!cardFor(stmt)) return; // 没有对应词卡就不展开
    expandedId.value = expandedId.value === stmt.id ? null : stmt.id;
    return;
  }
  if (!isGrowing.value) return;
  // 句子生长：句子点击朗读；单词（tokens 只有一个词）点击弹单词卡
  if (isSentenceStmt(stmt)) {
    await speakSentence(stmt);
    return;
  }
  await openTokenCard({ text: stmt.japanese, kana: stmt.kana }, stmt.chinese);
}

/** tokens > 1 视为句子，其余为单词（与 useJpCourses.splitWordsAndSentences 同口径） */
function isSentenceStmt(stmt: JpStatement): boolean {
  return (stmt.tokens?.length || 1) > 1;
}

const speakingSentenceId = ref<string | null>(null);
// 2026-12-31：句子生长里变形词（食べます/食べました/飲んで…）→ 关联其原型词卡（食べる…）
const baseWordInfo = ref<{ id: string; surface: string; reading: string } | null>(null);
let sentenceTimer: ReturnType<typeof setTimeout> | null = null;
function clearSentenceTimer(): void {
  if (sentenceTimer) {
    clearTimeout(sentenceTimer);
    sentenceTimer = null;
  }
}

/** 句子点击朗读（句子生长学习页 2026-12-30） */
async function speakSentence(stmt: JpStatement): Promise<void> {
  clearSentenceTimer();
  clearSpeakingTimer();
  speakingId.value = "";
  speakingExampleId.value = null;
  speakingSentenceId.value = stmt.id;
  try {
    await speakJapanese(speechTextForStatement(stmt));
  } catch (err) {
    console.warn("播放句子发音失败：", err);
  }
  if (speakingSentenceId.value !== stmt.id) return;
  sentenceTimer = setTimeout(() => {
    if (speakingSentenceId.value === stmt.id) speakingSentenceId.value = null;
    sentenceTimer = null;
  }, 600);
}

/**
 * 点击单词 → 弹出单词卡（句子生长学习页 2026-12-30）
 * 优先查词库（写法+读音精确）；词库没有（活用形 / 未收录）→ 用本课单词释义合成一张极简词卡，保证点了有反馈。
 */
async function openTokenCard(t: { text: string; kana: string }, passedMeaning?: string): Promise<void> {
  if (!dictLoaded.value) await loadDictOnce();
  const surface = cleanWordSurface(t.text);
  const reading = normalizeDictText(t.kana) || surface;
  const id = wordCardId(surface, reading);
  let card: DictWordCard | null = cardsById.value.get(id) || null;
  let cardFromDict = !!card;
  if (!card) {
    const all = [...cardsById.value.values()];
    card = all.find((c) => c.surface === surface) || null;
    if (card) cardFromDict = true;
  }
  if (!card) {
    const wordStmt = uniqueStatements.value.find(
      (s) => s.japanese === t.text && (s.tokens?.length || 1) <= 1,
    );
    const meaning = passedMeaning || wordStmt?.chinese || "";
    card = {
      id,
      surface,
      reading,
      showReading: reading !== surface,
      audioText: reading || surface,
      meanings: meaning ? [meaning] : [],
      category: "",
      categories: [],
      pos: [],
      levelIds: [],
      levelLabels: [],
      isAffix: false,
      rawKanji: [surface],
    };
    const next = new Map(cardsById.value);
    next.set(id, card);
    cardsById.value = next;
  }
  // ===== 变形 → 原型 关联（句子生长课程） =====
  baseWordInfo.value = null;
  if (!cardFromDict && isGrowing.value) {
    const allCards = [...cardsById.value.values()];
    for (const bg of guessDictionaryForms(t.text, t.kana)) {
      const hit = allCards.find((c) => c.surface === bg.surface);
      if (hit) {
        baseWordInfo.value = { id: hit.id, surface: hit.surface, reading: hit.reading };
        break;
      }
    }
  }
  clearSpeakingTimer();
  speakingId.value = "";
  speakingExampleId.value = null;
  detailId.value = card.id;
}

/** 打开「原形」单词卡（由词卡里点击 原形 触发） */
function openBaseWord(): void {
  const b = baseWordInfo.value;
  if (!b) return;
  baseWordInfo.value = null;
  detailId.value = b.id;
}

function openDetail(card: DictWordCard): void {
  baseWordInfo.value = null;
  speakingExampleId.value = null;
  detailId.value = card.id;
}

function closeDetail(): void {
  detailId.value = null;
  baseWordInfo.value = null;
}

const detailCard = computed(() =>
  detailId.value ? cardsById.value.get(detailId.value) || null : null,
);
const detailExamples = computed(() =>
  detailCard.value ? examplesByCard.value[detailCard.value.id] || [] : [],
);

function pitchAccentsFor(card: DictWordCard): number[] {
  return lookupPitchAccents(pitchAccentFile.value, card.surface, card.reading);
}

let speakingTimer: ReturnType<typeof setTimeout> | null = null;
function clearSpeakingTimer(): void {
  if (speakingTimer) {
    clearTimeout(speakingTimer);
    speakingTimer = null;
  }
}

async function speakCard(card: DictWordCard): Promise<void> {
  clearSpeakingTimer();
  clearSentenceTimer();
  speakingSentenceId.value = null;
  speakingExampleId.value = null;
  speakingId.value = card.id;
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
  if (speakingId.value !== card.id) return;
  speakingTimer = setTimeout(() => {
    if (speakingId.value === card.id) speakingId.value = "";
    speakingTimer = null;
  }, 600);
}

async function speakExample(example: DictWordExample): Promise<void> {
  const exampleId = example.jaId;
  clearSpeakingTimer();
  speakingId.value = "";
  speakingExampleId.value = exampleId;
  try {
    await speakJapanese(example.japanese);
  } catch (err) {
    console.warn("播放例句发音失败：", err);
  }
  if (speakingExampleId.value !== exampleId) return;
  speakingTimer = setTimeout(() => {
    if (speakingExampleId.value === exampleId) speakingExampleId.value = null;
    speakingTimer = null;
  }, 600);
}

onBeforeUnmount(() => {
  clearSpeakingTimer();
  clearSentenceTimer();
});

onMounted(async () => {
  const packId = coursePackId.value;
  const id = courseId.value;
  // 2026-12-31：打开导入课程时做一次「词库检索更新」（旧导入也会被刷新为词库释义）
  if (getImportedPacks().some((pk) => pk.id === packId)) {
    try {
      await refreshImportedCoursesFromDict();
    } catch {}
  }
  try {
    const packs = await fetchCoursePacks();
    const pack = packs.find((p) => p.id === packId);
    if (pack) {
      packTitle.value = pack.title;
      allCourses.value = pack.courses || [];
      courseIndex.value = allCourses.value.indexOf(id);
    }
  } catch {}
  try {
    const data = await fetchCourse(packId, id);
    statements.value = data.statements || [];
    courseTitle.value = data.title || id;
    // 提前把这一课的语音按练习顺序合成好：APK 里没有预生成音频，练习页要当场合成就得等几秒
    startAudioPreload(packId, data.statements || []);
  } catch (err) {
    console.error("加载课程失败：", err);
  } finally {
    loading.value = false;
  }
});

/** 学习页提前预加载：顺序 = 练习页实际出题顺序（词汇课每词 1 遍，循环追加发生在练习页） */
function startAudioPreload(packId: string, list: JpStatement[]) {
  const ordered = buildPracticeOrder(
    packId,
    list,
    6,
    isVocabPack(packId) ? 1 : undefined,
  );
  preloadJapaneseInOrder(ordered.map((s) => speechTextForStatement(s)));
}

const preloadText = computed(() => {
  const { done, total } = preloadProgress.value;
  if (!total) return "";
  if (done >= total) return "🔊 本课语音已提前准备好";
  return `🔊 正在提前准备语音 ${done}/${total}`;
});
</script>

<style scoped>
.jp-page-wrap {
  min-height: 100vh;
  background: linear-gradient(135deg, #f8fcff 0%, #f5fbff 40%, #fbfeff 100%);
}

.jp-page-main {
  margin-left: 220px;
  min-height: 100vh;
}

@media (max-width: 768px) {
  .jp-page-main {
    margin-left: 0;
  }
}

.study-container {
  max-width: 820px;
  margin: 0 auto;
  padding: 48px 28px 80px;
}

/* ===== 头部 ===== */
.study-header {
  margin-bottom: 28px;
}

.study-back {
  display: inline-block;
  font-size: 13px;
  color: #7dd3fc;
  text-decoration: none;
  margin-bottom: 14px;
  transition: color 0.2s;
}

.study-back:hover {
  color: #0284c7;
}

.study-head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}

.study-pack {
  display: inline-block;
  padding: 3px 12px;
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
  color: #075985;
  font-size: 12px;
  font-weight: 600;
  border-radius: 10px;
  margin-bottom: 8px;
}

.study-title {
  font-size: 30px;
  margin: 0;
  color: #075985;
  font-weight: 700;
  letter-spacing: 1px;
}

.study-meta {
  margin: 10px 0 0;
  font-size: 13px;
  color: #7dd3fc;
}

/* ===== 进入练习按钮 ===== */
.study-enter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 12px 26px;
  font-size: 16px;
  font-weight: 600;
  border-radius: 14px;
  text-decoration: none;
  color: #075985;
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
  border: 1px solid transparent;
  box-shadow: 0 8px 28px rgba(186, 230, 253, 0.4);
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  white-space: nowrap;
}

.study-enter:hover {
  background: linear-gradient(135deg, #bae6fd 0%, #7dd3fc 100%);
  transform: translateY(-2px);
  box-shadow: 0 10px 32px rgba(186, 230, 253, 0.55);
}

.study-loading,
.study-empty {
  text-align: center;
  color: #7dd3fc;
  padding: 80px 0;
  font-size: 15px;
}

/* 语音提前准备进度（练习页要当场合成就得等，所以在学习页先备好） */
.study-preload {
  margin: 8px 0 0;
  font-size: 13px;
  color: #0284c7;
}

/* ===== 上下课导航 ===== */
.study-nav {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}

.study-nav-link {
  font-size: 14px;
  color: #0369a1;
  text-decoration: none;
  padding: 8px 16px;
  border: 1px solid #e0f2fe;
  border-radius: 10px;
  background: #ffffff;
  transition: all 0.2s;
}

.study-nav-link:hover {
  border-color: #bae6fd;
  color: #0284c7;
  background: #f5fbff;
}

.study-nav-link.disabled {
  color: #bae6fd;
  background: #f8fcff;
  cursor: not-allowed;
}

/* ===== 学习卡片列表 ===== */
.study-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.study-card {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 18px 20px;
  background: #ffffff;
  border: 1px solid #e8f6ff;
  border-radius: 14px;
  box-shadow: 0 2px 12px rgba(186, 230, 253, 0.12);
  transition: all 0.2s;
}

.study-card:hover {
  border-color: #bae6fd;
  box-shadow: 0 6px 20px rgba(125, 211, 252, 0.22);
  transform: translateY(-1px);
}

.study-index {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
  color: #075985;
  font-size: 13px;
  font-weight: 700;
  border-radius: 9px;
  margin-top: 2px;
}

.study-body {
  flex: 1;
  min-width: 0;
}

.study-jp {
  font-size: 26px;
  color: #075985;
  font-weight: 500;
  line-height: 1.4;
  word-break: break-word;
  font-family: "Yu Gothic UI", "Meiryo", "Hiragino Kaku Gothic ProN", "Hiragino Sans GB", "Noto Sans JP", sans-serif;
}

.study-jp ruby {
  margin-right: 6px;
}

.study-jp ruby rt {
  font-size: 0.42em;
  color: #38bdf8;
  font-weight: 500;
}

.study-zh {
  margin-top: 8px;
  font-size: 15px;
  color: #5b7a8c;
  line-height: 1.6;
}

/* ===== 底部 ===== */
.study-footer {
  margin-top: 32px;
  text-align: center;
}

@media (max-width: 768px) {
  .study-container {
    padding: 28px 16px 64px;
  }

  .study-title {
    font-size: 24px;
  }

  .study-enter {
    padding: 11px 20px;
    font-size: 15px;
  }

  .study-card {
    padding: 14px 16px;
    gap: 12px;
  }

  .study-jp {
    font-size: 22px;
  }

  .study-zh {
    font-size: 14px;
  }
}

/* ===== 单词课：点击词条原位展开单词卡（2026-12-26） ===== */
.study-entry {
  display: flex;
  flex-direction: column;
}
.study-card--clickable {
  cursor: pointer;
}
.study-card--clickable:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.study-card--open {
  border-color: #7dd3fc;
  box-shadow: 0 6px 20px rgba(125, 211, 252, 0.25);
}
.study-expand-hint {
  flex-shrink: 0;
  align-self: center;
  font-size: 12px;
  color: #7dd3fc;
  white-space: nowrap;
}
.study-word-panel {
  margin-top: -2px;
  padding: 14px 16px 18px;
  background: #f8fcff;
  border: 1px solid #d7efff;
  border-top: none;
  border-radius: 0 0 14px 14px;
}


/* ===== 句子生长：句子点击朗读 + 句中单词点击弹词卡（2026-12-30） ===== */
.study-token--clickable {
  cursor: pointer;
  border-radius: 5px;
  transition: background-color 0.15s, color 0.15s;
  padding: 0 1px;
}
.study-token--clickable:hover {
  background: #e0f2fe;
  color: #0369a1;
}
.study-token--clickable:focus-visible {
  outline: 2px solid #38bdf8;
  outline-offset: 2px;
}
.study-grow-hint {
  flex-shrink: 0;
  align-self: center;
  font-size: 12px;
  color: #7dd3fc;
  white-space: nowrap;
  transition: color 0.18s;
}
.study-card--clickable:hover .study-grow-hint {
  color: #0284c7;
}
.study-card--speaking {
  border-color: #7dd3fc;
  box-shadow: 0 6px 20px rgba(125, 211, 252, 0.28);
}
.study-card--speaking .study-grow-hint {
  color: #0284c7;
  font-weight: 600;
}
@media (max-width: 768px) {
  .study-grow-hint {
    font-size: 11px;
  }
}

/* jp-study-motion：统一入场/交互动效（2026-12-26） */
.study-entry {
  animation: jp-rise 0.32s var(--jp-ease-out) both;
}
.study-word-panel {
  animation: jp-rise 0.24s var(--jp-ease-out) both;
}
.study-card--clickable {
  transition:
    border-color var(--jp-dur-base) var(--jp-ease-out),
    box-shadow var(--jp-dur-base) var(--jp-ease-out),
    transform var(--jp-dur-base) var(--jp-ease-out);
}
.study-card--clickable:active {
  transform: translateY(0) scale(0.995);
}
.study-card--clickable:hover .study-expand-hint {
  color: var(--jp-primary-strong);
}
.study-expand-hint {
  transition: color var(--jp-dur-base) var(--jp-ease-out);
}
</style>
