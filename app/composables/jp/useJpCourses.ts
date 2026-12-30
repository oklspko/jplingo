import type { JpCourse, JpCoursePack, JpStatement } from "~/types/jp";
import { isSingleKanaCourseId } from "~/composables/jp/useJpRomaji";
import {
  getImportedPacks,
  getImportedCourse,
} from "~/composables/jp/useJpImportedPacks";
import { fetchDataJson } from "~/composables/jp/useJpData";

const PACK_PRIORITY = ["jp-kana", "jp-basic-01"];

// 词汇课程包（高考 + N5–N1）：均支持「无分类测试」虚拟课程
export const VOCAB_PACK_IDS = ["jp-gaokao", "jp-n5", "jp-n4", "jp-n3", "jp-n2", "jp-n1"];
export const GAOKAO_PACK_ID = "jp-gaokao";
export const GAOKAO_MIXED_COURSE_ID = "jp-gaokao-all"; // 兼容旧引用

export function isVocabPack(packId: string): boolean {
  return VOCAB_PACK_IDS.includes(packId);
}

export const KANA_PACK_ID = "jp-kana";

/** 五十音课程包（平假名 + 片假名 单字课） */
export function isKanaPack(packId: string): boolean {
  return packId === KANA_PACK_ID;
}

/**
 * 支持「无分类测试」虚拟课程 / 循环测试的课程包：
 * 词汇包（高考 + N5–N1）之外，五十音也走同一套（2026-12-30：五十音参考单词课程，乱序）。
 */
export function supportsMixedTest(packId: string): boolean {
  return isVocabPack(packId) || isKanaPack(packId);
}

/**
 * 单词型课程：所有语句都是单个单词（tokens ≤ 1）。
 * 2026-12-30：把「单词循环测试」（连对 3 次通过 → 掌握；答错清零并重训）下沉为底层规则，
 * 上传/导入的单词课程（教材分课单词等）不再依赖 VOCAB_PACK_IDS 白名单。
 */
export function isWordStatements(statements: JpStatement[]): boolean {
  return statements.length > 0 && statements.every((s) => (s.tokens?.length || 1) <= 1);
}

/**
 * 是否使用单词「循环测试」：
 *   · 词汇包（高考、N5–N1）· 五十音（平/片假名）
 *   · 任何单词型课程（含社区上传/导入的单词课程）
 *   · 变形练习（jp-transform）与句子生长（jp-growing）有各自的练习形态，不走循环测试
 */
export function isCycleTestPack(packId: string, statements: JpStatement[]): boolean {
  if (isVocabPack(packId) || isKanaPack(packId)) return true;
  if (packId === "jp-transform" || packId === "jp-growing") return false;
  return isWordStatements(statements);
}

/** 循环测试的理论题数 = 去重后的词数（高考词库每词存 3 份 → 30 词而非 90 题） */
export function cycleTestCount(statements: JpStatement[]): number {
  return new Set(statements.map((s) => s.japanese)).size;
}

// 无分类测试的虚拟课程 id：不存在对应 JSON，进入练习时动态聚合该包全部词库
export function mixedCourseIdOf(packId: string): string {
  return `${packId}-all`;
}

export function isMixedCourse(packId: string, courseId: string): boolean {
  return supportsMixedTest(packId) && courseId === mixedCourseIdOf(packId);
}

export type LearnedKind = "word" | "sentence" | "kana";

// 词句分类：单个词=单词，多个词=句子。
// 五十音包内特殊处理：单字课（清音/浊音/拗音）=假名；
// 练习测试课里一个词拆成多个意群（多个 token）仍应算「单词」而非「句子」。
export function classifyKind(
  packId: string,
  courseId: string,
  tokensCount = 1,
): LearnedKind {
  if (packId === "jp-kana") {
    return isSingleKanaCourseId(courseId) ? "kana" : "word";
  }
  return tokensCount > 1 ? "sentence" : "word";
}

export async function fetchCoursePacks(): Promise<JpCoursePack[]> {
  // 走数据层：本地热更新缓存优先，否则 APK 内置资源（见 useJpData.ts）
  const data = await fetchDataJson<{ coursePacks?: JpCoursePack[] }>("courses/course-packs.json");
  const builtin = (data.coursePacks || []) as JpCoursePack[];
  // 合并「内置 + 导入」两个来源，导入的包排在后面
  return [...builtin, ...getImportedPacks()];
}

export async function fetchCourse(
  packId: string,
  courseId: string,
): Promise<JpCourse> {
  // 导入的课程优先命中（离线导入的课程不会出现在 /courses 目录下）
  const imported = getImportedCourse(packId, courseId);
  if (imported) return imported;

  // 无分类测试：动态聚合该词汇包全部词库（按原文去重）
  if (isMixedCourse(packId, courseId)) {
    return {
      id: courseId,
      coursePackId: packId,
      title: "无分类测试",
      order: 0,
      statements: await fetchMixedStatements(packId),
    };
  }

  const res = await fetchDataJson<JpCourse>(`courses/${packId}/${courseId}.json`);
  return res;
}

// 聚合某词汇包全部课程语句（跨课去重，保持首次出现顺序）
export async function fetchMixedStatements(packId: string): Promise<JpStatement[]> {
  const packs = await fetchCoursePacks();
  const pack = packs.find((p) => p.id === packId);
  const courseIds = (pack?.courses || []).filter(
    (id) => id !== mixedCourseIdOf(packId),
  );
  const all: JpStatement[] = [];
  for (const id of courseIds) {
    try {
      const course = await fetchCourse(packId, id);
      for (const s of course.statements || []) {
        // 语句 id 只在**各自课程内**唯一（每课都是 01、02…），直接拼起来会撞车：
        // 记录页按「课程id/语句id」反查，一条 `jp-n5-all/01` 会同时命中几十个不同的词，
        // 表现就是「只做对几个词，记录里却把整个无分类词库都列出来了」。
        // 这里给聚合后的语句换成「来源课程id#语句id」的唯一 id。
        all.push({ ...s, id: `${id}#${s.id}` });
      }
    } catch {
      // 单个课程加载失败时跳过，不阻断整体测试
    }
  }
  return dedupeStatements(all);
}

export async function fetchCourseMeta(
  packId: string,
  courseId: string,
): Promise<{ title: string; count: number }> {
  try {
    const course = await fetchCourse(packId, courseId);
    // 词汇课（含无分类测试）走循环测试：题数按「每词 1 遍」显示，追加由练习页按答题情况决定
    const st = course.statements || [];
    // 2026-12-30：循环测试课程（词汇包 / 五十音 / 导入的单词课程）题数 = 去重词数（高考 30 词 → 30 题，不再 90）
    const count = isCycleTestPack(course.coursePackId || packId, st)
      ? cycleTestCount(st)
      : getPracticeCount(course.coursePackId || packId, st);
    return { title: course.title || courseId, count };
  } catch {
    return { title: courseId, count: 0 };
  }
}

export function sortCoursePacks(packs: JpCoursePack[]): JpCoursePack[] {
  return [...packs].sort((a, b) => {
    const ai = PACK_PRIORITY.indexOf(a.id);
    const bi = PACK_PRIORITY.indexOf(b.id);
    const aRank = ai === -1 ? 999 : ai;
    const bRank = bi === -1 ? 999 : bi;
    return aRank - bRank;
  });
}

// ===== 记忆曲线分块复习 =====
// 按「每 chunkSize 个一组：先学新内容 → 紧接着循环复习该组 → 最后整体复习」重排，
// 用短间隔强化贴合遗忘曲线，避免「整课从头到尾学一遍」导致记忆效率差。

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 按 japanese 去重，保持首次出现顺序（高考单词课同词循环 3 遍，先归一到 30 词）
export function dedupeStatements(statements: JpStatement[]): JpStatement[] {
  const seen = new Set<string>();
  const out: JpStatement[] = [];
  for (const s of statements) {
    if (!seen.has(s.japanese)) {
      seen.add(s.japanese);
      out.push(s);
    }
  }
  return out;
}

// 每项内容在整节课里的出现总次数（高考/N5–N1 单词课 3 遍；句子生长走 buildGrowingOrder，不在此计数）
export function getCourseExposures(packId: string): number {
  if (packId === "jp-gaokao") return 3; // 高考单词：学 1 遍 + 分组循环 + 整体复习
  if (/^jp-n[1-5]$/.test(packId)) return 3; // N5–N1 词汇课同样循环 3 遍
  return 1; // 五十音等：每词每句只考 1 遍，不再循环重复
}

export function buildChunkedOrder(
  statements: JpStatement[],
  chunkSize = 6,
  exposures = 3,
): JpStatement[] {
  if (exposures <= 1) return statements;
  const unique = dedupeStatements(statements);
  if (unique.length === 0) return [];

  const chunks: JpStatement[][] = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    chunks.push(unique.slice(i, i + chunkSize));
  }

  const out: JpStatement[] = [];
  for (const chunk of chunks) {
    out.push(...chunk); // 学习新内容
    out.push(...shuffle(chunk)); // 立即循环复习该组（短间隔）
  }
  for (let i = 0; i < exposures - 2; i++) {
    out.push(...shuffle(unique)); // 整体复习（长间隔）
  }
  return out;
}

// ===== 句子生长底层逻辑：词先句后，逐句循环 =====
// 「每个词在它第一次进入句子之前先被学习」，而不是把所有单词一次性学完。
// 逐句推进：写某个句子（如 AをB）前，先把该句用到的、尚未单独练过的单词
// （A、B）按句中顺序练一遍，再进入句子；更长的句子（CでAをB）同理先练 C、A、B。
// 已练过的词不再重复单练（避免「同一个词刚练完紧接着又出现」），
// 而是之后在句子里以「出现在句子中」的方式被反复复习，形成词→句→词→句的循环。

/** 把（去重后的）语句拆成「单词」与「句子」：tokens > 1 视为句子，其余为单词 */
export function splitWordsAndSentences(
  unique: JpStatement[],
): { words: JpStatement[]; sentences: JpStatement[] } {
  const words: JpStatement[] = [];
  const sentences: JpStatement[] = [];
  for (const s of unique) {
    if ((s.tokens?.length || 1) > 1) sentences.push(s);
    else words.push(s);
  }
  return { words, sentences };
}

/**
 * 句子按「短句在前、长句在后」排序：长度 = token 数，同长度保持数据原顺序（稳定排序）。
 * 这样「一课一句话」的生长链天然维持 3→4→…→N 的递增次序，不会被排序打乱。
 */
export function sortSentencesShortToLong(sentences: JpStatement[]): JpStatement[] {
  return sentences
    .map((s, index) => ({ s, index, len: s.tokens?.length || 0 }))
    .sort((a, b) => a.len - b.len || a.index - b.index)
    .map((item) => item.s);
}

/** 单词表索引：japanese → 语句。句子里的 token 必须**精确匹配**单词的 japanese 才会被单练（助词不在表里）。 */
export function buildWordIndex(words: JpStatement[]): Map<string, JpStatement> {
  const index = new Map<string, JpStatement>();
  for (const w of words) index.set(w.japanese, w);
  return index;
}

/** 本句会用到、且尚未单练过的单词（按句中出现顺序，同词去重） */
export function unlearnedWordsIn(
  sentence: JpStatement,
  wordByText: Map<string, JpStatement>,
  learned: ReadonlySet<string>,
): JpStatement[] {
  const used: JpStatement[] = [];
  for (const t of sentence.tokens || []) {
    const w = wordByText.get(t.text);
    if (w && !learned.has(w.japanese) && !used.some((u) => u.japanese === w.japanese)) {
      used.push(w);
    }
  }
  return used;
}

export function buildGrowingOrder(
  statements: JpStatement[],
  _chunkSize = 6,
): JpStatement[] {
  const unique = dedupeStatements(statements);
  if (unique.length === 0) return [];

  const { words, sentences } = splitWordsAndSentences(unique);
  // 句子按短句在前长句在后排序（词是先从句中抽取的，所以排序只会让「新词+短句」更早出现，不破坏词先句后）
  const ordered = sortSentencesShortToLong(sentences);
  const wordByText = buildWordIndex(words);

  const learned = new Set<string>(); // 已作为单词单独练过的词
  const out: JpStatement[] = [];

  for (const sentence of ordered) {
    for (const w of unlearnedWordsIn(sentence, wordByText, learned)) {
      out.push(w);
      learned.add(w.japanese);
    }
    out.push(sentence);
  }

  // 没有被任何句子用到的孤立单词，放到最后统一学习
  for (const w of words) {
    if (!learned.has(w.japanese)) out.push(w);
  }

  return out;
}

// 统一练习顺序入口：句子生长走词句循环，高考走分块循环，其余保持数据原序
// exposures：覆盖「每个内容在整节课里出现几遍」。词汇课默认 3 遍（学 1 + 组内循环 + 整体复习），
// 但「无分类测试」是考试场景，必须每词只考 1 遍，否则同一词会反复出现（用户反馈的「单词重复」）。
export function buildPracticeOrder(
  packId: string,
  statements: JpStatement[],
  chunkSize = 6,
  exposures?: number,
): JpStatement[] {
  if (packId === "jp-growing") return buildGrowingOrder(statements, chunkSize);
  return buildChunkedOrder(statements, chunkSize, exposures ?? getCourseExposures(packId));
}

// 实际练习题数（含记忆曲线复习循环）
export function getPracticeCount(
  packId: string,
  statements: JpStatement[],
  exposures?: number,
): number {
  return buildPracticeOrder(packId, statements, 6, exposures).length;
}
