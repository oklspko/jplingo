# jplingo 规则说明（唯一口径）

> 这份文件是「已掌握 / 循环测试 / 已学记录 / 无分类测试」的**唯一规则来源**。
> 改代码之前先改这里；规则变了同步更新断言（`tests/offline-tts/spec-mastery.ts`）。
>
> 最后更新：2026-12-22 · 对应版本：v1.2.51

---

## 0. 一句话

- **「已掌握」只有一个判定、一个存放处**：词级掌握状态（`useJpVocabMemory`，每个词汇包一份、按「日语原文」存）。
- 课程列表的掌握数、记录页的掌握数、无分类测试是否出题，全都从它**派生**（`isMastered` / `masteredCount`）。
- **不再有第二份「已掌握」数据**：`record.masteredStatements` / `record.masteredCount` 已删除。

---

## 1. 词级掌握状态（单一数据源）

实现：`app/composables/jp/useJpGaokaoMemory.ts` → `useJpVocabMemory(packId)`

存储（localStorage，**设备本地**，不上云）：

| key | 内容 |
|---|---|
| `jp-vocab-mixed-memory:<pack>` | `{ [日语原文]: 连续答对次数 }` |
| `jp-vocab-mixed-passed:<pack>` | `{ [日语原文]: true }` 循环测试通过 |
| `jp-gaokao-mixed-memory` / `jp-gaokao-mixed-passed` | 高考词库沿用旧 key（兼容既有进度） |

**判定（唯一）**：

```
已掌握(word)  ≡  连续答对次数 >= 5  OR  通过过循环测试
```

- `isMastered(word)` —— 唯一判定函数（不要再写 `isKnown` / `isPassed` 这类近义谓词）。
- `masteredCount()` —— 并集去重计数。
- `recordCorrect(word)` —— 连续答对次数 +1（每次答对都调，返回最新值）。
- `recordWrong(word)` —— 连续次数清零 **且** 撤销 `passed` 标记。
- `markPassed(word)` —— 循环测试通过，记 `passed`。
- `resetAll()` —— 两份一起清空（重置后从头开始）。

**范围**：只有词汇包有「已掌握」——
`VOCAB_PACK_IDS = ["jp-gaokao","jp-n5","jp-n4","jp-n3","jp-n2","jp-n1"]`。
假名、变形、句子生长课程没有这个状态，也不显示「掌握 N」。

---

## 2. 循环测试（词汇课 + 无分类测试共用）

实现：`app/pages/jp-game/[coursePackId]/[id].vue` + `app/composables/jp/useJpCycleTest.ts`

| 事件 | 行为 |
|---|---|
| 初始队列 | 每词只排一次（无分类打乱；分类课保持课内顺序） |
| 每次答对 | `recordCorrect` → 连续次数 +1 |
| 连续答对 3 次 | 通过：`markPassed(word)` + 写学习记录（`recordStatement`）+ 删掉后面该词的副本 |
| 连续答对 5 次 | 也算掌握（同一 `markPassed`） → 写记录 + 删副本 |
| 答错 | `recordWrong`（清零 + 撤销 passed）；自动追加 **5 次**重复，插在当前题之后 **5–7** 个词，**最多 2 批** |
| 通过 | **才**写学习记录（未通过的词不进「已学记录」） |

- 通过阈值 `CYCLE_PASS_STREAK = 3`、连对阈值 `GAOKAO_MASTER_THRESHOLD = 5`。
- 页面上的「当前连续 N/3」读的是 `vocabMemory.count(word)`（不再另存一份 `cycleStreak`）。

---

## 3. 已学记录

实现：`app/composables/jp/useJpStorage.ts` + `app/pages/jp-record/index.vue`

- key = **`courseId/statementId`**。
- **无分类测试的 statementId = `来源课程id#语句id`**（如 `jp-n5-01#01`）——各课语句 id 都是 `01、02…`，不唯一化就会一条记录命中几十个词。
- 旧格式 `jp-n5-all/01`（无分类早期）有歧义 → 记录页忽略，不当词显示。
- 去重**按每门课独立**（`cid|kind|japanese`）；同一个词在无分类与分类课里各显示一次。
- 概览计数（单词/句子/假名）按「类型 + 日语原文」去重。
- 记录页的「掌握 N」= 该课语句里 `isMastered(日语原文)` 为真的个数（来自第 1 节，不存第二份）。
- 非词汇课程不显示「掌握」。

---

## 4. 无分类测试

实现：`app/composables/jp/useJpCourses.ts` → `fetchMixedStatements(packId)`

- 虚拟课程 id = `<packId>-all`（`mixedCourseIdOf`）。
- 语句 = 各课语句聚合，**按日语原文去重**，id 唯一化为 `courseId#id`。
- 只考 `isMastered(word) === false` 的词。
- 全部已掌握（过滤后没有题）→ **弹面板询问**是否重置；点「重置并重新测试」→ `resetAll()` → 重新从整库开始；点「返回课程」→ 回首页。
- 写记录：只有循环测试通过（连对 3 次 / 连对 5 次）才 `recordStatement`。

---

## 5. 规则 → 断言对照

| 规则 | 对应测试 |
|---|---|
| 已掌握 = 连对 5 次 ∪ 循环通过 | `tests/offline-tts/spec-mastery.ts` |
| 答错清零 + 撤销 passed | 同上 |
| masteredCount 是并集（不重复计） | 同上 |
| resetAll 清空两份 | 同上 |
| 旧 key（jp-gaokao-*）仍可读 | 同上 |

跑法：`node tests/offline-tts/run.cjs`（全部 spec 都必须全绿）。

---

## 6. 变更记录

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-11-24 | v1.2.50 | 两条判定并存：连对 5 次 或 循环通过一次 |
| 2026-12-22 | v1.2.51 | 收敛为单一数据源：`isKnown/isPassed/knownCount/passedCount/clearPassed` 删除；`isMastered/masteredCount` 就是并集；删除 `record.masteredStatements / record.masteredCount / recordMastered`；页面 `cycleStreak` 改为读 `vocabMemory.count` |
