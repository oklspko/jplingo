<template>
  <article
    class="word-func-card"
    :class="[`word-func-card--${layout}`, { 'is-playing': playing }]"
  >
    <header class="word-func-card__top">
      <div class="word-func-card__tags">
        <span
          v-for="badge in levelBadges"
          :key="badge.id"
          class="word-tag"
          :class="{ 'word-tag--level': badge.id !== 'jp-gaokao', 'word-tag--exam': badge.id === 'jp-gaokao' }"
        >
          {{ badge.label }}
        </span>
        <span v-if="overflowLevels > 0" class="word-tag word-tag--more">+{{ overflowLevels }}</span>
        <span v-if="card.category" class="word-tag word-tag--category">{{ card.category }}</span>
      </div>
      <button
        type="button"
        class="word-func-card__speak"
        :class="{ 'is-playing': playing }"
        :aria-label="playing ? `正在播放「${card.surface}」` : `播放「${card.surface}」的发音`"
        @click="$emit('speak', card)"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path
            d="M4 9v6h4l5 4V5L8 9H4z"
            fill="currentColor"
          />
          <path
            d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <div class="word-func-card__word-line">
      <span class="word-func-card__word">{{ card.surface }}</span>
      <span v-if="card.showReading" class="word-func-card__reading">{{ card.reading }}</span>
    </div>

    <JpPitchAccent
      v-if="accents.length"
      :reading="card.reading"
      :accents="accents"
    />

    <p class="word-func-card__meaning">{{ primaryMeaning }}</p>

    <div v-if="conjugations.length" class="word-func-card__conj">
      <button
        type="button"
        class="word-func-card__conj-toggle"
        :aria-expanded="conjOpen"
        @click="conjOpen = !conjOpen"
      >
        <span class="word-func-card__conj-title">活用 · 变形</span>
        <span class="word-func-card__conj-count">{{ conjugations.length }} 个</span>
        <span class="word-func-card__conj-arrow" aria-hidden="true">{{ conjOpen ? "▲" : "▼" }}</span>
      </button>
      <div v-if="conjOpen" class="word-func-card__conj-body">
        <div v-for="c in conjugations" :key="c.label" class="word-func-card__conj-item">
          <span class="word-func-card__conj-name">{{ c.label }}</span>
          <span class="word-func-card__conj-text">{{ c.text }}</span>
          <span v-if="c.kana !== c.text" class="word-func-card__conj-kana">{{ c.kana }}</span>
        </div>
      </div>
    </div>

    <footer class="word-func-card__footer">
      <span class="word-func-card__pos">{{ primaryPos }}</span>
      <button
        type="button"
        class="word-func-card__details"
        :aria-label="`查看「${card.surface}」的详情`"
        @click="$emit('details', card)"
      >
        详情
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path
            d="M5 12h13M13 6l6 6-6 6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import JpPitchAccent from "~/components/jp/JpPitchAccent.vue";
import { getConjugations } from "~/utils/jpConjugation";
import type { DictWordCard } from "~/utils/jpWordCards";

const props = withDefaults(
  defineProps<{
    card: DictWordCard;
    layout?: "inline" | "grid";
    playing?: boolean;
    accents?: number[];
  }>(),
  { layout: "grid", playing: false, accents: () => [] },
);

defineEmits<{
  (e: "speak", card: DictWordCard): void;
  (e: "details", card: DictWordCard): void;
}>();

const levelBadges = computed(() =>
  props.card.levelIds.slice(0, 2).map((id, i) => ({
    id,
    label: props.card.levelLabels[i] || id,
  })),
);

const overflowLevels = computed(() => Math.max(0, props.card.levelIds.length - 2));
const primaryMeaning = computed(() => props.card.meanings[0] || "");
const primaryPos = computed(() => props.card.pos[0] || "");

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
</script>

<style scoped>
.word-func-card,
.word-func-card *,
.word-func-card *::before,
.word-func-card *::after {
  box-sizing: border-box;
}

.word-func-card {
  --card-ink: #18273b;
  --card-muted: #60738a;
  --card-faint: #8b9baf;
  --card-blue: #2d6fe8;
  --card-blue-dark: #225bc4;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 20px 22px 14px;
  border: 1px solid #e1edfa;
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 7px 22px rgba(61, 118, 184, 0.07);
  color: var(--card-ink);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease;
}

.word-func-card--inline {
  width: min(580px, 100%);
  margin: 0 auto;
  box-shadow: 0 10px 28px rgba(61, 118, 184, 0.1);
}

.word-func-card--grid:hover {
  border-color: #b9d5f7;
  box-shadow: 0 11px 28px rgba(61, 118, 184, 0.11);
  transform: translateY(-1px);
}

.word-func-card.is-playing {
  border-color: #a9cbfa;
}

.word-func-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.word-func-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.word-tag {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: #f2f6fa;
  color: #65788d;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}

.word-tag--level {
  background: #eef6ff;
  color: var(--card-blue-dark);
  font-weight: 700;
}

.word-tag--exam {
  background: #fff4e3;
  color: #9b6418;
  font-weight: 700;
}

.word-tag--more {
  color: var(--card-muted);
}

.word-tag--category {
  background: #f2f6fa;
  color: #65788d;
}

.word-func-card__speak {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #f1f7fe;
  color: var(--card-blue);
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.word-func-card__speak:hover {
  background: #e4f0ff;
  color: var(--card-blue-dark);
}

.word-func-card__speak.is-playing {
  background: var(--card-blue);
  color: #ffffff;
  box-shadow: 0 0 0 4px rgba(45, 111, 232, 0.13);
  animation: word-speak-pulse 0.9s ease-in-out infinite;
}

@keyframes word-speak-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 3px rgba(45, 111, 232, 0.11);
  }
  50% {
    box-shadow: 0 0 0 6px rgba(45, 111, 232, 0.17);
  }
}

.word-func-card__word-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 5px 12px;
  min-height: 48px;
  margin-top: 10px;
}

.word-func-card__word {
  min-width: 0;
  color: var(--card-ink);
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: clamp(30px, 2.5vw, 38px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}

.word-func-card__reading {
  color: var(--card-muted);
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: 17px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.word-func-card__meaning {
  display: -webkit-box;
  margin: 5px 0 14px;
  overflow: hidden;
  color: #3c4e64;
  font-size: 16px;
  line-height: 1.65;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.word-func-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
  padding-top: 11px;
  border-top: 1px solid #edf4fb;
}

.word-func-card__pos {
  min-width: 0;
  overflow: hidden;
  color: var(--card-faint);
  font-size: 13px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.word-func-card__details {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 2px;
  min-height: 30px;
  margin: -4px -3px -4px 0;
  padding: 3px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--card-blue);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.word-func-card__details:hover {
  color: var(--card-blue-dark);
}

.word-func-card__speak:focus-visible,
.word-func-card__details:focus-visible {
  outline: 2px solid #5b9af0;
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .word-func-card {
    padding: 18px 18px 13px;
  }

  .word-func-card__meaning {
    font-size: 15px;
  }
}

@media (max-width: 360px) {
  .word-func-card__word {
    font-size: 30px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .word-func-card,
  .word-func-card__speak {
    transition: none;
    animation: none;
  }
}

/* ===== 活用 · 变形（2026-12-31）：默认收纳，点击展开 ===== */
.word-func-card__conj {
  margin: 8px 0 4px;
  padding-top: 8px;
  border-top: 1px dashed #dbeafe;
}
.word-func-card__conj-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 30px;
  padding: 4px 8px;
  border: 1px solid #e1edfa;
  border-radius: 10px;
  background: #f6fbff;
  cursor: pointer;
  font: inherit;
  color: #2d6fe8;
  transition: background 0.16s, border-color 0.16s;
}
.word-func-card__conj-toggle:hover {
  background: #eef7ff;
  border-color: #bfdbfe;
}
.word-func-card__conj-title {
  font-size: 12.5px;
  font-weight: 700;
}
.word-func-card__conj-count {
  font-size: 11px;
  color: #7ba7bd;
}
.word-func-card__conj-arrow {
  margin-left: auto;
  font-size: 10px;
  color: #8bb3d1;
}
.word-func-card__conj-body {
  display: grid;
  grid-template-columns: 1fr;
  gap: 4px;
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  background: #f8fbff;
  border: 1px solid #e6f2ff;
}
.word-func-card__conj-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  line-height: 1.5;
}
.word-func-card__conj-name {
  flex: 0 0 52px;
  font-size: 11px;
  font-weight: 700;
  color: #2d6fe8;
}
.word-func-card__conj-text {
  color: #0c4a6e;
  font-weight: 600;
}
.word-func-card__conj-kana {
  font-size: 11px;
  color: #7ba7bd;
}
</style>
