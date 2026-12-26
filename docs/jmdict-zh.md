# 综合词典（jp-jmdict）并入说明

> 2026-12-26 · 词库从 12,400 行 → **25,976 行**；词卡从 11,022 → **24,552 张**

## 数据源

- **richardkuo2002/yomi-dictionary-data** — JMdict 常用词中「不在 JLPT 词表内」的 **16,503** 条，附（繁体）中文释义 + 例句
- 原始 **JMdict**（© EDRDG，CC BY-SA 4.0）经 scriptin/jmdict-simplified JSON 化
- 授权：**CC BY-SA 4.0**（署名 + 相同许可）→ `public/licenses/jmdict-zh-yomi.txt`

## 脚本

```bash
# ① 先重建 JLPT 词汇 + 课程包（它会重写 words.json）
node scripts/build-jlpt-vocab.mjs

# ② 再把综合词典并进去（必须在 ① 之后）
node scripts/build-jmdict-zh.mjs
#   首次需要缓存：.cache/yomi/entries.json + translations.json
#   （从 raw.githubusercontent.com 下载，走 gh-proxy；可 YOMI_PROXY 覆盖）
#   繁→简：opencc-js（临时装在 D:\my-project\.cache\tools；可用 OPENCC_TOOLS 覆盖）

# ③ 高低音重建（Kanjium accents.txt 缓存在 .cache/kanjium-accents.txt）
node scripts/build-pitch-accent.cjs

# ④ 数据热更新清单（已把 dict/word-accents.json 加进去）
node scripts/gen-data-manifest.cjs
```

- `scripts/build-jmdict-zh.mjs` 是**幂等**的：重复跑会先移除旧 `jp-jmdict` 行再重建 ✓
- 新 level：`{ id: "jp-jmdict", label: "综合词典", title: "JMdict 常用词（JLPT 之外）" }`
- 字段：`kanji` ← writings[0]（kanaOnly 时 = 读音）、`kana` ← readings[0]、`meaning` ← z 义项 `；` 连接后 OpenCC t→cn、`pos` ← JMdict 标签映射（n→名 …）、`category` 粗分（名词/动词/形容词/副词/其他）

## 数字

| 项 | 数 |
|---|---|
| 源词条 | 16,503 |
| 无中文（跳过）| 45 |
| 与现有词重复（写法+读音）跳过 | 2,882 |
| **并入 jp-jmdict** | **13,576** |
| words.json 总行数 | 12,400 → **25,976** |
| 分类 | 名词 8,941 · 动词 2,331 · 形容词 1,512 · 副词 326 · 其他 466 |
| 词卡（合并后）| 11,022 → **24,552** |
| 高低音覆盖 | 24,552 卡 → **17,013 条**（69.3%）|

## 同步改动

- `public/dict/words.json`（新增 level + 13,576 行）
- `public/dict/word-accents.json`（重建）
- `public/data/manifest.json`（重新生成；并将 `dict/word-accents.json` 加入 `gen-data-manifest.cjs` 的扫描清单）
- `tests/offline-tts/spec-word-cards.ts`：卡片总数 11022 → **24552**
- `tests/render-baseline/jp-words.txt`：重新生成
- 校验：`node tests/offline-tts/run.cjs` 0 失败；`nuxt build` ✓；`verify-render` 11 路由无差异 ✓

## 未做 / 注意

- **例句**：`word-examples.json` 没重建（Tatoeba 缓存 `.cache/tatoeba` 不在）→ 新词暂时没有例句，旧词例句不变
- **课程包**：综合词典只进词库浏览/搜索/词卡，**不生成练习课包**（jp-n* 课程未动）
- 中文释义由数据源的自动流程生成并校对，**不保证全对**（数据源 README 自述约 4% 被报问题已修）
- `.cache/yomi`, `.cache/kanjium-accents.txt`, `.cache/tatoeba` 都未进 git（缓存）
