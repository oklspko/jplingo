<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="words-container">
        <header class="words-header">
          <div class="words-header__copy">
            <p class="words-kicker">jplingo / 词库</p>
            <h1>{{ viewMode === "list" ? "单词列表" : "单词卡片" }}</h1>
            <p class="words-subtitle">{{ subtitle }}</p>
          </div>
          <div v-if="!loading && !loadError" class="words-stat" aria-label="词库总量">
            <div class="words-stat__line">
              <strong>{{ formatNumber(cards.length) }}</strong>
              <span>{{ viewMode === "list" ? "个单词" : "张卡片" }}</span>
            </div>
            <small>收录 {{ levels.length }} 个等级词库</small>
          </div>
        </header>

        <section class="word-toolbar" aria-label="搜索与筛选">
          <div class="word-toolbar__top">
            <div class="search-bar">
              <svg
                class="search-icon"
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
              <input
                v-model="query"
                type="text"
                placeholder="搜索日语 / 假名 / 罗马字 / 释义（支持模糊匹配）"
                aria-label="搜索词库"
                autocomplete="off"
                spellcheck="false"
              />
              <button
                v-if="query"
                type="button"
                class="clear-btn"
                aria-label="清除搜索"
                @click="query = ''"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
            </div>

            <button
              v-if="!loading && !loadError"
              type="button"
              class="view-toggle"
              @click="toggleViewMode"
            >
              {{ viewMode === "list" ? "全部展开" : "收起为列表" }}
              <svg
                class="view-toggle__chevron"
                :class="{ 'is-up': viewMode === 'expanded' }"
                viewBox="0 0 24 24"
                width="17"
                height="17"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          </div>

          <div class="filters">
            <div class="filter-row">
              <span class="filter-label">等级</span>
              <button
                type="button"
                class="chip"
                :class="{ active: activeLevel === '' }"
                :aria-pressed="activeLevel === ''"
                @click="setLevel('')"
              >
                全部
                <span class="chip-count">{{ formatNumber(cards.length) }}</span>
              </button>
              <button
                v-for="lv in levels"
                :key="lv.id"
                type="button"
                class="chip"
                :class="{ active: activeLevel === lv.id }"
                :aria-pressed="activeLevel === lv.id"
                @click="setLevel(lv.id)"
              >
                {{ lv.label }}
                <span class="chip-count">{{ formatNumber(countByLevel(lv.id)) }}</span>
              </button>
            </div>
            <div class="filter-row">
              <span class="filter-label">词性</span>
              <button
                type="button"
                class="chip"
                :class="{ active: activeCategory === '' }"
                :aria-pressed="activeCategory === ''"
                @click="setCategory('')"
              >
                全部
                <span class="chip-count">{{ formatNumber(cards.length) }}</span>
              </button>
              <button
                v-for="cat in categories"
                :key="cat"
                type="button"
                class="chip"
                :class="{ active: activeCategory === cat }"
                :aria-pressed="activeCategory === cat"
                @click="setCategory(cat)"
              >
                {{ cat }}
                <span class="chip-count">{{ formatNumber(countByCategory(cat)) }}</span>
              </button>
            </div>
          </div>
        </section>

        <section class="word-content">
          <div v-if="!loading && !loadError" class="word-content__head">
            <span class="word-content__count">
              {{ viewMode === "list" ? `共 ${formatNumber(filteredCards.length)} 个单词` : `共 ${formatNumber(filteredCards.length)} 张卡片` }}
            </span>
            <span v-if="visibleCards.length < filteredCards.length" class="word-content__hint">
              已显示 {{ formatNumber(visibleCards.length) }} 个
            </span>
          </div>

          <div v-if="loading" class="skeleton-grid" aria-label="正在加载词库">
            <div v-for="n in 6" :key="n" class="skeleton-card" aria-hidden="true">
              <span class="skeleton-line skeleton-line--tags"></span>
              <span class="skeleton-line skeleton-line--word"></span>
              <span class="skeleton-line skeleton-line--meaning"></span>
              <span class="skeleton-line skeleton-line--meaning skeleton-line--short"></span>
            </div>
          </div>

          <div v-else-if="loadError" class="state-panel" role="alert">
            <h2>词库加载失败</h2>
            <p>{{ loadError }}</p>
            <button type="button" class="primary-btn" @click="load">重试</button>
          </div>

          <div v-else-if="filteredCards.length === 0" class="state-panel state-panel--empty">
            <h2>没有匹配的单词</h2>
            <p>试试换一个关键词，或清除当前筛选条件。</p>
            <button type="button" class="primary-btn" @click="clearFilters">清除搜索和筛选</button>
          </div>

          <template v-else>
            <ul v-if="viewMode === 'list'" class="word-list">
              <li
                v-for="card in visibleCards"
                :key="card.id"
                class="word-entry"
                :class="{ 'is-expanded': expandedId === card.id }"
              >
                <JpWordListRow
                  :card="card"
                  :expanded="expandedId === card.id"
                  :panel-id="`word-panel-${card.id}`"
                  @toggle="toggleRow(card.id)"
                />
                <div
                  v-if="expandedId === card.id"
                  :id="`word-panel-${card.id}`"
                  class="word-entry__panel"
                >
                  <JpWordFunctionalCard
                    :card="card"
                    layout="inline"
                    :playing="speakingId === card.id"
                    :accents="pitchAccentsFor(card)"
                    @speak="speakCard"
                    @details="openDetail"
                  />
                </div>
              </li>
            </ul>

            <div v-else class="word-card-grid">
              <JpWordFunctionalCard
                v-for="card in visibleCards"
                :key="card.id"
                :card="card"
                layout="grid"
                :playing="speakingId === card.id"
                :accents="pitchAccentsFor(card)"
                @speak="speakCard"
                @details="openDetail"
              />
            </div>

            <div v-if="visibleCards.length < filteredCards.length" class="load-more">
              <button
                type="button"
                class="more-btn"
                @click="visibleCount += PAGE_SIZE"
              >
                加载更多（还剩 {{ formatNumber(filteredCards.length - visibleCards.length) }} 个）
              </button>
            </div>
          </template>
        </section>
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
      @close="closeDetail"
      @speak="speakCard"
      @speak-example="speakExample"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import JpWordListRow from "~/components/jp/JpWordListRow.vue";
import JpWordFunctionalCard from "~/components/jp/JpWordFunctionalCard.vue";
import JpWordDetailDialog from "~/components/jp/JpWordDetailDialog.vue";
import { speakJapanese, speakJapaneseWord } from "~/composables/jp/useJpSound";
import { fetchDataJson } from "~/composables/jp/useJpData";
import { lookupPitchAccents, type PitchAccentFile } from "~/utils/jpPitchAccent";
import {
  buildDictWordCards,
  filterDictWordCards,
  type DictLevel,
  type DictWordCard,
  type DictWordExample,
  type DictWordExampleFile,
  type DictWordExampleSource,
  type DictWordRow,
} from "~/utils/jpWordCards";

const PAGE_SIZE = 48;

// 第二期：单词高低音 TTS 服务地址（NUXT_PUBLIC_WORD_TTS_URL）。留空 = 关闭，仅用原发音链。
const runtimeConfig = useRuntimeConfig();
const wordTtsUrl = String(runtimeConfig.public.wordTtsUrl || "");

type ViewMode = "list" | "expanded";

const loading = ref(true);
const loadError = ref("");
const levels = ref<DictLevel[]>([]);
const categories = ref<string[]>([]);
const words = ref<DictWordRow[]>([]);
const examplesByCard = ref<Record<string, DictWordExampleFile["examples"][string]>>({});
const examplesSource = ref<DictWordExampleSource | null>(null);
const pitchAccentFile = ref<PitchAccentFile | null>(null);

/** 一张词卡的高低声调数据（没有匹配到时为空数组，界面不显示） */
function pitchAccentsFor(card: DictWordCard): number[] {
  return lookupPitchAccents(pitchAccentFile.value, card.surface, card.reading);
}

const query = ref("");
const activeLevel = ref("");
const activeCategory = ref("");
const visibleCount = ref(PAGE_SIZE);
const viewMode = ref<ViewMode>("list");
const expandedId = ref<string | null>(null);
const detailId = ref<string | null>(null);
const speakingId = ref("");
const speakingExampleId = ref<number | null>(null);

const cards = computed(() => buildDictWordCards(words.value, levels.value));

const subtitle = computed(() =>
  viewMode.value === "list"
    ? "每个词只显示单词和意思，先快速扫一遍。"
    : "写法、假名、等级、词性和发音，一眼看清；点「详情」进入完整单词卡。",
);

const filteredCards = computed(() =>
  filterDictWordCards(cards.value, {
    levelId: activeLevel.value,
    category: activeCategory.value,
    query: query.value,
  }),
);

const visibleCards = computed(() =>
  filteredCards.value.slice(0, visibleCount.value),
);

const detailCard = computed(
  () => (detailId.value ? cards.value.find((card) => card.id === detailId.value) || null : null),
);
const detailExamples = computed(() =>
  detailCard.value ? examplesByCard.value[detailCard.value.id] || [] : [],
);

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function countByLevel(id: string): number {
  return cards.value.filter((card) => card.levelIds.includes(id)).length;
}

function countByCategory(cat: string): number {
  return cards.value.filter((card) => card.categories.includes(cat)).length;
}

function resetBrowsingState(): void {
  visibleCount.value = PAGE_SIZE;
  expandedId.value = null;
  detailId.value = null;
}

watch([query, activeLevel, activeCategory], resetBrowsingState);

function setLevel(id: string): void {
  activeLevel.value = id;
}

function setCategory(cat: string): void {
  activeCategory.value = cat;
}

function clearFilters(): void {
  query.value = "";
  activeLevel.value = "";
  activeCategory.value = "";
  resetBrowsingState();
}

function toggleViewMode(): void {
  if (viewMode.value === "list") {
    expandedId.value = null;
    viewMode.value = "expanded";
  } else {
    viewMode.value = "list";
    expandedId.value = null;
    detailId.value = null;
  }
}

function toggleRow(id: string): void {
  if (viewMode.value !== "list") return;
  expandedId.value = expandedId.value === id ? null : id;
}

function openDetail(card: DictWordCard): void {
  detailId.value = card.id;
}

function closeDetail(): void {
  detailId.value = null;
}

function onWindowKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  if (!expandedId.value || detailId.value || viewMode.value !== "list") return;
  const rowId = expandedId.value;
  expandedId.value = null;
  nextTick(() => {
    document.getElementById(`word-row-${rowId}`)?.focus({ preventScroll: true });
  });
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
  speakingExampleId.value = null;
  speakingId.value = card.id;
  try {
    // 第二期：词卡单词优先播服务端按字典音调调整过的音频（保音色）；
    // 未配置服务 / 无音调数据 / 请求失败时，speakJapaneseWord 自动回退原发音链。
    const accents = pitchAccentsFor(card);
    await speakJapaneseWord(card.audioText || card.reading, {
      accent: accents[0],
      baseUrl: wordTtsUrl,
      surface: card.surface,
    });
  } catch (err) {
    console.warn("播放词库发音失败：", err);
  }
  if (speakingId.value !== card.id) return; // 已被另一次播放接管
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
    // 例句按整句发音（日文原文），同样走四级回退链
    await speakJapanese(example.japanese);
  } catch (err) {
    console.warn("播放例句发音失败：", err);
  }
  if (speakingExampleId.value !== exampleId) return; // 已被另一次播放接管
  speakingTimer = setTimeout(() => {
    if (speakingExampleId.value === exampleId) speakingExampleId.value = null;
    speakingTimer = null;
  }, 600);
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = "";
  try {
    const [wordsData, examplesData, accentsData] = await Promise.all([
      fetchDataJson<{
        levels?: DictLevel[];
        categories?: string[];
        words?: DictWordRow[];
      }>("dict/words.json"),
      fetchDataJson<DictWordExampleFile>("dict/word-examples.json").catch((err) => {
        // 例句是增强信息：它失败时词库仍应可用，只是卡片层不显示例句。
        console.warn("例句数据加载失败，词库仍可浏览：", err);
        return null;
      }),
      fetchDataJson<PitchAccentFile>("dict/word-accents.json").catch((err) => {
        // 音调是增强信息：加载失败时词库照常展示，只是不显示高低音。
        console.warn("高低音数据加载失败，词库仍可浏览：", err);
        return null;
      }),
    ]);

    levels.value = wordsData.levels || [];
    categories.value = wordsData.categories || [];
    words.value = wordsData.words || [];
    examplesByCard.value = examplesData?.examples || {};
    examplesSource.value = examplesData?.source || null;
    pitchAccentFile.value = accentsData || null;
    viewMode.value = "list";
    resetBrowsingState();
  } catch (err) {
    console.error("加载词库失败：", err);
    loadError.value = "无法读取词库数据，请检查网络后再试。";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  load();
  window.addEventListener("keydown", onWindowKeydown);
});
onBeforeUnmount(() => {
  if (speakingTimer) clearTimeout(speakingTimer);
  window.removeEventListener("keydown", onWindowKeydown);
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

.words-container {
  --word-ink: #18273b;
  --word-muted: #60738a;
  --word-faint: #8b9baf;
  --word-blue: #2d6fe8;
  --word-blue-dark: #225bc4;
  --word-line: #e7f0fa;
  --word-border: #e1edfa;
  box-sizing: border-box;
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: 38px 32px 76px;
  color: var(--word-ink);
}

.words-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 24px;
}

.words-header__copy {
  min-width: 0;
}

.words-kicker {
  margin: 0 0 8px;
  color: var(--word-blue);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.words-header h1 {
  margin: 0;
  color: var(--word-ink);
  font-size: clamp(34px, 4vw, 44px);
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.15;
}

.words-subtitle {
  margin: 10px 0 0;
  color: var(--word-muted);
  font-size: 15px;
  line-height: 1.6;
}

.words-stat {
  flex: 0 0 auto;
  min-width: 190px;
  padding: 15px 22px 13px;
  border: 1px solid var(--word-border);
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 6px 18px rgba(61, 118, 184, 0.06);
}

.words-stat__line {
  display: flex;
  align-items: baseline;
  gap: 7px;
  white-space: nowrap;
}

.words-stat strong {
  color: var(--word-blue);
  font-size: 29px;
  font-weight: 800;
  letter-spacing: 0.01em;
  line-height: 1;
}

.words-stat span {
  color: var(--word-muted);
  font-size: 14px;
}

.words-stat small {
  display: block;
  margin-top: 8px;
  color: var(--word-faint);
  font-size: 12px;
  line-height: 1.4;
}

.word-toolbar {
  margin-bottom: 20px;
}

.word-toolbar__top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px 18px;
}

.search-bar {
  display: flex;
  align-items: center;
  flex: 1 1 360px;
  min-width: 0;
  max-width: 720px;
  height: 52px;
  padding: 0 15px;
  border: 1px solid #d9e8f8;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 4px 14px rgba(78, 127, 187, 0.06);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.search-bar:focus-within {
  border-color: #8eb9f6;
  box-shadow: 0 0 0 3px rgba(45, 111, 232, 0.1), 0 4px 14px rgba(78, 127, 187, 0.06);
}

.search-icon {
  flex: 0 0 auto;
  margin-right: 10px;
  color: #8fa2b7;
}

.search-bar input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--word-ink);
  font: inherit;
  font-size: 15px;
}

.search-bar input::placeholder {
  color: #92a2b5;
}

.clear-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 27px;
  height: 27px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #f0f7ff;
  color: #6f88a2;
  cursor: pointer;
}

.clear-btn:hover {
  background: #e4f0ff;
  color: #45617e;
}

.view-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  gap: 7px;
  min-height: 44px;
  margin-left: auto;
  padding: 0 18px;
  border: 1px solid #d6e6f8;
  border-radius: 22px;
  background: #ffffff;
  color: var(--word-blue);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.view-toggle:hover {
  border-color: #b8d4f5;
  background: #f7fbff;
}

.view-toggle__chevron {
  transition: transform 0.16s ease;
}

.view-toggle__chevron.is-up {
  transform: rotate(180deg);
}

.filters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
}

.filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.filter-label {
  flex: 0 0 auto;
  min-width: 32px;
  color: #8193a7;
  font-size: 12.5px;
  line-height: 1.4;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 33px;
  padding: 5px 12px;
  border: 1px solid #dce9f8;
  border-radius: 999px;
  background: #ffffff;
  color: #5f7288;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.chip:hover {
  border-color: #bdd8f6;
  background: #f7fbff;
  color: var(--word-blue-dark);
}

.chip.active {
  border-color: var(--word-blue);
  background: var(--word-blue);
  color: #ffffff;
  font-weight: 600;
}

.chip-count {
  color: #91a5ba;
  font-size: 11.5px;
  font-weight: 500;
}

.chip.active .chip-count {
  color: rgba(255, 255, 255, 0.78);
}

.word-content {
  min-height: 260px;
}

.word-content__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.word-content__count {
  color: var(--word-muted);
  font-size: 14px;
  font-weight: 600;
}

.word-content__hint {
  color: var(--word-faint);
  font-size: 12.5px;
}

.word-list {
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--word-border);
  border-radius: 22px;
  background: #ffffff;
  box-shadow: 0 9px 26px rgba(61, 118, 184, 0.07);
  list-style: none;
}

.word-entry + .word-entry {
  border-top: 1px solid var(--word-line);
}

.word-entry.is-expanded {
  background: #f7fbff;
}

.word-entry__panel {
  padding: 4px 18px 22px;
  background: #f7fbff;
}

.word-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 22px;
  align-items: stretch;
}

.load-more {
  margin-top: 22px;
  text-align: center;
}

.more-btn,
.primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 0 22px;
  border: 1px solid #c5dcf7;
  border-radius: 14px;
  background: #ffffff;
  color: var(--word-blue-dark);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}

.more-btn:hover,
.primary-btn:hover {
  border-color: #9fc4f2;
  background: #f5faff;
  box-shadow: 0 5px 16px rgba(61, 118, 184, 0.09);
}

.primary-btn {
  border-color: var(--word-blue);
  background: var(--word-blue);
  color: #ffffff;
}

.primary-btn:hover {
  border-color: var(--word-blue-dark);
  background: var(--word-blue-dark);
  color: #ffffff;
}

.state-panel {
  padding: 42px 24px;
  border: 1px solid var(--word-border);
  border-radius: 22px;
  background: #ffffff;
  text-align: center;
  box-shadow: 0 9px 26px rgba(61, 118, 184, 0.06);
}

.state-panel h2 {
  margin: 0;
  color: var(--word-ink);
  font-size: 22px;
  font-weight: 700;
}

.state-panel p {
  margin: 8px 0 18px;
  color: var(--word-muted);
  font-size: 14px;
  line-height: 1.7;
}

.state-panel--empty {
  border-style: dashed;
  background: #fbfdff;
}

.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 22px;
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 222px;
  padding: 22px;
  border: 1px solid #e7f1fb;
  border-radius: 20px;
  background: #ffffff;
}

.skeleton-line {
  display: block;
  height: 16px;
  border-radius: 7px;
  background: linear-gradient(100deg, #eff5fc 20%, #f9fcff 42%, #eff5fc 64%);
  background-size: 220% 100%;
  animation: word-skeleton-shimmer 1.4s linear infinite;
}

.skeleton-line--tags {
  width: 42%;
  height: 24px;
  border-radius: 999px;
}

.skeleton-line--word {
  width: 48%;
  height: 38px;
  margin-top: 10px;
}

.skeleton-line--meaning {
  width: 86%;
}

.skeleton-line--short {
  width: 62%;
  margin-top: -7px;
}

@keyframes word-skeleton-shimmer {
  to {
    background-position-x: -220%;
  }
}

@media (max-width: 768px) {
  .jp-page-main {
    margin-left: 0;
  }

  .words-container {
    padding: 28px 20px 64px;
  }

  .words-header {
    align-items: flex-start;
  }

  .words-stat {
    min-width: 156px;
    padding: 12px 16px 11px;
  }

  .words-stat strong {
    font-size: 24px;
  }

  .words-stat small {
    font-size: 11px;
  }
}

@media (max-width: 640px) {
  .words-container {
    padding: 24px 16px 56px;
  }

  .words-header {
    margin-bottom: 20px;
  }

  .words-kicker {
    font-size: 13px;
  }

  .words-subtitle {
    font-size: 14px;
  }

  .words-stat {
    display: none;
  }

  .search-bar {
    flex-basis: 100%;
    max-width: none;
  }

  .view-toggle {
    width: 100%;
    margin-left: 0;
  }

  .filter-row {
    align-items: flex-start;
  }

  .filter-label {
    padding-top: 8px;
  }

  .word-list {
    border-radius: 18px;
  }

  .word-entry__panel {
    padding: 2px 10px 16px;
  }

  .word-card-grid,
  .skeleton-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }

  .word-content__head {
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 3px 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-line {
    animation: none;
  }

  .search-bar,
  .view-toggle,
  .view-toggle__chevron,
  .chip,
  .more-btn,
  .primary-btn {
    transition: none;
  }
}
</style>
