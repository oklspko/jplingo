<template>
  <button
    :id="`word-row-${card.id}`"
    type="button"
    class="word-list-row"
    :aria-expanded="expanded"
    :aria-controls="expanded ? panelId : undefined"
    @click="$emit('toggle')"
  >
    <span class="word-list-row__word">{{ card.surface }}</span>
    <span class="word-list-row__meaning">{{ primaryMeaning }}</span>
    <span class="word-list-row__toggle" aria-hidden="true">
      <span class="word-list-row__hint">{{ expanded ? "收起" : "展开" }}</span>
      <svg
        class="word-list-row__chevron"
        :class="{ 'is-up': expanded }"
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { DictWordCard } from "~/utils/jpWordCards";

const props = defineProps<{
  card: DictWordCard;
  expanded: boolean;
  panelId: string;
}>();

defineEmits<{
  (e: "toggle"): void;
}>();

const primaryMeaning = computed(() => props.card.meanings[0] || "");
</script>

<style scoped>
.word-list-row,
.word-list-row * {
  box-sizing: border-box;
}

.word-list-row {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(112px, 0.34fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
  min-height: 58px;
  padding: 12px 22px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #18273b;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease;
}

.word-list-row:hover {
  background: #f4f9ff;
}

.word-list-row[aria-expanded="true"] {
  background: #f7fbff;
}

.word-list-row:focus-visible {
  position: relative;
  z-index: 1;
  outline: 2px solid #5b9af0;
  outline-offset: -2px;
}

.word-list-row__word {
  min-width: 0;
  color: #18273b;
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: 27px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}

.word-list-row__meaning {
  min-width: 0;
  overflow: hidden;
  color: #43556b;
  font-size: 16px;
  line-height: 1.55;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.word-list-row__toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #2d6fe8;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.word-list-row:hover .word-list-row__toggle,
.word-list-row:focus-visible .word-list-row__toggle,
.word-list-row[aria-expanded="true"] .word-list-row__toggle {
  opacity: 1;
  transform: translateX(0);
}

.word-list-row__chevron {
  transition: transform 0.16s ease;
}

.word-list-row__chevron.is-up {
  transform: rotate(180deg);
}

@media (hover: none) {
  .word-list-row__toggle {
    opacity: 0;
  }

  .word-list-row[aria-expanded="true"] .word-list-row__toggle {
    opacity: 1;
  }
}

@media (max-width: 640px) {
  .word-list-row {
    grid-template-columns: minmax(92px, 0.38fr) minmax(0, 1fr) auto;
    gap: 12px;
    padding: 12px 15px;
  }

  .word-list-row__word {
    font-size: 22px;
  }

  .word-list-row__meaning {
    font-size: 14.5px;
  }

  .word-list-row__hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .word-list-row,
  .word-list-row__toggle,
  .word-list-row__chevron {
    transition: none;
  }
}
</style>
