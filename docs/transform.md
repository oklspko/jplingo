# 动词变形训练（jp-transform）— 2026-12-25 调整

- 生成：`node scripts/gen-transform-courses.mjs`
- 规则引擎：`tools/jp-transform/`（`verb-conjugate.mjs` / `conjugate.mjs` / `seeds.mjs`）
- 自测：`node tools/jp-transform/verify.mjs`（规则）· `node tools/jp-transform/verify-courses.mjs`（课程）
- 13 门课 × 30 题 = 390 题（3 门谓语句 + 10 门动词）

## 每题提示格式

```
原型（辞书形） → 释义（变形标签）
泳ぐ → 游泳（敬体·现在·肯定）      答题：泳ぎます
帰る → 回（家）（简体·过去·否定）   答题：帰らなかった
帰る → 回（家）（简体·过去·肯定）   答题：帰った
帰る → 回（家）（て形）            答题：帰って
```

标签沿用**名词谓语句**课程的写法：`敬体·现在·肯定 / 敬体·现在·否定 / 敬体·过去·肯定 / 敬体·过去·否定`、`简体·现在·否定 / 简体·过去·否定`、`简体·过去·肯定`。

## 动词课表

| 课程 id | 标题 | 练的变形（标签 → 答案形） | 引擎 formKey |
|---|---|---|---|
| jp-tr-verb-masu | 动词变形 · 敬体 | 敬体·现在·肯定 → ます ／ 敬体·现在·否定 → ません ／ 敬体·过去·肯定 → ました ／ 敬体·过去·否定 → ませんでした | masu / masen / mashita / masendeshita |
| jp-tr-verb-nai | 动词变形 · 简体否定 | 简体·现在·否定 → ない ／ 简体·过去·否定 → なかった | nai / nakatta |
| jp-tr-verb-ta | 动词变形 · 简体过去 | 简体·过去·肯定 → た形 | ta |
| jp-tr-verb-te | 动词变形 · て形 | て形 | te |
| jp-tr-verb-ba | 动词变形 · ば形 | ば形 | ba |
| jp-tr-verb-ishi | 动词变形 · 意志形 | 意志形 | volitional |
| jp-tr-verb-kanou | 动词变形 · 可能形 | 可能形 | potential |
| jp-tr-verb-ukemi | 动词变形 · 被动形 | 被动形 | passive |
| jp-tr-verb-shieki | 动词变形 · 使役形 | 使役形 | causative |
| jp-tr-verb-meirei | 动词变形 · 命令形 | 命令形 | imperative |

- 30 题里按 `i % forms.length` **轮换**本课的变形（敬体课 4 种各 7–8 题；简体否定课 2 种各 ~15 题）——每种变形都覆盖 ✓
- 必修动词（全部音便/例外/活用类别）与 五段・一段・サ変・カ変 四类覆盖不变 ✓
- 课程 id 不变（历史记录不受影响），只改 title / 提示文案 / 题目内容 ✓

## 新增的引擎变形（`verb-conjugate.mjs`）

- `masen` ← 由 masu 形把结尾 `ます` 换 `ません`
- `mashita` ← `ます` → `ました`
- `masendeshita` ← `ます` → `ませんでした`
- `nakatta` ← 由 nai 形把结尾 `ない` 换 `なかった`
- 例外照旧正确：来る → 来ません（きません）／来ました（きました）／来ませんでした（きませんでした）／来なかった（こなかった）；する → しません／しました／しませんでした／しなかった
