import { computed, ref } from "vue";
import type { Ref } from "vue";
import { calcStreak, type StudyRecord } from "~/composables/jp/useJpStorage";
import { VOCAB_PACK_IDS } from "~/composables/jp/useJpCourses";
import { useJpVocabMemory } from "~/composables/jp/useJpGaokaoMemory";

/**
 * 「我的」页的学习统计与「重置学习记录」（从 app/pages/jp-me/index.vue 抽出）。
 *
 * 单一数据源：学习记录 ref 由页面调用一次 `useJpStorage()` 得到，本 composable 只**接收**它，
 * 不自己再调一次 `useJpStorage()`（那会造出第二个 record ref，页面显示与云端同步就分家了）。
 *
 * 无生命周期副作用：返回的都是派生值/普通方法，页面直接拿去给模板用。
 */
export function useJpMeStats(record: Ref<StudyRecord>, resetRecord: () => void) {
  /** 连续打卡天数（口径见 useJpStorage.calcStreak） */
  const streak = computed(() => calcStreak(record.value.days));

  /** 今日学习分钟数（向下取整） */
  const todayMinutes = computed(() => Math.floor(record.value.todaySeconds / 60));

  /** 总学习时长文案：不足 1 小时显示「N 分」，否则「Nh Mm」 */
  const totalDuration = computed(() => {
    const s = record.value.totalSeconds;
    if (s < 3600) return `${Math.floor(s / 60)} 分`;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h${m}m`;
  });

  /**
   * 已掌握词数 —— 唯一来源：词级掌握状态（useJpVocabMemory，见 RULES.md 第 1 节）。
   * record 里不再存 masteredStatements / masteredCount。
   */
  const masteredTotal = computed(() =>
    VOCAB_PACK_IDS.reduce((n, id) => n + useJpVocabMemory(id).masteredCount(), 0),
  );

  /** 重置确认弹窗的显隐（模板里用 `showResetModal = false` 直接赋值，所以必须是 ref） */
  const showResetModal = ref(false);

  function confirmReset() {
    showResetModal.value = true;
  }

  function doReset() {
    resetRecord();
    // 学习记录重置后，词级掌握状态也要一起清空 —— 否则「已掌握」仍显示旧数字（两个真相）
    for (const id of VOCAB_PACK_IDS) useJpVocabMemory(id).resetAll();
    showResetModal.value = false;
  }

  return { streak, todayMinutes, totalDuration, masteredTotal, showResetModal, confirmReset, doReset };
}
