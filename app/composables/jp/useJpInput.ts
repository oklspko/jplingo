// 日语连词成句输入判定（状态机），对齐 earthworm-main 的 composables/main/question.ts 判定效果。
//
// 关键约定：
//   1. 「当前正在输入哪个意群（哪条下划线）」只由状态机显式切换（空格前进 / 修复跳转），
//      不再根据隐藏输入框的光标位置反推。隐藏输入框的 value 只承载「当前活动意群」的原始输入，
//      所以点发音按钮失焦、再点输入区重新聚焦时，Android WebView 按触点重排光标不会把下划线
//      锁到别的意群；重新聚焦时调用方调用 restoreCursor() 把光标交回活动词末尾即可。
//   2. 空格是命令、不是词内字符。applyTypedInput 会在任意位置识别并消费空格，
//      绝不会把空格写进词里再整串 split / 重排。旧实现把整句拼在输入框里、只在
//      el.value.endsWith(" ") 时才当空格命令：答错后修复中间错词，空格插在整串中间 →
//      判断失效 → 多出一个空词槽、后面的词整体左移，改对了也没法用空格提交，只能点按钮。
//   3. incorrect 只在 submit 时一次性标记，修复过程中保持不变（不实时推导）。
//      修复沿用 Input / Fix / Fix_Input 状态机：答错提交后进入 Fix，**不自动跳转**；
//      必须先按空格才进入第一个错词（Fix_Input）；之后空格跳到下一个错词、最后一个错词空格重新提交。
//      Fix 下自动跳转和按字母/退格直接进入修复都已关闭。
//      Fix_Input 下当前词为空时退格回上一个错词并删其末字；正常 Input 下空位退格回上一个有内容的词并删末字。
import { computed, nextTick, reactive, ref } from "vue";
import type { JpToken } from "~/types/jp";
import { checkToken } from "~/composables/jp/useJpRomaji";

export interface JpInputWord {
  text: string; // 汉字/原文（错误时展示的标准答案）
  kana: string; // 假名（目标读音）
  userInput: string; // 用户原始输入（罗马字或直接假名）
  incorrect: boolean; // 上次提交判错（持久，直到下次提交）
  isActive: boolean; // 下划线当前锁定的意群
  id: number; // token 序号
}

interface JpInputOptions {
  tokens: () => JpToken[];
  isSingleKana: () => boolean;
  /** 把隐藏输入框的光标放到 position（只在活动意群的文本内，0..len） */
  setInputCursorPosition: (position: number) => void;
  inputChangedCallback?: (e: KeyboardEvent) => void;
  fixCallback?: () => void; // 跳转到错误词时触发（播放跳转音）
}

enum Mode {
  Input = "input",
  Fix = "fix",
  Fix_Input = "fix-input",
}

const separator = " ";

export function useJpInput(options: JpInputOptions) {
  const mode = ref<Mode>(Mode.Input);
  const userInputWords = reactive<JpInputWord[]>([]);
  // 当前活动意群下标；-1 = 没有活动意群（提交后 / Fix 等待进入修复 / 答对后）
  const activeIndex = ref(-1);
  let currentEditWord: JpInputWord | undefined;

  // 隐藏输入框的 value：只包含当前活动意群的原始输入，不再是整句拼接串。
  const inputValue = computed(() => userInputWords[activeIndex.value]?.userInput ?? "");

  function createWord(token: JpToken, id: number) {
    return reactive<JpInputWord>({
      text: token.text,
      kana: token.kana,
      userInput: "",
      incorrect: false,
      isActive: false,
      id,
    });
  }

  function setupUserInputWords() {
    userInputWords.splice(0, userInputWords.length);
    options.tokens().forEach((token, id) => {
      userInputWords.push(createWord(token, id));
    });
  }

  function setActiveWord(index: number | null) {
    activeIndex.value = index === null ? -1 : index;
    userInputWords.forEach((word, i) => {
      word.isActive = activeIndex.value === i;
    });
  }

  function getActiveWord(): JpInputWord | undefined {
    return userInputWords[activeIndex.value];
  }

  function getActiveIndex() {
    return activeIndex.value;
  }

  /** 删掉某个词输入的最后一个字符（按 Unicode 码点，避免代理对截断）。 */
  function deleteLastInputChar(word: JpInputWord) {
    const chars = Array.from(word.userInput);
    if (!chars.length) return;
    chars.pop();
    word.userInput = chars.join("");
  }

  /**
   * Input 模式下当前空位按退格：
   * 往左找最近一个还有内容的词，把下划线移回去并删掉它的末字；
   * 如果前面全是空位，只把下划线退回上一个槽（没有可删内容）。
   * 返回 true 表示已处理（调用方 preventDefault）。
   */
  function backspaceInInputMode(): boolean {
    if (mode.value !== Mode.Input) return false;
    const current = getActiveWord();
    if (!current || current.userInput.length > 0) return false; // 有内容：交给浏览器正常删
    const index = activeIndex.value;
    for (let i = index - 1; i >= 0; i--) {
      const previous = userInputWords[i];
      if (previous.userInput.length > 0) {
        setActiveWord(i);
        deleteLastInputChar(previous);
        restoreCursorNextTick();
        return true;
      }
    }
    if (index > 0) {
      setActiveWord(index - 1);
      restoreCursorNextTick();
      return true;
    }
    return false;
  }

  /**
   * 统一退格入口（桌面 keydown 与移动端 beforeinput 共用）：
   *   - Fix：答错提交后不自动跳转，必须先按空格（退格直接忽略，返回 false）
   *   - Fix_Input 当前修复词为空：回上一个错词并删掉它最后一个字符
   *   - Input 当前空位为空：回上一个有内容的词并删末字
   *   - 当前词有内容：返回 false，让浏览器/IME 正常删除一个字符
   */
  function handleBackspace(): boolean {
    if (mode.value === Mode.Fix) return false;
    if (mode.value === Mode.Fix_Input) {
      if (!isEmptyOfCurrentEditWord()) return false;
      void activePreviousIncorrectWord();
      return true;
    }
    return backspaceInInputMode();
  }

  // 把光标交回活动意群末尾（隐藏输入框里只有该意群的文本）。
  function restoreCursor() {
    options.setInputCursorPosition(inputValue.value.length);
  }

  function restoreCursorNextTick() {
    nextTick(restoreCursor);
  }

  function initialize() {
    mode.value = Mode.Input;
    currentEditWord = undefined;
    setupUserInputWords();
    setActiveWord(userInputWords.length ? 0 : null);
    restoreCursorNextTick();
  }

  // 隐藏输入框 value → 当前活动意群。调用方传 el.value（此时 el 里只有活动词的文本）。
  function setActiveWordInput(val: string) {
    const word = getActiveWord();
    if (!word) return;
    word.userInput = val;
  }

  // 隐藏输入框 input 事件（手机虚拟键盘）的唯一入口；桌面 keydown 走 handleKeyboardInput。
  // 返回 true = 这次输入被当成空格命令消费了，调用方应把 el.value 重置为 inputValue、
  // 光标放末尾（DOM 里残留的空格不能写回模型）。
  function applyTypedInput(val: string, submit?: () => void): boolean {
    const spaceAt = val.indexOf(separator);
    if (mode.value === Mode.Fix) {
      // 答错提交后必须先按空格才进入第一个错词；空白/字母/杂字符一律不自动跳转。
      if (val.length === 0) return false;
      if (spaceAt >= 0) fixFirstIncorrectWord();
      // 返回 true：页面把 DOM 里残留的非空格字符复位为空，不能带进错词
      return true;
    }
    if (spaceAt >= 0) {
      // 先把空格前的文本落到当前词（IME 可能与空格同一个 input 事件提交），再执行空格命令
      const typed = val.slice(0, spaceAt);
      if (typed) setActiveWordInput(typed);
      handleSpace(submit);
      return true;
    }
    setActiveWordInput(val);
    return false;
  }

  // ===== 判定 =====
  function isWordComplete(word: JpInputWord): boolean {
    const token = options.tokens()[word.id];
    if (!token) return false;
    return checkToken(word.userInput, token, options.isSingleKana());
  }

  function markIncorrectWord() {
    userInputWords.forEach((word) => {
      word.incorrect = !isWordComplete(word);
    });
  }

  function checkWordCorrect() {
    return userInputWords.every((w) => !w.incorrect);
  }

  // ===== 修复导航 =====
  function findNextIncorrectWord(): JpInputWord | undefined {
    if (!currentEditWord) return;
    const wordIndex = userInputWords.findIndex((w) => w.id === currentEditWord!.id);
    for (let i = wordIndex + 1; i < userInputWords.length; i++) {
      if (userInputWords[i].incorrect) return userInputWords[i];
    }
  }

  function isLastIncorrectWord() {
    return !findNextIncorrectWord();
  }

  function getFirstIncorrectWord(): JpInputWord | undefined {
    return userInputWords.find((w) => w.incorrect);
  }

  async function clearAndEditWord(word: JpInputWord) {
    word.userInput = "";
    currentEditWord = word;
    setActiveWord(userInputWords.findIndex((w) => w.id === word.id));
    options.fixCallback?.();
    await nextTick();
    restoreCursor();
  }

  function findPreviousIncorrectWord(): JpInputWord | undefined {
    if (!currentEditWord) return;
    const wordIndex = userInputWords.findIndex((w) => w.id === currentEditWord!.id);
    for (let i = wordIndex - 1; i >= 0; i--) {
      if (userInputWords[i].incorrect) return userInputWords[i];
    }
  }

  async function activePreviousIncorrectWord() {
    const previous = findPreviousIncorrectWord();
    if (!previous) return;
    currentEditWord = previous;
    setActiveWord(userInputWords.findIndex((w) => w.id === previous.id));
    // 回到上一个错词时顺手删掉它的末字，符合「退格 = 往回删」的直觉
    deleteLastInputChar(previous);
    await nextTick();
    restoreCursor();
  }

  function isEmptyOfCurrentEditWord() {
    return !currentEditWord || currentEditWord.userInput.length <= 0;
  }

  // ===== 提交 =====
  function submitAnswer(correctCallback?: () => void, wrongCallback?: () => void) {
    if (mode.value === Mode.Fix) return; // Fix 模式下不能提交（必须先进修复）
    setActiveWord(null);
    markIncorrectWord();

    if (checkWordCorrect()) {
      mode.value = Mode.Input;
      currentEditWord = undefined;
      correctCallback?.();
    } else {
      mode.value = Mode.Fix;
      currentEditWord = undefined;
      wrongCallback?.();
    }
  }

  async function fixFirstIncorrectWord() {
    if (mode.value !== Mode.Fix) return;
    const first = getFirstIncorrectWord();
    if (!first) return;
    mode.value = Mode.Fix_Input;
    await clearAndEditWord(first);
  }

  async function fixNextIncorrectWord() {
    if (mode.value !== Mode.Fix_Input) return;
    const next = findNextIncorrectWord();
    if (!next) return;
    await clearAndEditWord(next);
  }

  async function fixIncorrectWord() {
    if (mode.value === Mode.Fix) await fixFirstIncorrectWord();
    else if (mode.value === Mode.Fix_Input) await fixNextIncorrectWord();
  }

  // 空格处理（桌面 keydown 与手机虚拟键盘 onInput 共用）。
  // 返回 true 表示「空格已被消费」（调用方应 preventDefault / 把 DOM 重置回 inputValue）。
  function handleSpace(submit?: () => void): boolean {
    // Fix：任意键进入修复，空格/退格不落字
    if (mode.value === Mode.Fix) {
      fixFirstIncorrectWord();
      return true;
    }
    // Fix_Input：最后一个错误词空格 = 重新提交；否则跳到下一个错误词
    if (mode.value === Mode.Fix_Input) {
      if (isLastIncorrectWord()) submit?.();
      else fixNextIncorrectWord();
      return true;
    }
    // Input：空格只负责「跳到下一个意群」，不做对错拦截（错/空都留到提交时统一判定）；
    // 只有最后一个意群的空格才触发提交判定。
    if (activeIndex.value < 0) return true;
    const lastIndex = userInputWords.length - 1;
    if (activeIndex.value >= lastIndex) {
      submit?.();
      return true;
    }
    setActiveWord(activeIndex.value + 1);
    restoreCursorNextTick();
    return true;
  }

  function handleKeyboardInput(e: KeyboardEvent, submit?: () => void) {
    // 禁止方向键移动光标（把编辑位置锁在活动意群内）
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
      return;
    }

    if (e.code === "Space") {
      if (handleSpace(submit)) e.preventDefault();
      return;
    }

    // 退格：当前空位才能往回跳并删上一意群末字；当前词有内容时交给浏览器正常删除。
    // 同时认 e.key，兼容个别 WebView 只给 key 不给 code 的情况。
    if (e.code === "Backspace" || e.key === "Backspace") {
      if (handleBackspace()) e.preventDefault();
      options.inputChangedCallback?.(e);
      return;
    }

    // Fix 模式：答错提交后不自动跳转，必须先按空格才进入第一个错词。
    // 字母/粘贴等可打印输入在 Fix 下不落字；退格也已在上面的分支忽略。
    if (mode.value === Mode.Fix) {
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
      }
      options.inputChangedCallback?.(e);
      return;
    }

    options.inputChangedCallback?.(e);
  }

  return {
    inputValue,
    userInputWords,
    initialize,
    setActiveWordInput,
    applyTypedInput,
    restoreCursor,
    submitAnswer,
    handleKeyboardInput,
    handleBackspace,
    handleSpace,
    fixIncorrectWord,
    fixFirstIncorrectWord,
    isFixMode: () => mode.value === Mode.Fix,
    isFixInputMode: () => mode.value === Mode.Fix_Input,
    getActiveIndex,
    findWordById: (id: number) => userInputWords.find((w) => w.id === id),
    currentEditWordId: () => currentEditWord?.id,
  };
}
