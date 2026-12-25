<template>
  <div
    v-if="patterns.length"
    class="jp-pitch"
    :class="{ 'jp-pitch--detail': detailed }"
    role="group"
    :aria-label="ariaLabel"
    :title="'高低音数据：Kanjium（CC BY-SA 4.0）'"
  >
    <span class="jp-pitch__caption">高低音</span>
    <div class="jp-pitch__list">
      <div v-for="p in shown" :key="p.accent" class="jp-pitch__row">
        <span class="jp-pitch__tag">{{ p.accentLabel }} {{ p.typeLabel }}</span>
        <span class="jp-pitch__steps">
          <span
            v-for="(m, i) in p.moras"
            :key="i"
            class="jp-pitch__step"
            :class="m.high ? 'is-high' : 'is-low'"
          >{{ m.kana }}</span>
          <span class="jp-pitch__particle">＋<span
            class="jp-pitch__step jp-pitch__step--particle"
            :class="p.particleHigh ? 'is-high' : 'is-low'"
          >が</span></span>
        </span>
      </div>
      <p v-if="detailed" class="jp-pitch__legend">
        深色＝高音，浅色＝低音；「＋が」是后续助词，用来区分平板型与尾高型。
      </p>
      <p v-else-if="patterns.length > 1" class="jp-pitch__more">另有 {{ patterns.length - 1 }} 种读法，详情里查看</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { buildPitchPatterns, type PitchPattern } from "~/utils/jpPitchAccent";

const props = withDefaults(
  defineProps<{
    reading: string;
    accents?: number[];
    /** 详情弹窗里用：显示全部音调型 + 图例 */
    detailed?: boolean;
  }>(),
  { accents: () => [], detailed: false },
);

const patterns = computed<PitchPattern[]>(() => buildPitchPatterns(props.reading, props.accents));

/** 普通卡片只显示第一种常见读法，避免占空间；详情里全部展示 */
const shown = computed(() => (props.detailed ? patterns.value : patterns.value.slice(0, 1)));

const ariaLabel = computed(() =>
  patterns.value
    .map(
      (p) =>
        `${p.accentLabel}${p.typeLabel}：${p.moras
          .map((m) => `${m.kana}${m.high ? "高" : "低"}`)
          .join("、")}，后续助词${p.particleHigh ? "高" : "低"}`,
    )
    .join("；"),
);
</script>

<style scoped>
.jp-pitch {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
  min-width: 0;
  color: #5b6f88;
}

.jp-pitch__caption {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: #f0f5fb;
  color: #57708f;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.jp-pitch__list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.jp-pitch__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 7px;
  min-width: 0;
}

.jp-pitch__tag {
  flex: 0 0 auto;
  color: #46607d;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
  white-space: nowrap;
}

.jp-pitch__steps {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  min-width: 0;
}

.jp-pitch__step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 22px;
  padding: 0 5px;
  border-radius: 6px;
  font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans JP", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.jp-pitch__step.is-high {
  background: #dcecff;
  color: #164f9e;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
}

.jp-pitch__step.is-low {
  background: #f1f4f8;
  color: #7b8da3;
}

.jp-pitch__particle {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  margin-left: 2px;
  color: #9baabd;
  font-size: 11px;
}

.jp-pitch__step--particle {
  min-width: 18px;
  height: 20px;
  padding: 0 4px;
  font-size: 12px;
  border: 1px dashed rgba(110, 134, 163, 0.35);
}

.jp-pitch__step--particle.is-high {
  background: #edf5ff;
  color: #2c66ba;
}

.jp-pitch__legend,
.jp-pitch__more {
  margin: 2px 0 0;
  color: #8b9bae;
  font-size: 11.5px;
  line-height: 1.5;
}

.jp-pitch--detail {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid #e5eef9;
  border-radius: 12px;
  background: #fbfdff;
}

.jp-pitch--detail .jp-pitch__caption {
  margin-top: 1px;
}

.jp-pitch--detail .jp-pitch__step {
  min-width: 24px;
  height: 25px;
  font-size: 14px;
}

.jp-pitch--detail .jp-pitch__step--particle {
  min-width: 20px;
  height: 22px;
  font-size: 12.5px;
}

@media (prefers-reduced-motion: reduce) {
  .jp-pitch * {
    transition: none;
  }
}
</style>
