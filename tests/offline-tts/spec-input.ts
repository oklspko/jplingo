// 输入判定状态机的直接测试（useJpInput.ts），对齐 earthworm 的 Input/Fix/Fix_Input 语义。
// 关键不变量：
//   - incorrect 只在 submit 时一次性标记，修复过程中保持不变（不实时推导）。
//   - 下划线只由状态机显式切换，不从隐藏输入框光标反推（App 端点发音按钮失焦再聚焦不跳词）。
//   - 空格在任意位置都是命令：修复中间错词后按空格 = 跳下一个错词 / 提交，不做整串 split 重排。
// 运行：node tests/offline-tts/run.cjs
import { useJpInput } from "../../app/composables/jp/useJpInput";

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  [ok]" : "  [FAIL]"} ${name}${detail && !ok ? "  -> " + detail : ""}`);
}
function eq(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `实际 ${a}，期望 ${e}`);
}

const TOKENS = [
  { text: "私", kana: "わたし" },
  { text: "は", kana: "は" },
  { text: "犬", kana: "いぬ" },
];
const TOKENS5 = [
  { text: "私", kana: "わたし" },
  { text: "は", kana: "は" },
  { text: "犬", kana: "いぬ" },
  { text: "が", kana: "が" },
  { text: "好き", kana: "すき" },
];

function makeInput(tokens = TOKENS) {
  let cursor = 0;
  const fixCalls: string[] = [];
  const machine = useJpInput({
    tokens: () => tokens,
    isSingleKana: () => false,
    setInputCursorPosition: (p) => {
      cursor = p;
    },
    fixCallback: () => fixCalls.push("fix"),
  });
  return { machine, fixCalls, getCursor: () => cursor };
}

type Machine = ReturnType<typeof makeInput>["machine"];

// 模拟手机虚拟键盘的 input 事件：隐藏输入框里只有当前活动词的文本。
// 与答题页 onInput 走同一个入口 applyTypedInput；返回 true 时页面会把 el.value 复位。
function pressSpace(machine: Machine, submit?: () => void) {
  return machine.applyTypedInput(machine.inputValue.value + " ", submit);
}

function pressBackspace(machine: Machine) {
  const e = {
    code: "Backspace",
    key: "Backspace",
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
  machine.handleKeyboardInput(e as unknown as KeyboardEvent, () => {});
  return e;
}

// 逐词填完（中间用空格的命令前进，不触发提交）。
function typeWords(machine: Machine, parts: string[]) {
  parts.forEach((part, i) => {
    machine.setActiveWordInput(part);
    if (i < parts.length - 1) pressSpace(machine);
  });
}

function activeIds(machine: Machine) {
  return machine.userInputWords.map((w) => w.isActive);
}

async function main() {
  console.log("\n[1] 初始化：每个 token 一个词槽，只有第一个意群有下划线");
  {
    const { machine } = makeInput();
    machine.initialize();
    eq("3 个词槽", machine.userInputWords.length, 3);
    eq("第一个词活动", activeIds(machine), [true, false, false]);
    eq("隐藏输入框只承载活动词（初始为空）", machine.inputValue.value, "");
  }

  console.log("\n[2] 提交正确 → correctCallback + 回到 Input + 隐藏输入框清空、词内容保留");
  {
    const { machine } = makeInput();
    machine.initialize();
    let correct = 0;
    let wrong = 0;
    const submit = () => machine.submitAnswer(() => correct++, () => wrong++);
    typeWords(machine, ["わたし", "は", "いぬ"]);
    pressSpace(machine, submit); // 最后一个意群 + 空格 = 提交（手机 input 事件路径）
    eq("correct 回调触发", correct, 1);
    eq("wrong 回调未触发", wrong, 0);
    eq("输入框被清空", machine.inputValue.value, "");
    eq("仍在 Input 模式", machine.isFixMode(), false);
    eq(
      "已输入内容仍展示",
      machine.userInputWords.map((w) => w.userInput),
      ["わたし", "は", "いぬ"],
    );
  }

  console.log("\n[3] 提交错误 → wrongCallback + 进入 Fix + 只标错错词 + 清除活动下划线");
  {
    const { machine } = makeInput();
    machine.initialize();
    let correct = 0;
    let wrong = 0;
    typeWords(machine, ["わたし", "は", "ねこ"]); // 第三词应为 いぬ
    machine.submitAnswer(
      () => correct++,
      () => wrong++,
    );
    eq("wrong 回调触发", wrong, 1);
    eq("correct 回调未触发", correct, 0);
    eq("进入 Fix 模式", machine.isFixMode(), true);
    eq("前两词没错", [machine.userInputWords[0].incorrect, machine.userInputWords[1].incorrect], [false, false]);
    eq("第三词标错", machine.userInputWords[2].incorrect, true);
    eq("提交后没有活动意群", activeIds(machine), [false, false, false]);
  }

  console.log("\n[4] incorrect 只在提交时标记：修复中改对也不实时清除；重新提交才判定");
  {
    const { machine } = makeInput();
    machine.initialize();
    typeWords(machine, ["わたし", "は", "ねこ"]); // 第三词应为 いぬ
    machine.submitAnswer();
    machine.userInputWords[2].userInput = "いぬ";
    eq("改对后 incorrect 仍保持（直到下次提交）", machine.userInputWords[2].incorrect, true);
    await machine.fixFirstIncorrectWord();
    eq("进入 Fix_Input", machine.isFixInputMode(), true);
    eq("进入修复时错词被清空", machine.userInputWords[2].userInput, "");
    machine.setActiveWordInput("いぬ");
    let correct = 0;
    pressSpace(machine, () => machine.submitAnswer(() => correct++));
    eq("重新提交后判定为正确", correct, 1);
    eq("退出 Fix", machine.isFixMode(), false);
    eq("incorrect 在提交后才清除", machine.userInputWords[2].incorrect, false);
  }

  console.log("\n[5] Fix → 进入 Fix_Input 并清空第一个错词（fixFirstIncorrectWord 是异步的）");
  {
    const { machine, fixCalls } = makeInput();
    machine.initialize();
    typeWords(machine, ["ねこ", "は", "いぬ"]); // 第一词错（应为 わたし）
    machine.submitAnswer();
    await machine.fixFirstIncorrectWord();
    eq("进入 Fix_Input", machine.isFixInputMode(), true);
    eq("第一个错词被清空", machine.userInputWords[0].userInput, "");
    eq("下划线锁定到第一个错词", activeIds(machine), [true, false, false]);
    eq("触发 fix 跳转音", fixCalls.length, 1);
  }

  console.log("\n[6] Fix_Input：空格跳到下一个错词；最后一个错词空格 = 重新提交");
  {
    const { machine } = makeInput();
    machine.initialize();
    typeWords(machine, ["ねこ", "は", "ねこ"]); // 第一、三词错
    machine.submitAnswer();
    await machine.fixFirstIncorrectWord(); // 清空词 0
    let submitCalls = 0;
    const submit = () => {
      submitCalls++;
      machine.submitAnswer();
    };
    const consumed = pressSpace(machine, submit); // 当前不是最后一个错词 → 跳到词 2
    eq("空格被消费", consumed, true);
    eq("跳到下一个错词（词 2）", machine.getActiveIndex(), 2);
    eq("词 2 被清空", machine.userInputWords[2].userInput, "");
    eq("还没重新提交", submitCalls, 0);
    pressSpace(machine, submit); // 现在词 2 是最后一个错词 → 重新提交
    eq("最后一个错词空格 → 重新提交", submitCalls, 1);
  }

  console.log("\n[7] Fix_Input：当前错词为空时退格 → 回到上一个错词");
  {
    const { machine } = makeInput();
    machine.initialize();
    typeWords(machine, ["ねこ", "は", "ねこ"]);
    machine.submitAnswer();
    await machine.fixFirstIncorrectWord(); // 清空词 0
    pressSpace(machine); // 跳到词 2 并清空
    machine.handleKeyboardInput(
      { code: "Backspace", preventDefault() {} } as KeyboardEvent,
      () => {},
    );
    eq("退格后回到词 0（当前编辑词 id 回到 0）", machine.currentEditWordId(), 0);
    eq("下划线跟着回到词 0", machine.getActiveIndex(), 0);
  }

  console.log("\n[8] 回归·问题1：点发音按钮失焦后重新聚焦，下划线仍锁在正在输入的那个意群");
  {
    const { machine, getCursor } = makeInput();
    machine.initialize();
    machine.setActiveWordInput("わたし");
    pressSpace(machine); // → 词 1
    machine.setActiveWordInput("h"); // 输入到一半
    // 失焦 → 重新聚焦：页面只把光标交回 restoreCursor()，不再用光标位置反推活动词
    machine.restoreCursor();
    eq("重新聚焦不会切换活动意群", activeIds(machine), [false, true, false]);
    eq("活动意群仍是正在输入的那个", machine.getActiveIndex(), 1);
    eq("已输入内容不丢", machine.userInputWords[1].userInput, "h");
    eq("光标在活动意群文本内（不是整句坐标）", getCursor(), 1);
    eq(
      "其它意群未被写入",
      [machine.userInputWords[0].userInput, machine.userInputWords[2].userInput],
      ["わたし", ""],
    );
    // 输入到一半再点一次输入区：输入框里只有活动词，光标永远落在该词末尾
    machine.setActiveWordInput("hon");
    machine.restoreCursor();
    eq("多次点按后仍锁在活动意群", activeIds(machine), [false, true, false]);
    eq("光标锁在活动词末尾", getCursor(), 3);
  }

  console.log("\n[9] 回归·问题2：答错后修复中间错词，按空格应能提交（旧实现整串错位）");
  {
    const { machine } = makeInput(TOKENS5);
    machine.initialize();
    let correct = 0;
    let wrong = 0;
    const submit = () => machine.submitAnswer(() => correct++, () => wrong++);
    typeWords(machine, ["わたし", "は", "ねこ", "が", "すき"]); // 词 2 错
    pressSpace(machine, submit); // 手机空格提交 → 判错
    eq("第一次提交被判错", wrong, 1);
    eq("进入 Fix", machine.isFixMode(), true);

    // 手机键盘没有 keydown：答错后的第一下空格只应进入修复
    eq("空格被消费", pressSpace(machine, submit), true);
    eq("进入 Fix_Input", machine.isFixInputMode(), true);
    eq("定位到第一个错词（词 2）", machine.getActiveIndex(), 2);
    eq("错词被清空", machine.userInputWords[2].userInput, "");
    eq("修复中间错词时后面的正确词不被重排", [machine.userInputWords[3].userInput, machine.userInputWords[4].userInput], ["が", "すき"]);

    // 重新输入正确的词
    eq("普通输入不是命令", machine.applyTypedInput("いぬ"), false);
    eq("词 2 输入正确内容", machine.userInputWords[2].userInput, "いぬ");

    // 修改后直接按空格：这是最后一个错误词 → 应重新提交并判对
    pressSpace(machine, submit);
    eq("修改后的正确答案用空格提交成功", correct, 1);
    eq("没有再次判错", wrong, 1);
    eq("提交后退出 Fix", machine.isFixMode(), false);
    eq("整句内容保持完整", machine.userInputWords.map((w) => w.userInput), ["わたし", "は", "いぬ", "が", "すき"]);
  }

  console.log("\n[10] 回归·问题2：多个错词时，空格先跳下一个错词，最后一个错词的空格才提交");
  {
    const { machine } = makeInput(TOKENS5);
    machine.initialize();
    let correct = 0;
    let wrong = 0;
    const submit = () => machine.submitAnswer(() => correct++, () => wrong++);
    typeWords(machine, ["わたし", "は", "ねこ", "が", "ねこ"]); // 词 2、4 错
    pressSpace(machine, submit); // 判错
    eq("判错", wrong, 1);

    pressSpace(machine, submit); // Fix → 清空词 2（不能顺带跳走/提交）
    eq("只进入第一个错词", machine.getActiveIndex(), 2);
    eq("另一个错词尚未被清空", machine.userInputWords[4].userInput, "ねこ");
    eq("还没重新提交", [correct, wrong], [0, 1]);

    machine.applyTypedInput("いぬ");
    pressSpace(machine, submit); // Fix_Input → 跳到下一个错词 4
    eq("跳到下一个错词", machine.getActiveIndex(), 4);
    eq("下一个错词被清空", machine.userInputWords[4].userInput, "");
    eq("中间正确词未受影响", machine.userInputWords[3].userInput, "が");
    eq("跳转不触发提交", [correct, wrong], [0, 1]);

    machine.applyTypedInput("すき");
    pressSpace(machine, submit); // 最后一个错词 → 提交
    eq("最后一个错词修正后按空格提交成功", correct, 1);
    eq("整句内容完整", machine.userInputWords.map((w) => w.userInput), ["わたし", "は", "いぬ", "が", "すき"]);
  }

  console.log("\n[11] 答错后必须先按空格才进入修复；退格/字母不自动跳转");
  {
    const { machine } = makeInput(TOKENS5);
    machine.initialize();
    let correct = 0;
    let wrong = 0;
    const submit = () => machine.submitAnswer(() => correct++, () => wrong++);
    typeWords(machine, ["わたし", "は", "ねこ", "が", "すき"]);
    pressSpace(machine, submit); // 判错，进入 Fix
    eq("判错", wrong, 1);
    eq(
      "提交错误后停在 Fix：无活动错词、原输入保留",
      [machine.isFixMode(), machine.isFixInputMode(), machine.getActiveIndex(), machine.userInputWords[2].userInput],
      [true, false, -1, "ねこ"],
    );

    const bs = {
      code: "Backspace",
      key: "Backspace",
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
    };
    machine.handleKeyboardInput(bs as unknown as KeyboardEvent, submit);
    eq("Fix 下退格不自动跳转", [machine.isFixInputMode(), machine.getActiveIndex(), machine.userInputWords[2].userInput], [false, -1, "ねこ"]);
    eq("Fix 下退格不被消费（空输入框默认退格无效果）", bs.prevented, false);

    const letter = {
      code: "KeyA",
      key: "a",
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
    };
    machine.handleKeyboardInput(letter as unknown as KeyboardEvent, submit);
    eq("Fix 下字母键不自动跳转、不写入", [machine.getActiveIndex(), machine.userInputWords[2].userInput], [-1, "ねこ"]);
    eq("Fix 下可打印字母不落字（preventDefault）", letter.prevented, true);

    pressSpace(machine, submit); // 现在用户主动按空格
    eq("按空格后才进入第一个错词并清空", [machine.isFixInputMode(), machine.getActiveIndex(), machine.userInputWords[2].userInput], [true, 2, ""]);
    machine.applyTypedInput("いぬ");
    pressSpace(machine, submit);
    eq("按空格进入修复后改对，再用空格提交成功", correct, 1);
    eq("没有再次判错", wrong, 1);
  }

  console.log("\n[12] 手机无 keydown：答错后直接敲字不自动跳转；按空格才进入第一个错词");
  {
    const { machine } = makeInput();
    machine.initialize();
    typeWords(machine, ["わたし", "は", "ねこ"]); // 词 2 错（应 いぬ）
    machine.submitAnswer(); // 判错，进入 Fix
    eq(
      "Fix 下 input 事件输入字母不跳转、不写入",
      [machine.applyTypedInput("い"), machine.isFixMode(), machine.isFixInputMode(), machine.getActiveIndex(), machine.userInputWords[2].userInput],
      [true, true, false, -1, "ねこ"],
    );
    eq("空 input 事件不触发跳转", machine.applyTypedInput(""), false);
    eq("仍停在 Fix 且没有活动词", [machine.isFixMode(), machine.getActiveIndex()], [true, -1]);
    // 手机按下空格（input 事件里带空格；空格前若有杂字也应丢弃，严格先空格）
    eq("含空格的 input 事件才进入修复", machine.applyTypedInput("い "), true);
    eq("进入 Fix_Input 并清空第一个错词（前面的杂字不带入）", [machine.isFixInputMode(), machine.getActiveIndex(), machine.userInputWords[2].userInput], [true, 2, ""]);
    machine.applyTypedInput("いぬ");
    eq("进入修复后正常写字", machine.userInputWords[2].userInput, "いぬ");
  }

  console.log("\n[13] Input 模式：空/未完成的意群可以按空格跳过，最后一个意群的空格才提交");
  {
    const { machine } = makeInput();
    machine.initialize();
    let submitCalls = 0;
    const submit = () => submitCalls++;
    eq("空词上按空格也能前进（空格被消费）", pressSpace(machine, submit), true);
    eq("前进到词 1，本轮未提交", [machine.getActiveIndex(), submitCalls], [1, 0]);
    pressSpace(machine, submit);
    eq("前进到词 2，本轮未提交", [machine.getActiveIndex(), submitCalls], [2, 0]);
    pressSpace(machine, submit);
    eq("最后一个意群的空格才触发提交", submitCalls, 1);
  }

  console.log("\n[14] 桌面 keydown 路径：空格同样按状态机前进 / 进入修复 / 提交");
  {
    const { machine } = makeInput(TOKENS5);
    machine.initialize();
    let correct = 0;
    let wrong = 0;
    const submit = () => machine.submitAnswer(() => correct++, () => wrong++);
    const key = (code: string) => {
      const e = {
        code,
        prevented: false,
        preventDefault() {
          this.prevented = true;
        },
      };
      return e as unknown as KeyboardEvent & { prevented: boolean };
    };

    typeWords(machine, ["わたし", "は", "ねこ", "が", "すき"]); // 词 2 错
    const enter = key("Enter");
    machine.handleKeyboardInput(enter, submit); // Enter 在 Input 模式不处理，走 app 的 submitAnswer
    eq("handleKeyboardInput 不消费 Enter（由页面 handleKeydown 提交）", enter.prevented, false);
    submit(); // 页面 Enter 分支调用 submitAnswer
    eq("判错", wrong, 1);

    const fixSpace = key("Space");
    machine.handleKeyboardInput(fixSpace, submit);
    eq("Fix 下空格被 preventDefault", fixSpace.prevented, true);
    eq("空格只进入修复并定位第一个错词", [machine.isFixInputMode(), machine.getActiveIndex()], [true, 2]);

    machine.applyTypedInput("いぬ");
    const submitSpace = key("Space");
    machine.handleKeyboardInput(submitSpace, submit);
    eq("Fix_Input 下空格被 preventDefault", submitSpace.prevented, true);
    eq("改对后空格提交成功", [correct, wrong], [1, 1]);
  }

  console.log("\n[15] 退格回删：正常 Input 当前空位按退格 → 回上一个有内容的词并删末字");
  {
    const { machine, getCursor } = makeInput(TOKENS5);
    machine.initialize();
    machine.setActiveWordInput("ねこ");
    pressSpace(machine); // 词 1（空）
    pressSpace(machine); // 词 2（空）
    eq("当前在第三个空位", machine.getActiveIndex(), 2);
    const e = pressBackspace(machine);
    eq("退格被状态机消费（preventDefault）", e.prevented, true);
    eq("回跳到最近一个非空词（词 0）", machine.getActiveIndex(), 0);
    eq("上一个词末字被删掉", machine.userInputWords[0].userInput, "ね");
    await new Promise((r) => setTimeout(r, 0));
    eq("光标恢复到回删后的词末尾", getCursor(), 1);
    eq("中间跳过的空词没有被写入", [machine.userInputWords[1].userInput, machine.userInputWords[2].userInput], ["", ""]);

    // 当前词还有内容时不能抢浏览器默认删除
    const current = makeInput(TOKENS5);
    current.machine.initialize();
    current.machine.setActiveWordInput("ねこ");
    const keep = pressBackspace(current.machine);
    eq("当前词有内容：不 preventDefault，交给浏览器正常删", keep.prevented, false);
    eq("状态机不直接改内容（等 input 事件同步）", current.machine.userInputWords[0].userInput, "ねこ");
  }

  console.log("\n[16] 退格回删：Fix_Input 回到上一个错词并删其末字 + 高亮状态同步");
  {
    const { machine } = makeInput(TOKENS5);
    machine.initialize();
    let wrong = 0;
    const submit = () => machine.submitAnswer(() => {}, () => wrong++);
    typeWords(machine, ["わたし", "は", "ねこ", "が", "にわ"]); // 词 2、4 错
    pressSpace(machine, submit); // 判错
    eq("判错", wrong, 1);
    pressSpace(machine, submit); // Fix → 进入第一个错词（词 2）
    eq("当前修复中错词同时 incorrect 且 isActive（页面显示蓝色 editing 下划线）",
      [machine.userInputWords[2].incorrect, machine.userInputWords[2].isActive], [true, true]);
    machine.applyTypedInput("いぬ"); // 改对词 2
    pressSpace(machine, submit); // 跳到下一个错词（词 4）并清空
    eq("已跳到最后一个错词（词 4）", [machine.getActiveIndex(), machine.userInputWords[4].userInput], [4, ""]);
    const e = pressBackspace(machine);
    eq("空错词退格被消费", e.prevented, true);
    eq("退回上一个错词（词 2）", machine.getActiveIndex(), 2);
    eq("上一个错词末字被删（いぬ → い）", machine.userInputWords[2].userInput, "い");
    eq("错词标记保持到重新提交", machine.userInputWords[2].incorrect, true);
    eq("当前活动词确实是词 2", machine.userInputWords.filter((w) => w.isActive).map((w) => w.id), [2]);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项，失败 ${failed.length} 项`);
  if (failed.length) {
    for (const f of failed) console.log(`  - ${f.name}  ${f.detail ?? ""}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("测试自身异常：", err);
  process.exit(2);
});
