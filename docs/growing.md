# 句子生长（jp-growing）生成逻辑

> 对应代码：`app/composables/jp/useJpCourses.ts`（运行时出题）、`scripts/build-grow.cjs`（课程生成/校验）
> 对应断言：`tests/offline-tts/spec-growing.ts`、`tests/offline-tts/spec-growing-order.ts`
> 最后核对：2026-12-22 · v1.2.51

---

## 1. 它是什么

**一课一句话**：从「主谓短句」出发，逐成分生长成一句长句（加时间、地点、修饰语…）。

**词先句后、逐句循环**：不是先把单词一次背完再练句子，而是
> 写某个句子前，先把该句用到的、**尚未单练过**的单词按句内顺序练一遍 → 再进句子；
> 已练过的词**不再单独出现**，之后只在句子里以「出现在句子中」的方式复习 → 形成 词 → 句 → 词 → 句 的循环。

---

## 2. 数据模型

课程文件：`public/courses/jp-growing/jp-grow-01.json` …

```json
{
  "id": "jp-grow-01",
  "coursePackId": "jp-growing",
  "title": "早餐",
  "order": 1,
  "statements": [
    { "id": "01", "chinese": "我", "japanese": "私", "kana": "わたし", "romaji": "watashi",
      "tokens": [{ "text": "私", "kana": "わたし" }] },
    { "id": "30", "chinese": "我吃米饭。", "japanese": "私はご飯を食べます",
      "kana": "わたしはごはんをたべます", "romaji": "watashi wa gohan を tabemasu",
      "tokens": [
        { "text": "私", "kana": "わたし" }, { "text": "は", "kana": "は" },
        { "text": "ご飯", "kana": "ごはん" }, { "text": "を", "kana": "を" },
        { "text": "食べます", "kana": "たべます" }
      ] }
  ]
}
```

| 约定 | 说明 |
|---|---|
| 单词 | `tokens.length === 1` |
| 句子 | `tokens.length > 1` |
| 文件顺序 | 单词在前（定义顺序）；句子在后，**按 token 数升序、稳定** |
| id | 连续编号 `01..N`（`--write` / `--reorder` 时重编） |

**源定义**（在 `scripts/build-grow.cjs` 的 `LESSON_01..08` 里，`LESSONS` 表以 "01".."08" 索引）：

```js
const LESSON_01 = {
  id: "jp-grow-01", title: "早餐", order: 1,
  words: [ ["私", "わたし", "watashi", "我"], ... ],   // [日本語, かな, romaji, 中文]
  chain: [ ["私はご飯を食べます", "我吃米饭。"], ... ],  // 主链：每步只比上一步多 1~2 个新内容词
  extra: [ [..., ...], ... ],                          // 补充句（不参与主链「+1~2」约束）
};
```

---

## 3. 生成流水线（build-grow.cjs）

```
LESSON（words / chain / extra）
   │  tokenize()        贪心最长匹配
   ▼
tokens[{text,kana}] + kana + romaji
   │  build()           单词 + 句子 → 排序 → 编号
   ▼
statements → validate() 校验 → --write → public/courses/jp-growing/jp-grow-XX.json
```

### 3.1 tokenize：贪心最长匹配

1. 用 `words` 建 `kanaOf`（日本語 → かな）；
2. 从 `sentence[i]` 开始，找**最长**能匹配的单词 → push `{ text, kana }`，`i += 匹配长度`；
3. 匹配不到：`sentence[i]` 必须是**助词**（`PARTICLES` = 单字集合 `を で に は と も の な へ が よ り か ら ま で て`），
   否则直接抛错（`「…」第 N 个字「…」既不在单词表，也不是助词`）；
4. 助词 token 的 kana = 字本身。

> 所以句内每个内容词的 `text` 必须**精确等于**单词表里的 `japanese`（动词形态也必须一致：句子用 `食べます`，单词表就得是 `食べます`）。

### 3.2 句子字段的推导

- `kana` = 各 token 的 `kana` 顺序拼接；
- `romaji` = 各 token 的 romaji 用空格拼接：单词取 `words` 里的 romaji；助词 `は→wa`、`へ→e`；其余（如 `を`）保留 token 原文；
- `chinese` = 源定义里给的翻译。

### 3.3 排序与编号

```
statements = 单词（定义顺序） ++ 句子（token 数升序，稳定排序）
id = 01, 02, …（按上面顺序重新编号）
```

### 3.4 落盘保护

- 不写 `--write` 只预览 / 校验；
- 目标文件已存在时：新旧「日语句子集合」必须完全一致，否则**拒绝覆盖**（要改内容必须显式 `--force`）；
- `--reorder NN --write`：只把**已有课程**的句子按 token 数升序重排 + 重编 id，内容集合必须逐条一致，否则拒绝写入。

---

## 4. 落盘前校验（validate）

| # | 不变量 | 说明 |
|---|---|---|
| 1 | **词先句后** | 用运行时同一套 `buildGrowingOrder` 模拟：每个句子出现前，它用到的新内容词都已单练 |
| 2 | **已练词不重复单练** | 一个词只单练一次 |
| 3 | **助词只随句子** | 助词不得作为单词 |
| 4 | **内容词形式精确一致** | 句内 `tokens[].text` 必须等于单词表 `japanese` |
| 5 | **主链每步 +1~2 个新内容词** | 内容词数（不含助词）严格增加，且一次最多 +2；不设长度硬指标 |
| 6 | **全句「と」≤3** | 并列 + 「和某人一起」合计；超了必须拆句/去堆叠 |
| 7 | **同句内容词不重复** | 同一句内不能出现两次同一个内容词 |

另加：每个单词至少被一个句子用到；单词的 kana 必须是平假名、romaji 小写格式、中文不能含假名；**文件里句子长度必须升序**；**同一课不能有重复的句子**（否则 `buildGrowingOrder` 去重后会比数据少一条）；**每句连用的て形最多 2 个**（2026-12-22 新增，见下）。

> **て形上限（2026-12-22）**：用户反馈 11–14 课一句话里连了 8~9 个て形（「起きて顔を洗って歯を磨いて…」）训练过度 → `validate()` 新增一条：
> `tokens` 里以 て/で 结尾的非助词词（`起きて` `洗って` `広くて` …）**最多 2 个 / 句**。
> 09 的咖喱句也一并从 4 个压到 2 个。链的成长改回「加修饰语」（形容词/副词/名词）而不是继续接动词。

> **合计量 50–60（2026-12-22）**：每门课 `单词数 + 句子数` 必须在 **50–60** 之间（`validate()` 卡）。
> 09–14 从 66–87 压到 57 / 60×5；01 从 47 补到 51。
> 压缩方式：**从 extras 尾部删句 → 再用不到的单词从词表回收**（不动主链）。

> **同一用法单句上限（2026-12-22）**：`validate()` 新增 `USAGE_LIMITS` —— 同一种助词在一句话里的出现次数不能超过日语里的常用量：
>
> | 用法 | 上限 | 说明 |
> |---|---|---|
> | と | 2 | 并列通常 1~2 次；3 个以上改用「や」「とか」 |
> | や | 3 | 不完全列举 AやBやC：每项一个，4 项以内最多 3 个 |
> | と / や 混用 | ❌ 禁止 | **と = 完全列举，や = 不完全列举，不能在同一句里混作并列**（2026-12-23 纠正）。同句有「や」时，剩下的「と」只能是「友達と」这类伴随用法，最多 1 个 |
> | も | 2 | 「〜も〜も」常见 2 次 |
> | は | 2 | 主题 + 对比 |
> | が | 1 | 主语只出现 1 次 |
> | を | 2 | 3 个动作请拆句 |
> | に | 2 | 时间/地点/对象 |
> | で | 2 | 场所/手段 |
> | の | 2 | 连体修饰 |
> | へ / から / まで / より / か | 1 | |
>
> 为此 03–07 里 11 句 `と×3` 改成 **纯や列表**（`野菜や甘い果物や魚`、`料理や魚や天ぷら`、`部屋や台所やお風呂`、`日本語や漢字や単語`、`机や椅子や本棚やベッド`）——
> **と 与 や 绝不混用**（早先写成 `…や…と…` 是错的：と 表示完全列举、や 表示不完全列举）。`validate()` 也加了混用检测：句中有 `や` 时 `と` 最多 1 个（伴随用法）。
> 12 里 2 句 `を×3` 改成 `花で飾ります`。

---

## 5. 运行时出题：`buildGrowingOrder`

入口（`useJpCourses.ts`）：

```ts
export function buildPracticeOrder(packId, statements, chunkSize = 6, exposures?) {
  if (packId === "jp-growing") return buildGrowingOrder(statements, chunkSize);   // ← 句子生长走自己的
  return buildChunkedOrder(statements, chunkSize, exposures ?? getCourseExposures(packId));
}
```

**算法（稳定、确定性 —— 同一课每次出题顺序相同）**：

```
1) unique  = dedupeStatements(statements)             // 按 japanese 去重，保首次出现
2) { words, sentences } = splitWordsAndSentences(unique)   // tokens.length > 1 → 句子
3) ordered = sortSentencesShortToLong(sentences)      // token 数升序；同长度按原 index
4) wordByText = buildWordIndex(words)                 // japanese → word
5) learned = ∅, out = []
   for sentence of ordered:
       for w of unlearnedWordsIn(sentence, wordByText, learned):   // 按 token 顺序、同词去重
           out.push(w); learned.add(w.japanese)
       out.push(sentence)
6) for w of words: if (!learned.has(w.japanese)) out.push(w)       // 孤立词最后
```

**要点**：
- `unlearnedWordsIn` 只认 `wordByText.get(token.text)` —— **token 必须精确匹配单词的 `japanese`** 才会被单练；助词不在词表里 → 永不单练；
- `learned` 是「已单练」集合：**已练词永不再单练**；
- 输出长度 = 去重后词数 + 词外的句数（每词只单练一次，每句只出现一次）；
- 排序只是把句子从短到长排 —— 因为词是从句子里「按需抽」的，排序后只会让「新词 + 短句」更早出现，**不破坏词先句后**。

**示例（jp-grow-01 前 12 项出题，实测）**：
`私 → ご飯 → 食べます → 私はご飯を食べます → パン → 私はパンを食べます → 卵 → 私は卵を食べます → 毎朝 → 私は毎朝ご飯を食べます → 七時 → 私は毎朝七時にご飯を食べます`

（整课 47 项 = 29 词 + 18 句，与 `statements` 条数相同：每词单练一次、每句出现一次。）

---

## 6. 当前 14 门课（v1.2.54）

| 课 | 标题 | 单词 | 句子 | 合计 | 阶段 |
|---|---|---|---|---|---|
| jp-grow-01 | 早餐 | 29 | 22 | 51 | ① |
| jp-grow-02 | 图书馆读书 | 31 | 19 | 50 | ① |
| jp-grow-03 | 超市购物 | 34 | 21 | 55 | ① |
| jp-grow-04 | 餐厅吃饭 | 30 | 21 | 51 | ① |
| jp-grow-05 | 打扫房间 | 32 | 19 | 51 | ① |
| jp-grow-06 | 每天学习 | 32 | 20 | 52 | ② 形容词副词化 |
| jp-grow-07 | 我的房间 | 30 | 21 | 51 | ② |
| jp-grow-08 | 周末的公园 | 33 | 20 | 53 | ② |
| jp-grow-09 | 周六的咖喱 | 32 | 25 | 57 | ② 收尾（く/に 副词化）|
| jp-grow-10 | 暑假的旅行 | 37 | 23 | 60 | ② 收尾（形容词连用形 + 副词）|
| jp-grow-11 | 早晨的一天 | 36 | 24 | 60 | ③ 动词て形 |
| jp-grow-12 | 生日派对 | 34 | 26 | 60 | ③ て形 |
| jp-grow-13 | 周末爬山 | 34 | 26 | 60 | ③ て形 |
| jp-grow-14 | 学校的运动会 | 34 | 26 | 60 | ③ て形 |

> 合计 = 单词 + 句子，全部在 **50–60** 之间（2026-12-22 用户定，validate 会卡）。

## 7. 与练习页 / 学习页的关系

- `jp-growing` **不在** `VOCAB_PACK_IDS` → 不算词汇课 → **不走循环测试、没有「已掌握」**（见 RULES.md）；
- 练习页答对一次就 `recordStatement`，答错不扣什么；
- 学习页的题数（`getPracticeCount`）与音频预加载都走同一个 `buildPracticeOrder` → 与练习页出题顺序一致；
- 练习页运行时用 `kanaToInputRomaji(s.kana)` 重算 romaji（文件里的 `romaji` 只是兜底）。

---

## 8. 命令

```bash
node scripts/build-grow.cjs --lesson 01              # 校验 + 预览（不落盘）
node scripts/build-grow.cjs --lesson 01 --write       # 写出 public/courses/jp-growing/jp-grow-01.json
node scripts/build-grow.cjs --lesson 01 --write --force   # 内容有改动时才允许
node scripts/build-grow.cjs --reorder 01 --write      # 只重排已有课程的句子（内容必须一致）
```

新增课程后还要把它的 id 加进 `public/courses/course-packs.json` 的 `jp-growing.courses`。

---

## 9. 测试

| spec | 覆盖 |
|---|---|
| `spec-growing.ts` | 读**真实** 8 门课文件：五条不变量、短句在前、と≤3、不重复内容词、句子长度升序 |
| `spec-growing-order.ts` | 纯函数：空输入 / 全词保持原序 / 全句短句在前（稳定）/ 词先句后 / 助词与无匹配 token 不单练 / 同句重复词只单练一次 / 一词多句只在首次前单练 / 孤立词最后 |

---

## 10. 已知小细节

- `romaji` 字段里助词 `を` 仍是假名（生成器只映射了 `は→wa`、`へ→e`）；运行时会被 `kanaToInputRomaji(kana)` 重算，不影响练习；
- `PARTICLES` 是**单字**集合（`から`、`まで` 这类两字助词是逐字匹配来的）；
- 主链的「+1~2」只数**内容词**（不含助词）。
