<template>
  <div class="jp-page-wrap">
    <JpSidebar />
    <main class="jp-page-main">
      <div class="editor-container">
        <!-- ===== 顶部工具栏 ===== -->
        <header class="editor-header">
          <div>
            <h1>{{ isMobile ? "AI 日语课程制作" : "日语课程编辑器" }}</h1>
            <p class="editor-subtitle">
              {{ isMobile ? "复制提示词给 AI → 粘贴/导入生成的课程 JSON" : "创建、编辑、导出日语课程" }}
            </p>
          </div>
          <div class="editor-actions">
            <template v-if="!isMobile">
              <div ref="pickerEl" class="course-picker">
                <button class="editor-btn course-picker-trigger" @click="togglePicker">
                  <span class="picker-trigger-label">{{ selectedLabel || "📂 选择课程…" }}</span>
                  <span class="picker-caret">{{ pickerOpen ? "▴" : "▾" }}</span>
                </button>
                <transition name="picker">
                  <div v-if="pickerOpen" class="picker-panel">
                    <div v-for="g in courseGroups" :key="g.packId" class="picker-group">
                      <button class="picker-group-head" @click="toggleGroup(g.packId)">
                        <span class="picker-group-arrow">{{ isGroupOpen(g.packId) ? "▾" : "▸" }}</span>
                        <span class="picker-group-title">📁 {{ g.title }}</span>
                        <span class="picker-group-count">{{ g.options.length }}</span>
                      </button>
                      <div v-if="isGroupOpen(g.packId)" class="picker-group-body">
                        <button
                          v-for="opt in g.options"
                          :key="opt.key"
                          class="picker-option"
                          :class="{ active: opt.key === selectedKey }"
                          @click="selectCourse(opt)"
                        >
                          {{ opt.label }}
                        </button>
                      </div>
                    </div>
                    <div v-if="!courseGroups.length" class="picker-empty">暂无课程</div>
                  </div>
                </transition>
              </div>
              <button class="editor-btn" @click="loadSelectedCourse">加载</button>
              <button class="editor-btn" @click="showCreateModal = true">
                ➕ 新建
              </button>
            </template>
            <label class="editor-btn" :class="{ primary: isMobile }">
              📂 {{ isMobile ? "导入 JSON 文件" : "导入" }}
              <input
                type="file"
                accept=".json"
                style="display: none"
                @change="importJson"
              />
            </label>
            <button class="editor-btn" :class="{ primary: isMobile }" @click="openPasteModal">
              📋 {{ isMobile ? "粘贴 AI 生成的 JSON" : "粘贴导入" }}
            </button>
            <template v-if="!isMobile">
              <button
                class="editor-btn primary"
                @click="exportJson"
                :disabled="!course"
              >
                导出 JSON
              </button>
              <button
                class="editor-btn"
                @click="exportCoursePack"
                :disabled="!course"
              >
                📦 导出课程包
              </button>
              <button
                class="editor-btn primary"
                @click="exportAllCourses"
                :disabled="exportingAll"
              >
                {{ exportingAll ? "导出中…" : "📦 导出全部课程" }}
              </button>
            </template>
          </div>
        </header>

        <!-- ===== 使用说明（桌面端） ===== -->
        <section v-if="!isMobile" class="editor-help">
          <button class="help-toggle" @click="showHelp = !showHelp">
            <span>📖 使用说明：编辑器 + AI 制作自定义课程包</span>
            <span class="help-toggle-arrow">{{ showHelp ? "▲ 收起" : "▼ 展开" }}</span>
          </button>
          <div v-if="showHelp" class="help-body">
            <div class="help-step">
              <h3>① 手动制作</h3>
              <p>
                点「➕ 新建」建课程 → 填中文与日语（日语用空格分隔意群，如「私 は 水 を
                飲みます」）→ 点「→ 生成」自动补全假名 / 罗马字 / 意群 → 确认每句显示「✅
                校验通过」→ 导出。
              </p>
            </div>
            <div class="help-step">
              <h3>② 用 AI 批量生成</h3>
              <p>复制下面提示词发给 AI（Claude / ChatGPT 等），让它按格式生成课程 JSON，再「📋 粘贴导入」（直接粘贴代码）或「📂 导入」到编辑器微调：</p>
              <div class="prompt-box">
                <pre>{{ aiPrompt }}</pre>
                <button class="editor-btn small primary" @click="copyPrompt">📋 复制提示词</button>
              </div>
            </div>
            <div class="help-step">
              <h3>③ 导出成课程包，备份 / 迁移 / 分享</h3>
              <p>
                粘贴或文件导入的课程会直接保存到本地，「课程」页面立即可见、可直接学习。
                「📦 导出课程包」用于导出当前单课、「📦 导出全部课程」一次性打包全部课程（内置 +
                已导入），可备份，或在其它设备 / App 的「导入课程包」里再次导入。
              </p>
            </div>
          </div>
        </section>

        <!-- ===== 手机端：只保留 AI 制作导入 ===== -->
        <section v-else class="editor-help mobile-ai-guide">
          <button class="help-toggle" @click="showHelp = !showHelp">
            <span>🤖 AI 制作课程</span>
            <span class="help-toggle-arrow">{{ showHelp ? "▲ 收起" : "▼ 展开" }}</span>
          </button>
          <div v-if="showHelp" class="help-body">
            <div class="help-step">
              <h3>① 复制提示词给 AI</h3>
              <p>
                复制下面的提示词，发给 Claude / ChatGPT 等 AI，让它按格式生成课程 JSON。
              </p>
              <div class="prompt-box">
                <pre>{{ aiPrompt }}</pre>
                <button class="editor-btn small primary" @click="copyPrompt">📋 复制提示词</button>
              </div>
            </div>
            <div class="help-step">
              <h3>② 粘贴或导入生成的 JSON</h3>
              <p>
                点上方「📋 粘贴 AI 生成的 JSON」，或把 JSON 保存为文件后点「📂 导入 JSON 文件」。
                导入成功后会直接出现在首页课程列表，可立即学习。
              </p>
            </div>
            <p class="mobile-editor-note">
              手机端只支持 AI 制作导入，不再提供手动逐句编辑。
            </p>
          </div>
        </section>

        <!-- ===== 桌面端：词典状态 + 手动编辑主体 ===== -->
        <template v-if="!isMobile">
        <!-- ===== 词典状态（不阻塞编辑） ===== -->
        <div v-if="tokenizerError" class="dict-warning">
          <span>⚠️ 词典加载失败：自动「生成假名」不可用，请手动填写假名/罗马字。</span>
          <button class="dict-retry-btn" @click="onRetryTokenizer">重试加载</button>
        </div>
        <div v-else-if="!tokenizerReady" class="dict-loading-note">
          <span class="loading-spinner small"></span>
          <span>词典加载中… 期间可先手动编辑。</span>
        </div>

        <!-- ===== 编辑主体 ===== -->
        <div v-if="course" class="editor-body">
          <section class="editor-section">
            <h2>课程信息</h2>
            <div class="editor-row">
              <label>课程标题：</label>
              <input v-model="course.title" class="editor-input" />
            </div>
            <div class="editor-row">
              <label>课程包 ID：</label>
              <input v-model="course.coursePackId" class="editor-input" />
            </div>
          </section>

          <section class="editor-section">
            <div class="editor-section-header">
              <h2>句子列表（{{ course.statements.length }}）</h2>
              <button class="editor-btn primary" @click="addStatement">
                + 新增句子
              </button>
            </div>

            <div
              v-for="(stmt, index) in course.statements"
              :key="stmt.id"
              class="statement-card"
            >
              <div class="statement-header">
                <span class="statement-num">#{{ index + 1 }}</span>
                <div class="statement-header-actions">
                  <button
                    class="editor-btn small"
                    @click="moveUp(index)"
                    :disabled="index === 0"
                  >
                    ↑
                  </button>
                  <button
                    class="editor-btn small"
                    @click="moveDown(index)"
                    :disabled="index === course.statements.length - 1"
                  >
                    ↓
                  </button>
                  <button
                    class="editor-btn danger small"
                    @click="removeStatement(index)"
                  >
                    删除
                  </button>
                </div>
              </div>

              <div class="editor-row">
                <label>中文：</label>
                <input
                  v-model="stmt.chinese"
                  class="editor-input"
                  placeholder="输入中文意思"
                />
              </div>

              <div class="editor-row">
                <label>日语：</label>
                <input
                  v-model="stmt.japanese"
                  class="editor-input"
                  placeholder="用空格分隔意群，如：私 は 水 を 飲みます"
                  @blur="onJapaneseBlur(stmt)"
                />
                <button class="editor-btn small primary" @click="onJapaneseBlur(stmt)">
                  → 生成
                </button>
              </div>

              <div class="editor-row">
                <label>假名：</label>
                <input
                  v-model="stmt.kana"
                  class="editor-input"
                  placeholder="自动生成，可手动修改（用空格分隔）"
                />
              </div>

              <div class="editor-row">
                <label>罗马字：</label>
                <input
                  v-model="stmt.romaji"
                  class="editor-input"
                  placeholder="自动生成，可手动修改（用空格分隔）"
                />
              </div>

              <div class="tokens-section">
                <div class="tokens-header">
                  <span>意群拆分（{{ stmt.tokens.length }}）</span>
                  <div>
                    <button class="editor-btn small" @click="autoSplitTokens(stmt)">
                      按空格拆分
                    </button>
                    <button class="editor-btn small" @click="addToken(stmt)">
                      + 添加
                    </button>
                  </div>
                </div>
                <div class="tokens-list">
                  <div
                    v-for="(token, ti) in stmt.tokens"
                    :key="ti"
                    class="token-row"
                  >
                    <input
                      v-model="token.text"
                      placeholder="显示（汉字/假名）"
                      class="editor-input small"
                    />
                    <input
                      v-model="token.kana"
                      placeholder="假名"
                      class="editor-input small"
                    />
                    <button
                      class="editor-btn danger small"
                      @click="removeToken(stmt, ti)"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </div>

              <div
                class="validation"
                :class="{ ok: isStatementValid(stmt), bad: !isStatementValid(stmt) }"
              >
                <span v-if="isStatementValid(stmt)">✅ 数据校验通过</span>
                <span v-else>⚠️ {{ getValidationMessage(stmt) }}</span>
              </div>

              <div class="preview-section">
                <div class="preview-label">预览：</div>
                <div class="preview-chinese">{{ stmt.chinese }}</div>
                <div class="preview-words">
                  <div
                    v-for="(token, ti) in stmt.tokens"
                    :key="ti"
                    class="preview-word"
                  >
                    <div class="preview-word-input">{{ token.kana }}</div>
                    <div class="preview-word-text">{{ token.text }}</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        <!-- ===== 空状态 ===== -->
        <div v-else class="editor-empty">
          <div class="empty-icon">📝</div>
          <p>从上方下拉选择一个课程点「加载」，或点「➕ 新建」创建新课程</p>
          <p class="hint">支持编辑内置课程、已导入课程，也可新建自定义课程</p>
        </div>
        </template>
      </div>
    </main>

    <!-- ===== 新建课程弹窗 ===== -->
    <transition name="modal">
      <div v-if="showCreateModal" class="modal-mask" @click.self="closeCreateModal">
        <div class="modal-box">
          <h3>新建课程</h3>
          <div class="modal-row">
            <label>课程 ID：</label>
            <input
              v-model="newCourse.id"
              class="editor-input"
              placeholder="如 jp-03"
            />
          </div>
          <div class="modal-row">
            <label>课程标题：</label>
            <input
              v-model="newCourse.title"
              class="editor-input"
              placeholder="如 第三课"
            />
          </div>
          <div class="modal-row">
            <label>课程包 ID：</label>
            <input
              v-model="newCourse.coursePackId"
              class="editor-input"
              placeholder="如 my-pack"
            />
          </div>
          <div class="modal-actions">
            <button class="editor-btn" @click="closeCreateModal">取消</button>
            <button class="editor-btn primary" @click="createCourse">创建</button>
          </div>
        </div>
      </div>
    </transition>

    <!-- ===== 粘贴导入弹窗 ===== -->
    <transition name="modal">
      <div v-if="showPasteModal" class="modal-mask" @click.self="closePasteModal">
        <div class="modal-box modal-box--wide">
          <h3>粘贴导入课程</h3>
          <p class="paste-hint">
            把课程 JSON 代码粘到下面（支持单课 JSON 或课程包 JSON，可带
            <code>```json</code> 代码块），点「导入」直接建立课程，无需文件。
          </p>
          <textarea
            v-model="pasteText"
            class="paste-textarea"
            placeholder="在此粘贴 JSON 代码…"
            spellcheck="false"
          ></textarea>
          <p v-if="pasteError" class="paste-error">{{ pasteError }}</p>
          <div class="modal-actions">
            <button class="editor-btn" @click="closePasteModal">取消</button>
            <button class="editor-btn primary" @click="doPasteImport">导入</button>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import JpSidebar from "~/components/jp/JpSidebar.vue";
import { MOBILE_MAX_WIDTH } from "~/utils/jpViewport";
import { useJpEditorPicker } from "~/composables/jp/useJpEditorPicker";
import { useJpEditorCreate } from "~/composables/jp/useJpEditorCreate";
import { useJpEditorImport } from "~/composables/jp/useJpEditorImport";
import { useJpEditorStatements } from "~/composables/jp/useJpEditorStatements";
import { useJpEditorExport } from "~/composables/jp/useJpEditorExport";
import type { JpCourse } from "~/types/jp";

// 编辑器当前编辑的课程：**唯一一份**，由页面建 ref 后注入各 composable
// （课程选择器 / 新建 / 导入 / 句子编辑 / 导出都要读写它，各建一份就会分家）。
const course = ref<JpCourse | null>(null);

// 手机端（与全站 @media (max-width: 768px) 同一断点）只保留 AI 制作导入：
// 不渲染手动编辑界面、不加载分词词典、不自动加载课程列表。
const mobileQuery = `(max-width: ${MOBILE_MAX_WIDTH}px)`;
const isMobile = ref(
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(mobileQuery).matches
    : false,
);
let mobileMediaQuery: MediaQueryList | null = null;
function onMobileMediaChange(e: MediaQueryListEvent) {
  // 跨断点缩放/旋转时整页重载，保证「是否加载词典/课程列表」与界面模式一致
  if (e.matches !== isMobile.value) window.location.reload();
}
onMounted(() => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  mobileMediaQuery = window.matchMedia(mobileQuery);
  isMobile.value = mobileMediaQuery.matches;
  if (typeof mobileMediaQuery.addEventListener === "function") {
    mobileMediaQuery.addEventListener("change", onMobileMediaChange);
  } else {
    mobileMediaQuery.addListener?.(onMobileMediaChange);
  }
});
onBeforeUnmount(() => {
  if (!mobileMediaQuery) return;
  if (typeof mobileMediaQuery.removeEventListener === "function") {
    mobileMediaQuery.removeEventListener("change", onMobileMediaChange);
  } else {
    mobileMediaQuery.removeListener?.(onMobileMediaChange);
  }
});

// ===== 句子与分词编辑（含词典状态、使用说明、AI 提示词模板） =====
const {
  showHelp,
  aiPrompt,
  tokenizerReady,
  tokenizerError,
  onRetryTokenizer,
  addStatement,
  removeStatement,
  moveUp,
  moveDown,
  addToken,
  removeToken,
  onJapaneseBlur,
  autoSplitTokens,
  isStatementValid,
  getValidationMessage,
} = useJpEditorStatements(course, { enableTokenizer: !isMobile.value });

// ===== 课程选择器（含 onMounted(loadCourseOptions) 与 document click 监听注册） =====
// ⚠️ 它必须在上面几个 composable 之后调用：原页面里 tokenizer（`useJpTokenizer` 的 onMounted）
// 的注册早于 `onMounted(loadCourseOptions)`，Vue 按注册顺序执行，这里保持同序。
// 它同时是 `courseOptions` / `selectedKey` / `refreshCourseOptions` / `loadCourse` 的唯一持有者，
// 下面「新建」「导入」只注入这些返回值，不自己再 `fetchCoursePacks()` / `fetchCourse()`。
const {
  courseOptions,
  selectedKey,
  courseGroups,
  pickerEl,
  pickerOpen,
  selectedLabel,
  togglePicker,
  isGroupOpen,
  toggleGroup,
  selectCourse,
  loadSelectedCourse,
  refreshCourseOptions,
  loadCourse,
} = useJpEditorPicker(course, { autoLoad: !isMobile.value });

// ===== 新建课程 =====
const { showCreateModal, newCourse, closeCreateModal, createCourse } =
  useJpEditorCreate({ course, courseOptions, selectedKey, addStatement });

// ===== 导入（文件 / 粘贴） =====
const {
  importJson,
  showPasteModal,
  pasteText,
  pasteError,
  openPasteModal,
  closePasteModal,
  doPasteImport,
} = useJpEditorImport({ course, selectedKey, refreshCourseOptions, loadCourse });

// ===== 导出 =====
const { exportingAll, exportJson, exportCoursePack, exportAllCourses } =
  useJpEditorExport(course);

// ===== 复制 AI 提示词 =====
async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(aiPrompt);
    alert("已复制提示词，去粘贴给 AI 吧");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = aiPrompt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    alert("已复制提示词");
  }
}
</script>

<style scoped>
.jp-page-wrap {
  min-height: 100vh;
  background: linear-gradient(135deg, #f8fcff 0%, #f5fbff 40%, #fbfeff 100%);
}
.jp-page-main {
  margin-left: 220px;
  min-height: 100vh;
}
@media (max-width: 768px) {
  .jp-page-main {
    margin-left: 0;
  }

  .editor-container {
    padding: 28px 16px;
  }

  .editor-header {
    margin-bottom: 24px;
    gap: 16px;
  }

  .editor-header h1 {
    font-size: 24px;
  }

  .editor-actions {
    width: 100%;
  }

  .editor-actions .editor-btn {
    flex: 1 1 auto;
    padding: 12px 16px;
  }

  .prompt-box pre {
    max-height: 260px;
  }
}

.editor-container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 60px 40px;
  font-family: -apple-system, "Segoe UI", "Noto Sans JP", sans-serif;
}

/* 顶部 */
.editor-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding-bottom: 24px;
  border-bottom: 1px solid #e8f6ff;
  margin-bottom: 40px;
  gap: 24px;
  flex-wrap: wrap;
}

.editor-header h1 {
  font-size: 28px;
  margin: 0 0 6px;
  color: #075985;
  font-weight: 600;
}

.editor-subtitle {
  font-size: 14px;
  color: #7dd3fc;
  margin: 0;
}

.editor-actions {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}

/* 输入框 */
.editor-input {
  padding: 12px 16px;
  border: 2px solid #e8f6ff;
  border-radius: 10px;
  font-size: 14px;
  outline: none;
  width: 100%;
  box-sizing: border-box;
  background: #fff;
  color: #075985;
  transition: all 0.2s;
  font-family: inherit;
}

.editor-input::placeholder {
  color: #bae6fd;
}

.editor-input:focus {
  border-color: #bae6fd;
  box-shadow: 0 0 0 4px rgba(186, 230, 253, 0.2);
}

.editor-input.small {
  width: auto;
  min-width: 120px;
  flex: 1;
}

/* 按钮 */
.editor-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 12px 24px;
  border: 2px solid #e8f6ff;
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
  font-size: 14px;
  color: #0369a1;
  transition: all 0.2s;
  font-family: inherit;
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
}

.editor-btn:hover:not(:disabled) {
  background: #f5fbff;
  border-color: #bae6fd;
  color: #0284c7;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(186, 230, 253, 0.25);
}

.editor-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.editor-btn.primary {
  background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%);
  color: #075985;
  border-color: transparent;
  box-shadow: 0 4px 12px rgba(186, 230, 253, 0.4);
}

.editor-btn.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, #bae6fd 0%, #7dd3fc 100%);
  color: #075985;
  box-shadow: 0 6px 16px rgba(186, 230, 253, 0.55);
}

.editor-btn.danger {
  color: #ef4444;
  border-color: #fee2e2;
}

.editor-btn.danger:hover:not(:disabled) {
  background: #fef2f2;
  border-color: #fecaca;
  color: #dc2626;
}

.editor-btn.small {
  padding: 6px 12px;
  font-size: 13px;
  margin-left: 4px;
}

/* 区块 */
.editor-section {
  margin-bottom: 48px;
}

.editor-section h2 {
  font-size: 18px;
  margin-bottom: 20px;
  color: #075985;
  font-weight: 600;
}

.editor-section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.editor-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.editor-row label {
  min-width: 100px;
  color: #0369a1;
  font-size: 14px;
  font-weight: 500;
}

/* 句子卡片 */
.statement-card {
  border: 1px solid #e8f6ff;
  border-radius: 16px;
  padding: 24px;
  margin-bottom: 24px;
  background: #ffffff;
  box-shadow: 0 2px 12px rgba(186, 230, 253, 0.12);
}

.statement-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.statement-num {
  font-weight: 700;
  color: #075985;
  font-size: 16px;
}

.statement-header-actions {
  display: flex;
  gap: 6px;
}

/* Tokens */
.tokens-section {
  margin-top: 20px;
  padding: 20px;
  background: #f8fcff;
  border-radius: 12px;
  border: 1px dashed #bae6fd;
}

.tokens-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  font-size: 14px;
  color: #0369a1;
  font-weight: 500;
}

.tokens-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.token-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

/* 校验 */
.validation {
  margin-top: 20px;
  padding: 12px 16px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
}

.validation.ok {
  background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
  color: #16a34a;
}

.validation.bad {
  background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%);
  color: #dc2626;
}

/* 预览 */
.preview-section {
  margin-top: 20px;
  padding: 20px;
  background: #f8fcff;
  border-radius: 12px;
  border: 1px solid #e8f6ff;
}

.preview-label {
  font-size: 12px;
  color: #7dd3fc;
  margin-bottom: 14px;
  font-weight: 500;
}

.preview-chinese {
  font-size: 22px;
  text-align: center;
  color: #075985;
  margin-bottom: 20px;
  font-weight: 500;
}

.preview-words {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.preview-word {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 10px;
  border-bottom: 2px solid #bae6fd;
  min-height: 50px;
  justify-content: flex-end;
}

.preview-word-input {
  font-size: 22px;
  color: #075985;
}

.preview-word-text {
  font-size: 12px;
  color: #7dd3fc;
  margin-top: 4px;
}

/* 空状态 */
.editor-empty {
  text-align: center;
  padding: 100px 20px;
  color: #7dd3fc;
  font-size: 16px;
}

.editor-empty .hint {
  font-size: 13px;
  color: #bae6fd;
  margin-top: 12px;
}

.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
}

/* 加载 */
.loading-spinner {
  width: 40px;
  height: 40px;
  border: 4px solid #e8f6ff;
  border-top-color: #7dd3fc;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto 20px;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* ===== 使用说明 ===== */
.editor-help {
  margin-bottom: 32px;
  border: 1px solid #e8f6ff;
  border-radius: 16px;
  background: #ffffff;
  overflow: hidden;
}

.help-toggle {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding: 16px 20px;
  border: none;
  background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%);
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
  color: #075985;
  font-family: inherit;
}

.help-toggle-arrow {
  font-size: 13px;
  color: #0369a1;
}

.help-body {
  padding: 8px 20px 20px;
}

.help-step {
  padding: 16px 0;
  border-bottom: 1px dashed #e8f6ff;
}

.help-step:last-child {
  border-bottom: none;
}

.help-step h3 {
  font-size: 15px;
  color: #075985;
  margin: 0 0 8px;
  font-weight: 600;
}

.help-step p {
  font-size: 14px;
  line-height: 1.7;
  color: #0369a1;
  margin: 0;
}

.help-step code {
  background: #f0f9ff;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 13px;
  color: #0284c7;
}

.mobile-editor-note {
  margin: 10px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f0f9ff;
  color: #0369a1;
  font-size: 13px;
  line-height: 1.6;
}

.prompt-box {
  margin-top: 12px;
}

.prompt-box pre {
  margin: 0;
  padding: 16px;
  background: #f8fcff;
  border: 1px solid #e8f6ff;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.6;
  color: #075985;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 320px;
  overflow-y: auto;
  font-family: "SF Mono", "Consolas", monospace;
}

.prompt-box .editor-btn {
  margin-top: 10px;
}

/* ===== 弹窗 ===== */
.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(7, 89, 133, 0.25);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-box {
  background: #ffffff;
  border-radius: 20px;
  padding: 32px 40px;
  width: 90%;
  max-width: 480px;
  box-shadow: 0 20px 60px rgba(7, 89, 133, 0.2);
  animation: modalIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes modalIn {
  0% {
    opacity: 0;
    transform: scale(0.9) translateY(10px);
  }
  100% {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.modal-box h3 {
  font-size: 22px;
  color: #075985;
  margin: 0 0 24px;
  font-weight: 600;
}

.modal-box--wide {
  max-width: 720px;
}

.paste-hint {
  margin: 0 0 16px;
  font-size: 13px;
  line-height: 1.7;
  color: #0369a1;
}

.paste-hint code {
  background: #f0f9ff;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 12px;
  color: #0284c7;
}

.paste-textarea {
  width: 100%;
  min-height: 220px;
  padding: 12px 14px;
  border: 2px solid #e8f6ff;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.6;
  font-family: "SF Mono", "Consolas", monospace;
  color: #075985;
  background: #f8fcff;
  outline: none;
  resize: vertical;
  box-sizing: border-box;
  transition: all 0.2s;
}

.paste-textarea:focus {
  border-color: #bae6fd;
  box-shadow: 0 0 0 4px rgba(186, 230, 253, 0.2);
  background: #fff;
}

.paste-error {
  margin: 10px 0 0;
  font-size: 13px;
  color: #dc2626;
}

.modal-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.modal-row label {
  min-width: 90px;
  color: #0369a1;
  font-size: 14px;
  font-weight: 500;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 28px;
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.25s;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

/* ===== 自定义课程选择器（可折叠文件夹） ===== */
.course-picker {
  position: relative;
}

.course-picker-trigger {
  min-width: 240px;
  max-width: 360px;
  justify-content: space-between;
  gap: 12px;
}

.picker-trigger-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.picker-caret {
  font-size: 11px;
  color: #7dd3fc;
}

.picker-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 200;
  width: 320px;
  max-width: 80vw;
  max-height: 60vh;
  overflow-y: auto;
  background: #ffffff;
  border: 1px solid #e8f6ff;
  border-radius: 14px;
  box-shadow: 0 16px 40px rgba(7, 89, 133, 0.18);
  padding: 8px;
}

.picker-group {
  border-radius: 10px;
  overflow: hidden;
}

.picker-group + .picker-group {
  margin-top: 4px;
}

.picker-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  background: #f0f9ff;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  color: #075985;
  font-family: inherit;
  text-align: left;
  transition: background 0.15s;
}

.picker-group-head:hover {
  background: #e0f2fe;
}

.picker-group-arrow {
  flex-shrink: 0;
  width: 14px;
  color: #0284c7;
}

.picker-group-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.picker-group-count {
  flex-shrink: 0;
  padding: 1px 8px;
  border-radius: 999px;
  background: #bae6fd;
  color: #075985;
  font-size: 11px;
  font-weight: 600;
}

.picker-group-body {
  padding: 2px 0 4px;
}

.picker-option {
  display: block;
  width: 100%;
  padding: 9px 12px 9px 34px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  color: #0369a1;
  font-family: inherit;
  text-align: left;
  transition: background 0.15s;
}

.picker-option:hover {
  background: #f5fbff;
}

.picker-option.active {
  background: #e0f2fe;
  color: #075985;
  font-weight: 600;
}

.picker-empty {
  padding: 20px;
  text-align: center;
  color: #7dd3fc;
  font-size: 13px;
}

/* 选择器面板过渡 */
.picker-enter-active,
.picker-leave-active {
  transition: opacity 0.15s, transform 0.15s;
}

.picker-enter-from,
.picker-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

/* ===== 词典状态提示 ===== */
.dict-warning {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 24px;
  padding: 12px 16px;
  border: 1px solid #fde68a;
  border-radius: 10px;
  background: #fffbeb;
  color: #92400e;
  font-size: 14px;
  line-height: 1.6;
}

.dict-retry-btn {
  padding: 6px 14px;
  border: 1px solid #fbbf24;
  border-radius: 8px;
  background: #fff;
  color: #92400e;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
  white-space: nowrap;
}

.dict-retry-btn:hover {
  background: #fef3c7;
  border-color: #f59e0b;
  color: #78350f;
}

.dict-loading-note {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 24px;
  padding: 10px 16px;
  border: 1px dashed #bae6fd;
  border-radius: 10px;
  background: #f8fcff;
  color: #0369a1;
  font-size: 13px;
}

.loading-spinner.small {
  width: 16px;
  height: 16px;
  border-width: 2px;
  margin: 0;
  flex-shrink: 0;
}
</style>
