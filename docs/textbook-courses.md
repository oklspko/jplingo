# 教材分课单词课程（热门日语课本 · 单词课程）

> 2026-12-30 上线：8 册 / 209 课 / 8905 词，通过普通用户账号 **lsp** 上传，管理员审核通过并上架到「课程下载」。

## 默认普通用户测试账号：lsp

| 项 | 值 |
|---|---|
| 邮箱 | `1661769641@qq.com` |
| 密码 | `123456` |
| 显示名 | **lsp**（Supabase `user_metadata`: `name` / `display_name` / `nickname`）|
| user id | `f398d8ad-ff26-436b-bf51-177ae2e666da` |
| 用途 | 默认的普通用户测试账号（上传、审核流程测试）；上传的教材课程 author = `lsp` |

> 管理账号：`admin@jplingo.cn` / `JpLingo@Admin2026`（见 docs/community-courses.md）

## 已上架的教材分册（community_courses，全部 approved v1，author=lsp）

| 分册（packId）| 册名 | 课数 | 词数 |
|---|---|---|---|
| `biaori-chuxiang` | 新标日 初级上 · 分课单词 | 24 | 1058 |
| `biaori-chuxia` | 新标日 初级下 · 分课单词 | 24 | 1060 |
| `biaori-zhongshang` | 新标日 中级上 · 分课单词 | 16 | 1636 |
| `biaori-zhongxia` | 新标日 中级下 · 分课单词 | 9 | 1036 |
| `minna-shokyu-1` | 大家的日语 初级 1 · 分课单词 | 25 | 871 |
| `minna-shokyu-2` | 大家的日语 初级 2 · 分课单词 | 25 | 874 |
| `xinqidian-chushang` | 日语新起点 初级上 · 分课单词 | 43 | 1117 |
| `xinqidian-chuxia` | 日语新起点 初级下 · 分课单词 | 43 | 1253 |
| **合计** | | **209 课** | **8905 词** |

### 数据来源（社区开源词表）

| 教材 | 来源 | 备注 |
|---|---|---|
| 新版标准日本语（初级上/下、中级上/下）| [EatleNew/Japanese-learning](https://github.com/EatleNew/Japanese-learning) `assets/source-json/word*.json` | MIT；栏目 `[假名(写法), 中文, 音调…]`。中级下数据只有 9 课（源数据如此）|
| 大家的日语 初级 1/2（第 1–25 / 26–50 课）| [manesec-web/study-minna-no-nihongo-vocabulary-basic](https://github.com/manesec-web/study-minna-no-nihongo-vocabulary-basic) `vol/lesson_N.json`（drawing[]）| LGPL-2.1；繁体释义用 OpenCC 转简体 |
| 日语新起点 初级上/下 | [zhenyw/fresh_start_in_japanese_elementary_1](https://github.com/zhenyw/fresh_start_in_japanese_elementary_1) / [_2](https://github.com/zhenyw/fresh_start_in_japanese_elementary_2) 的 Anki txt（FRONT/BACK）| 上 40 课+4 专题、下 37 课+小测；含音调符号已在解析时去掉 |

> **综合日语**：搜了 GitHub（无可用分课词表）与网页（只有 Anki 共享牌组 / 扫描版）→ 暂无可用开源词表，**本次未收录** ✗。后续找到合适数据源可再补。

## 课程格式（参考「单词课程」jp-n5）

每册一个课程包（single-file pack），每课一个 course：

```json
{
  "coursePacks": [{ "id": "biaori-chuxiang", "title": "新标日 初级上 · 分课单词", "language": "ja", "level": "初级", "description": "...", "courses": ["biaori-chuxiang-01", "..."] }],
  "courses": {
    "biaori-chuxiang/biaori-chuxiang-01": {
      "id": "biaori-chuxiang-01", "coursePackId": "biaori-chuxiang", "title": "第一课", "order": 1,
      "statements": [
        { "id": "01", "chinese": "中国人", "japanese": "中国人", "kana": "ちゅうごくじん", "romaji": "chuugokujin", "tokens": [{ "text": "中国人", "kana": "ちゅうごくじん" }] }
      ]
    }
  }
}
```

- statement = 一课一个词：看中文写假名（和 jp-n5 单词课一致 ✓），tokens 只有一个词
- 练习页/学习页直接复用单词课程逻辑（提示罗马字/假名、提交、纠错、循环测试按 jp-n5 同款走）
- 导入后在首页「课程」页出现：**新标日 初级上 · 分课单词** → 24 课，学完一册自动更新（社区订阅）

## 生成脚本

`scripts/build-textbook-courses.mjs`

```bash
# 源文件放好（见脚本头部注释）：
#   e-word.json e-word1.json e-word2.json e-word3.json
#   minna-zip/<repo>/vol/lesson_1..50.json
#   fs1.txt fs2.txt
TEXTBOOK_SRC=D:\my-project\.cache node scripts/build-textbook-courses.mjs
# → TEXTBOOK_OUT（默认 .cache/textbooks）：
#   biaori-*.json / minna-*.json / xinqidian-*.json + manifest.json
```

解析要点（踩坑）：
- 标日：`假名(写法)`；纯假名词直接用写法作读音；片假名读音转平假名（外来语）
- 新起点：FRONT 可能带音调符号（`もしもし①`）→ 去掉；BACK 的 `（いま①）` 不一定有 → 假名写法自身作读音；注意 **⓪ 是 U+24EA**（不是 ①–⑨ 的 U+2460 段）
- 去重：同课内（写法+读音）去重；清洗后非平假名的读音丢弃

## 上传与审核（本次执行记录）

- 用 `1661769641@qq.com` 登录 → POST `/rest/v1/community_courses`（owner_id = 该用户，status=pending，author=lsp）8 条 ✓
- 用 `admin@jplingo.cn` PATCH → `status=approved` + review 字段 ✓
- 最终 `community_courses`：8 条 approved v1（见上表）；线上 `/jp-courses/` 显示 8 张卡 ✓
- 实测导入「新标日 初级上」→ 本机 `jp-lingo-imported-packs` 出现 `biaori-chuxiang:24` ✓ → 首页出现 ✓ → 学习页第一课「中国人 / ちゅうごくじん …」✓ → 练习页「中国人」✓
