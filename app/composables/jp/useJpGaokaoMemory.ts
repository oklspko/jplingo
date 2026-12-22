// 「已掌握」的单一数据源 —— 词级掌握状态（每个词汇包一份）。
//
// 规则见 RULES.md 第 1 节：
//   已掌握(word)  ≡  连续答对次数 >= 5  OR  通过过循环测试（连对 3 次）
// 所有「掌握」相关的展示与过滤都只走这里：isMastered() / masteredCount()。
// 存储（localStorage，设备本地）：
//   jp-vocab-mixed-memory:<pack>  →  { [日语原文]: 连续答对次数 }
//   jp-vocab-mixed-passed:<pack>  →  { [日语原文]: true }  循环测试通过
// 高考词库沿用旧 key：jp-gaokao-mixed-memory / jp-gaokao-mixed-passed
import { ref, type Ref } from "vue";

const STORAGE_PREFIX = "jp-vocab-mixed-memory:";
const PASSED_PREFIX = "jp-vocab-mixed-passed:";
const LEGACY_GAOKAO_KEY = "jp-gaokao-mixed-memory";
const LEGACY_GAOKAO_PASSED_KEY = "jp-gaokao-mixed-passed";
/** 连续答对多少次算已掌握（规则①） */
export const GAOKAO_MASTER_THRESHOLD = 5;

type MemoryMap = Record<string, number>;
type PassedMap = Record<string, boolean>;

interface Store {
  memory: Ref<MemoryMap>;
  passed: Ref<PassedMap>;
  loaded: boolean;
}

const stores = new Map<string, Store>();

function keyOf(packId: string): string {
  return packId === "jp-gaokao" ? LEGACY_GAOKAO_KEY : `${STORAGE_PREFIX}${packId}`;
}

function passedKeyOf(packId: string): string {
  return packId === "jp-gaokao" ? LEGACY_GAOKAO_PASSED_KEY : `${PASSED_PREFIX}${packId}`;
}

function getStore(packId: string): Store {
  const key = keyOf(packId);
  let store = stores.get(key);
  if (!store) {
    store = { memory: ref<MemoryMap>({}), passed: ref<PassedMap>({}), loaded: false };
    stores.set(key, store);
  }
  return store;
}

function loadMemory(key: string): MemoryMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as MemoryMap) : {};
  } catch {
    return {};
  }
}

function loadPassed(key: string): PassedMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as PassedMap) : {};
  } catch {
    return {};
  }
}

function saveMemory(key: string, map: MemoryMap) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, JSON.stringify(map));
}

function savePassed(key: string, map: PassedMap) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, JSON.stringify(map));
}

export function useJpVocabMemory(packId: string) {
  const key = keyOf(packId);
  const pkey = passedKeyOf(packId);
  const store = getStore(packId);
  const memory = store.memory;
  const passed = store.passed;

  function ensureLoaded() {
    if (store.loaded) return;
    store.loaded = true;
    memory.value = loadMemory(key);
    passed.value = loadPassed(pkey);
  }

  /**
   * 唯一判定：已掌握 = 连续答对 5 次 或 通过过循环测试。
   * 不要再新增 isKnown / isPassed 之类的近义谓词 —— 要判定就用这一个。
   */
  function isMastered(japanese: string): boolean {
    ensureLoaded();
    return (memory.value[japanese] ?? 0) >= GAOKAO_MASTER_THRESHOLD || passed.value[japanese] === true;
  }

  /** 连续答对次数（答错清零）；页面上的「当前连续 N/3」也读这个 */
  function count(japanese: string): number {
    ensureLoaded();
    return memory.value[japanese] ?? 0;
  }

  /** 已掌握总数（两条规则取并集，不重复计） */
  function masteredCount(): number {
    ensureLoaded();
    const seen = new Set<string>();
    for (const k in memory.value) {
      if ((memory.value[k] ?? 0) >= GAOKAO_MASTER_THRESHOLD) seen.add(k);
    }
    for (const k in passed.value) {
      if (passed.value[k]) seen.add(k);
    }
    return seen.size;
  }

  /** 调试/测试用：某词是否由「循环测试通过」标记为已掌握（不是公开判定入口） */
  function hasCyclePass(japanese: string): boolean {
    ensureLoaded();
    return passed.value[japanese] === true;
  }

  // 答对：连续次数 +1，返回最新次数
  function recordCorrect(japanese: string): number {
    ensureLoaded();
    const next = (memory.value[japanese] ?? 0) + 1;
    memory.value[japanese] = next;
    saveMemory(key, memory.value);
    return next;
  }

  // 答错：连续次数清零，同时撤销「循环测试通过」标记
  function recordWrong(japanese: string): number {
    ensureLoaded();
    memory.value[japanese] = 0;
    saveMemory(key, memory.value);
    if (passed.value[japanese]) {
      delete passed.value[japanese];
      savePassed(pkey, passed.value);
    }
    return 0;
  }

  // 循环测试通过（连对 3 次）：记 passed
  function markPassed(japanese: string): void {
    ensureLoaded();
    if (!passed.value[japanese]) {
      passed.value[japanese] = true;
      savePassed(pkey, passed.value);
    }
  }

  /** 重置记忆（连续次数 + passed 一起清空），用于「全部掌握后重新测试」 */
  function resetAll() {
    ensureLoaded();
    memory.value = {};
    passed.value = {};
    saveMemory(key, memory.value);
    savePassed(pkey, passed.value);
  }

  return {
    count,
    isMastered,
    hasCyclePass,
    masteredCount,
    recordCorrect,
    recordWrong,
    markPassed,
    resetAll,
  };
}

// 兼容旧调用（高考词库）
export function useJpGaokaoMemory() {
  return useJpVocabMemory("jp-gaokao");
}
