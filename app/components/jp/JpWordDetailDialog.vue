<template>
  <Teleport to="body">
    <Transition name="word-detail" appear>
      <div class="word-detail-backdrop" role="presentation" @click.self="$emit('close')">
        <section
          ref="panelRef"
          class="word-detail-card"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
        >
          <button
            ref="closeButtonRef"
            type="button"
            class="word-detail-close"
            aria-label="关闭单词卡"
            @click="$emit('close')"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6L6 18"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
          </button>

          <div class="word-detail-scroll">
            <p class="word-detail-eyebrow">jplingo 词库 · 单词卡</p>

            <div class="word-detail-hero">
              <div class="word-detail-title">
                <h2 :id="titleId">{{ card.surface }}</h2>
                <span v-if="card.showReading" class="word-detail-reading">{{ card.reading }}</span>
              </div>
              <button
                type="button"
                class="word-detail-speak"
                :class="{ 'is-playing': playing }"
                :aria-label="playing ? `正在播放「${card.surface}」` : `播放「${card.surface}」的发音`"
                @click="$emit('speak', card)"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
                  <path
                    d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.5 8.5 0 0 1 0 12"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  />
                </svg>
                <span>{{ playing ? "播放中" : "听发音" }}</span>
              </button>
            </div>

            <div class="word-detail-divider"></div>

            <JpPitchAccent
              v-if="accents.length"
              :reading="card.reading"
              :accents="accents"
              detailed
            />

            <div class="word-detail-columns">
              <section class="word-detail-section">
                <h3 class="word-detail-label">全部释义</h3>
                <ol v-if="card.meanings.length" class="word-detail-meanings">
                  <li v-for="(meaning, index) in card.meanings" :key="`${index}-${meaning}`">
                    <span class="word-detail-num" aria-hidden="true">{{ index + 1 }}</span>
                    <span>{{ meaning }}</span>
                  </li>
                </ol>
                <p v-else class="word-detail-empty">暂无释义</p>
              </section>

              <aside class="word-detail-meta">
                <div class="word-detail-meta-item">
                  <h3 class="word-detail-label">词性</h3>
                  <p v-if="posSummary" class="word-detail-pos">{{ posSummary }}</p>
                  <p v-else class="word-detail-empty">—</p>
                </div>
                <div class="word-detail-meta-item">
                  <h3 class="word-detail-label">收录词库</h3>
                  <div v-if="card.levelLabels.length" class="word-detail-levels">
                    <span
                      v-for="(label, index) in card.levelLabels"
                      :key="card.levelIds[index] || label"
                      class="word-detail-level"
                      :class="{ 'is-exam': card.levelIds[index] === 'jp-gaokao' }"
                    >
                      {{ label }}
                    </span>
                  </div>
                  <p v-else class="word-detail-empty">—</p>
                </div>
              </aside>
            </div>

            <section v-if="baseWord" class="word-detail-base">
              <button type="button" class="word-detail-base-btn" @click="$emit('open-base')">
                <span class="word-detail-base-label">🔗 原形</span>
                <span class="word-detail-base-word">{{ baseWord.surface }}</span>
                <span v-if="baseWord.reading && baseWord.reading !== baseWord.surface" class="word-detail-base-kana">{{ baseWord.reading }}</span>
                <span class="word-detail-base-go">查看原形单词卡 →</span>
              </button>
            </section>

            <section v-if="conjugations.length" class="word-detail-conj">
              <button
                type="button"
                class="word-detail-conj-toggle"
                :aria-expanded="conjOpen"
                @click="conjOpen = !conjOpen"
              >
                <span class="word-detail-label">活用 · 变形</span>
                <span class="word-detail-conj-hint">{{ conjOpen ? "收起 ▲" : `${conjugations.length} 个变形 · 点击展开 ▼` }}</span>
              </button>
              <div v-if="conjOpen" class="word-detail-conj-body">
                <div v-for="c in conjugations" :key="c.label" class="word-detail-conj-item">
                  <span class="word-detail-conj-name">{{ c.label }}</span>
                  <span class="word-detail-conj-form">{{ c.text }}</span>
                  <span v-if="c.kana !== c.text" class="word-detail-conj-kana">{{ c.kana }}</span>
                </div>
              </div>
            </section>

            <section class="word-detail-examples" aria-label="例句">
              <div class="word-detail-examples-head">
                <h3 class="word-detail-label">例句</h3>
                <p v-if="displayedExamples.length" class="word-detail-examples-source">
                  <a :href="sourceInfo.url" target="_blank" rel="noopener noreferrer">{{ sourceInfo.name }}</a>
                  ·
                  <a :href="sourceInfo.licenseUrl" target="_blank" rel="noopener noreferrer">
                    {{ sourceInfo.license }}
                  </a>
                </p>
              </div>

              <ol v-if="displayedExamples.length" class="word-detail-example-list">
                <li
                  v-for="example in displayedExamples"
                  :key="example.jaId"
                  class="word-detail-example"
                >
                  <div class="word-detail-example-head">
                    <p class="word-detail-example-ja" lang="ja">
                      <template v-for="(segment, index) in example.segments" :key="index">
                        <mark v-if="segment.hit">{{ segment.text }}</mark>
                        <template v-else>{{ segment.text }}</template>
                      </template>
                    </p>
                    <button
                      type="button"
                      class="word-detail-example-speak"
                      :class="{ 'is-playing': playingExampleId === example.jaId }"
                      :aria-label="
                        playingExampleId === example.jaId
                          ? `正在播放例句「${example.japanese}」`
                          : `播放例句「${example.japanese}」`
                      "
                      @click="$emit('speak-example', example)"
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
                        <path
                          d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.5 8.5 0 0 1 0 12"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.8"
                          stroke-linecap="round"
                        />
                      </svg>
                    </button>
                  </div>

                  <p v-if="example.chinese" class="word-detail-example-zh" lang="zh-CN">
                    {{ example.chinese }}
                  </p>
                </li>
              </ol>
              <p v-else class="word-detail-examples-empty">暂未匹配到合适的例句。</p>

              <!-- 归属信息保留但默认折叠：例句卡下只留日文、中文与发音 -->
              <details v-if="displayedExamples.length" class="word-detail-example-credits">
                <summary>来源与作者</summary>
                <ul class="word-detail-example-credit-list">
                  <li v-for="example in displayedExamples" :key="example.jaId">
                    <a
                      :href="example.jaUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                    >Tatoeba #{{ example.jaId }}</a>
                    <span>日文 {{ authorLabel(example.jaAuthor) }}</span>
                    <span v-if="example.zhId">译文 {{ authorLabel(example.zhAuthor) }}</span>
                  </li>
                </ul>
              </details>
            </section>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import JpPitchAccent from "~/components/jp/JpPitchAccent.vue";
import { getConjugations } from "~/utils/jpConjugation";
import {
  splitExampleHighlight,
  type DictWordCard,
  type DictWordExample,
  type DictWordExampleSource,
} from "~/utils/jpWordCards";

const props = withDefaults(
  defineProps<{
    card: DictWordCard;
    examples?: DictWordExample[];
    source?: DictWordExampleSource | null;
    playing?: boolean;
    playingExampleId?: number | null;
    accents?: number[];
    /** 变形词的原形（句子生长：食べます → 食べる）；点击可打开原形词卡 */
    baseWord?: { id: string; surface: string; reading: string } | null;
  }>(),
  { examples: () => [], source: null, playing: false, playingExampleId: null, accents: () => [], baseWord: null },
);

const emit = defineEmits<{
  (e: "close"): void;
  (e: "speak", card: DictWordCard): void;
  (e: "speak-example", example: DictWordExample): void;
  (e: "open-base"): void;
}>();

const TATOEBA_FALLBACK_SOURCE: DictWordExampleSource = {
  name: "Tatoeba",
  url: "https://tatoeba.org/",
  license: "CC BY 2.0 FR",
  licenseUrl: "https://creativecommons.org/licenses/by/2.0/fr/",
};

const panelRef = ref<HTMLElement | null>(null);
const scrollRef = ref<HTMLElement | null>(null);
const closeButtonRef = ref<HTMLButtonElement | null>(null);
const titleId = computed(() => `word-detail-title-${props.card.id}`);

// ===== 活用 · 变形（2026-12-31）：用言（动词・形容词）自动生成，默认收纳、点击展开 =====
const conjOpen = ref(false);
const conjugations = computed(() =>
  getConjugations({
    surface: props.card.surface,
    reading: props.card.reading,
    category: props.card.category,
    pos: props.card.pos,
  }),
);
watch(
  () => props.card.id,
  () => {
    conjOpen.value = false;
  },
);
const sourceInfo = computed(() => props.source || TATOEBA_FALLBACK_SOURCE);

const displayedExamples = computed(() =>
  props.examples.slice(0, 2).map((example) => ({
    ...example,
    segments: splitExampleHighlight(example),
    jaUrl: `https://tatoeba.org/en/sentences/show/${example.jaId}`,
  })),
);

const posSummary = computed(() => {
  const parts: string[] = [];
  for (const value of [...props.card.categories, ...props.card.pos]) {
    if (value && !parts.includes(value)) parts.push(value);
  }
  return parts.join(" · ");
});

function authorLabel(author: string | null | undefined): string {
  return author ? `@${author}` : "Tatoeba 贡献者";
}

let previousFocus: HTMLElement | null = null;
let previousBodyOverflow = "";

function focusableElements(): HTMLElement[] {
  const root = panelRef.value;
  if (!root) return [];
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], summary, [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => el.getClientRects().length > 0);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    emit("close");
    return;
  }
  if (event.key !== "Tab") return;
  const focusables = focusableElements();
  const root = panelRef.value;
  if (!root) return;
  if (!focusables.length) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !root.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last) {
    event.preventDefault();
    first.focus();
  }
}

function cleanup(): void {
  if (typeof window === "undefined") return;
  window.removeEventListener("keydown", onKeydown, true);
  document.body.style.overflow = previousBodyOverflow;
  if (previousFocus && previousFocus.isConnected) {
    previousFocus.focus({ preventScroll: true });
  }
  previousFocus = null;
}

onMounted(async () => {
  if (typeof window === "undefined") return;
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  previousBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  window.addEventListener("keydown", onKeydown, true);
  await nextTick();
  scrollRef.value?.scrollTo({ top: 0 });
  closeButtonRef.value?.focus({ preventScroll: true });
});

onBeforeUnmount(cleanup);
</script>

<style scoped>
.word-detail-backdrop,
.word-detail-backdrop *,
.word-detail-backdrop *::before,
.word-detail-backdrop *::after {
  box-sizing: border-box;
}

.word-detail-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(8, 23, 43, 0.48);
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
}

.word-detail-card {
  position: relative;
  display: flex;
  width: min(900px, 100%);
  max-height: min(90vh, 980px);
  overflow: hidden;
  border: 1px solid #dceafb;
  border-radius: 28px;
  background: #ffffff;
  box-shadow: 0 28px 80px rgba(4, 24, 54, 0.35);
  color: #18273b;
}

.word-detail-scroll {
  width: 100%;
  padding: 34px 44px 26px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.word-detail-close {
  position: absolute;
  z-index: 2;
  top: 22px;
  right: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #f2f7fc;
  color: #6d8097;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}

.word-detail-close:hover {
  background: #e6f0fb;
  color: #405772;
}

.word-detail-eyebrow {
  margin: 0;
  padding-right: 44px;
  color: #2d6fe8;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.01em;
}

.word-detail-hero {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 16px;
  margin-top: 22px;
}

.word-detail-title {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 20px;
  min-width: 0;
}

.word-detail-title h2 {
  margin: 0;
  color: #18273b;
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: clamp(48px, 6vw, 72px);
  font-weight: 700;
  line-height: 1.08;
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}

.word-detail-reading {
  color: #60738a;
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: clamp(22px, 2vw, 28px);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.word-detail-speak {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 8px;
  min-height: 46px;
  padding: 0 18px;
  border: 1px solid #d7e7fa;
  border-radius: 999px;
  background: #f2f8ff;
  color: #225bc4;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.word-detail-speak:hover {
  background: #e9f3ff;
}

.word-detail-speak.is-playing {
  border-color: #2d6fe8;
  background: #2d6fe8;
  color: #ffffff;
}

.word-detail-divider {
  height: 1px;
  margin: 22px 0 24px;
  background: #e7f0fa;
}

.word-detail-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(220px, 0.8fr);
  gap: 36px;
  align-items: start;
}

.word-detail-label {
  margin: 0;
  color: #2d6fe8;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.02em;
}

.word-detail-meanings {
  display: flex;
  flex-direction: column;
  gap: 11px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}

.word-detail-meanings li {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  color: #18273b;
  font-size: 20px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.word-detail-meanings li:first-child {
  font-weight: 600;
}

.word-detail-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 21px;
  height: 21px;
  margin-top: 5px;
  border-radius: 50%;
  background: #eaf4ff;
  color: #225bc4;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
}

.word-detail-meta {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-top: 2px;
}

.word-detail-meta .word-detail-label {
  color: #7a8ca2;
  font-weight: 600;
}

.word-detail-pos {
  margin: 7px 0 0;
  color: #18273b;
  font-size: 19px;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.word-detail-levels {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 10px;
}

.word-detail-level {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  background: #eef6ff;
  color: #225bc4;
  font-size: 13px;
  font-weight: 700;
}

.word-detail-level.is-exam {
  background: #fff4e3;
  color: #9b6418;
}

.word-detail-empty {
  margin: 8px 0 0;
  color: #8b9baf;
  font-size: 14px;
}

.word-detail-examples {
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid #e7f0fa;
}

.word-detail-examples-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px 14px;
}

.word-detail-examples-source {
  margin: 0;
  color: #8b9baf;
  font-size: 12.5px;
  line-height: 1.5;
}

.word-detail-examples-source a,
.word-detail-example-credit-list a {
  color: #5f7ea4;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.word-detail-example-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 13px 0 0;
  padding: 0;
  list-style: none;
}

.word-detail-example {
  padding: 13px 16px 11px;
  border: 1px solid #e4effb;
  border-radius: 16px;
  background: #f8fbff;
}

.word-detail-example-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.word-detail-example-ja {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: #18273b;
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: 19px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.word-detail-example-ja mark {
  padding: 0 2px;
  border-radius: 4px;
  background: #dcecff;
  color: #164b9e;
  font-weight: 700;
}

.word-detail-example-zh {
  margin: 4px 0 0;
  color: #4f6278;
  font-size: 15px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.word-detail-example-speak {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  margin-top: 1px;
  padding: 0;
  border: 1px solid #d7e7fa;
  border-radius: 999px;
  background: #ffffff;
  color: #225bc4;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.word-detail-example-speak:hover {
  background: #e9f3ff;
}

.word-detail-example-speak.is-playing {
  border-color: #2d6fe8;
  background: #2d6fe8;
  color: #ffffff;
}

.word-detail-example-credits {
  margin-top: 10px;
  color: #8b9baf;
  font-size: 12px;
  line-height: 1.6;
}

.word-detail-example-credits > summary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #6f8aa8;
  cursor: pointer;
  list-style: none;
  user-select: none;
}

.word-detail-example-credits > summary::-webkit-details-marker {
  display: none;
}

.word-detail-example-credits > summary::before {
  content: "▸";
  font-size: 10px;
}

.word-detail-example-credits[open] > summary::before {
  content: "▾";
}

.word-detail-example-credit-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.word-detail-example-credit-list li {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 9px;
  line-height: 1.5;
}

.word-detail-examples-empty {
  margin: 13px 0 0;
  padding: 16px;
  border: 1px dashed #dbe8f6;
  border-radius: 14px;
  background: #f9fcff;
  color: #8b9baf;
  font-size: 14px;
  line-height: 1.6;
}

.word-detail-close:focus-visible,
.word-detail-example-speak:focus-visible,
.word-detail-speak:focus-visible,
.word-detail-examples a:focus-visible {
  outline: 2px solid #5b9af0;
  outline-offset: 2px;
}

.word-detail-enter-active,
.word-detail-leave-active {
  transition: opacity 0.2s ease;
}

.word-detail-enter-active .word-detail-card,
.word-detail-leave-active .word-detail-card {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.word-detail-enter-from,
.word-detail-leave-to {
  opacity: 0;
}

.word-detail-enter-from .word-detail-card,
.word-detail-leave-to .word-detail-card {
  opacity: 0;
  transform: translateY(8px) scale(0.985);
}

@media (max-width: 720px) {
  .word-detail-backdrop {
    align-items: stretch;
    padding: 10px;
  }

  .word-detail-card {
    width: 100%;
    max-height: calc(100dvh - 20px);
    border-radius: 22px;
  }

  .word-detail-scroll {
    padding: 26px 18px 20px;
  }

  .word-detail-close {
    top: 14px;
    right: 14px;
    width: 34px;
    height: 34px;
  }

  .word-detail-hero {
    align-items: flex-start;
    margin-top: 18px;
  }

  .word-detail-title h2 {
    font-size: 48px;
  }

  .word-detail-reading {
    font-size: 21px;
  }

  .word-detail-columns {
    grid-template-columns: 1fr;
    gap: 22px;
  }

  .word-detail-example {
    padding: 12px 13px 10px;
  }

  .word-detail-example-ja {
    font-size: 17px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .word-detail-enter-active,
  .word-detail-leave-active,
  .word-detail-enter-active .word-detail-card,
  .word-detail-leave-active .word-detail-card,
  .word-detail-close,
  .word-detail-speak,
  .word-detail-example-speak {
    transition: none;
  }
}

/* ===== 活用 · 变形（2026-12-31）：默认收纳，点击展开 ===== */
.word-detail-conj {
  margin: 6px 0 18px;
  border: 1px solid #e1edfa;
  border-radius: 14px;
  background: #f8fcff;
  overflow: hidden;
}
.word-detail-conj-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 14px;
  border: none;
  background: transparent;
  cursor: pointer;
  font: inherit;
  text-align: left;
}
.word-detail-conj-toggle:hover {
  background: #eef8ff;
}
.word-detail-conj-hint {
  font-size: 12px;
  color: #6b8ba4;
}
.word-detail-conj-body {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 8px;
  padding: 0 14px 14px;
}
.word-detail-conj-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid #e8f4ff;
}
.word-detail-conj-name {
  flex-shrink: 0;
  font-size: 11px;
  color: #0284c7;
  font-weight: 700;
}
.word-detail-conj-form {
  font-size: 15px;
  color: #0c4a6e;
  font-weight: 600;
}
.word-detail-conj-kana {
  font-size: 11px;
  color: #7ba7bd;
}

/* ===== 变形词 → 原形关联（2026-12-31） ===== */
.word-detail-base {
  margin: 4px 0 12px;
}
.word-detail-base-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid #dbeafe;
  border-radius: 12px;
  background: #f0f9ff;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: background 0.16s, border-color 0.16s;
}
.word-detail-base-btn:hover {
  background: #e0f2fe;
  border-color: #7dd3fc;
}
.word-detail-base-label {
  font-size: 12px;
  font-weight: 700;
  color: #0284c7;
}
.word-detail-base-word {
  font-size: 17px;
  font-weight: 700;
  color: #0c4a6e;
}
.word-detail-base-kana {
  font-size: 12px;
  color: #7ba7bd;
}
.word-detail-base-go {
  margin-left: auto;
  font-size: 12px;
  font-weight: 600;
  color: #0284c7;
}

</style>
