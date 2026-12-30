// 社区课程 —— 上传 / 审核 / 下载 / 导入 / 后续自动更新

## 用户看到的入口

- 侧栏「📥 课程下载」→ `/jp-courses/`
  - 已上架课程卡片：等级 · 版本 · 标题 · 简介 · 作者 · 课数/句数 · 更新时间 · 导入次数
  - 「导入到课程」→ 写入本机「导入课程包」→ 出现在首页「课程」页、可直接进学习页/练习页
  - 「下载 JSON」→ 导出单文件课程包（可分享 / 再用首页「导入课程包」导入）
  - 「⬆️ 上传课程」→ 选课程包 JSON（`{coursePacks, courses}`）或单课 JSON（`id + statements`），填标题/作者/等级/简介 → 提交 → **待审核**
  - 「我的上传」→ 状态（待审核 / 已通过 / 未通过+管理员备注）· 「上传新版本」→ 版本 +1，重新进入待审核
- 管理后台 `/jp-admin/`（侧栏没有固定入口；在课程下载页右上角「🛡️ 审核管理」出现 —— 需要已登录管理账号）
  - 管理账号登录 → 待审核 / 已通过 / 未通过 / 全部 四个视图
  - 操作：✓ 通过（上架到课程下载页）· ✗ 拒绝（可填原因）· 下架（回到待审核）· 删除
- 首页挂载时自动 `checkCommunityUpdates()`：
  - 已导入（订阅）的课程如果作者上传了新版本、且管理员已通过 → 自动把新版写回本机导入存储 → 首页显示提示「已自动更新课程：xxx」
  - 「课程下载」页的「刷新 / 检查更新」也会立即检查

## 管理账号（演示）

- **审核账号（服务器模式）：lsp → `1661769641@qq.com` / `123456`**（该 user_id 已在服务端 `community_admins` 表中；登录 `/jp-admin/` 即可审核）
- 本机模式回退用的演示账号：`admin` / `jplingo-admin`（`COMMUNITY_ADMIN_ACCOUNT` / `COMMUNITY_ADMIN_PASSWORD`，仅表不存在时的本机回退；界面上不再显示提示）

## 数据存哪

**当前版本：localStorage（同一浏览器内共享，多标签实时共用）** —— 部署环境没有可用的服务端库表（自托管 Supabase `api.jplingo.cn` 能用，但没有给本机开放建表权限），所以先做成「本机社区版」：

| key | 内容 |
|---|---|
| `jp-lingo-community-v1` | 上传的课程列表：`CommunityCourse[]`（含 `payload` 课程包、`status`、`version`、`downloads` …） |
| `jp-lingo-community-subs-v1` | 订阅记录（已导入的课程）：`{courseId, version, title, importedAt}[]` |
| `jp-lingo-community-admin-v1` | 管理员登录态（`1`） |
| `jp-lingo-imported-packs`（已有） | 导入课程包存储（课程页 / 续习页读它） |

> 局限：数据只在当前浏览器里 —— 别人上传的课程你看不到；要真正多人共用得接服务端（下面的 SQL 草案 + Supabase）。

## 数据形状（与后续 Supabase 表对齐）

```ts
interface CommunityCourse {
  id: string; title: string; description: string; author: string; level: string;
  status: "pending" | "approved" | "rejected";
  version: number; createdAt: string; updatedAt: string;
  reviewNote: string; reviewedAt: string; downloads: number;
  courseCount: number; statementCount: number; packIds: string[];
  payload: { coursePacks: JpCoursePack[]; courses: Record<string, JpCourse> };
}
```

## 后续接 Supabase（设计）

见 `self-host/db/0002_community_courses.sql` 草案：
- `community_courses`（owner_id、payload jsonb、status、version、downloads…）
- `community_admins`（管理员 user_id）
- `is_community_admin()` SECURITY DEFINER 函数
- RLS：已通过的课程所有人可读；上传者只能看自己的 / 改自己的；管理员可改状态
- 前端只需把 `useJpCommunity.ts` 里的 localStorage 读写换成 supabase 查询（导出的函数签名不变）
- 管理账号：用 service_role 调 GoTrue `/auth/v1/admin/users` 建号 → 插入 `community_admins`

## 校验规则（上传时）

- 文件 ≤ 5MB，合法 JSON
- 课程包：`coursePacks[]` + `courses{}`；每门课 `statements` 非空
- 或单课：`id + statements`
- 统计：课数、句数、包含的课程包 id

## 自测（CDP 实操）

脚本：`D:\\my-project\\.tmp-cdp-community.cjs`（用无头 Edge 实际点击走完整流程）
1. `/jp-courses/` 点「上传课程」→ 设文件 → 解析 `1 课 · 2 句` → 提交 → 「待审核」出现在「我的上传」
2. `/jp-admin/` 登录 admin → 待审核列表 → `.c-btn--ok` 通过 → 已上架
3. `/jp-courses/` 卡片出现 → 「导入到课程」→ `jp-lingo-imported-packs` 有 `cc-demo-pack`（2 句）+ 订阅 v1
4. 「上传新版本」v2（3 句）→ 管理员通过 → 打开 `/jp-home/` → 提示「已自动更新课程：社区测试课」→ 导入存储里 3 句 ✓ 订阅变 v2 ✓
