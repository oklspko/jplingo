// 校验已生成的变形课程 JSON（public/courses/jp-transform/*.json）：
//  1) 每课固定 30 题；2) 每条语句 kana/token 非空、同课无重复；
//  3) 每条语句的 japanese/kana 与引擎「实时重算」一致（防止生成脚本与引擎漂移）；
//  4) 谓语句课 8 种变形全覆盖；动词课覆盖 五段/一段/サ変/カ変 全部活用类别 + 全部必修动词（音便/例外）。
// 运行：node tools/jp-transform/verify-courses.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { conjugateVerbForm } from "./conjugate.mjs";
import { conjugateNoun, conjugateAdjI, conjugateAdjNa, PRED_FORMS } from "./predicate.mjs";
import { SEED_VERBS, SEED_NOUNS, SEED_A1, SEED_A2, MANDATORY_VERBS, VERB_COURSES } from "./seeds.mjs";
import { classify } from "./verb-class.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COURSES_DIR = path.resolve(__dirname, "..", "..", "public", "courses", "jp-transform");

const pack = JSON.parse(
  fs.readFileSync(path.join(COURSES_DIR, "course-pack.json"), "utf8"),
);

let pass = 0;
let fail = 0;
function chk(desc, cond) {
  if (cond) pass++;
  else {
    fail++;
    console.log(`  x ${desc}`);
  }
}

function verbClassOf(dict) {
  const v = SEED_VERBS.find((s) => s.dict === dict);
  return classify(dict, v.kana);
}

// ---- 谓语句课：8 种变形全覆盖 + 每条与引擎一致 ----
// withDict = true（形容词）：提示必须是「原型 → 释义（标签）」
function checkPredicateCourse(courseId, conjFn, words, withDict = false) {
  const course = JSON.parse(
    fs.readFileSync(path.join(COURSES_DIR, `${courseId}.json`), "utf8"),
  );
  const stmts = course.statements || [];

  chk(`${courseId} 题量=30`, stmts.length === 30);

  // 每条都有 kana 与 token
  const badKana = stmts.filter((s) => !s.kana || !s.tokens?.length || !s.tokens[0].kana);
  chk(`${courseId} 每条都有 kana/token`, badKana.length === 0);

  // 无重复
  const uniq = new Set(stmts.map((s) => s.japanese));
  chk(`${courseId} 无重复`, uniq.size === stmts.length);

  // 引擎重算对照 + 8 种变形覆盖
  const expected = new Map();
  for (const w of words) {
    for (const f of PRED_FORMS) {
      const r = conjFn(w.dict, w.kana, f.key);
      expected.set(r.form, r.kana);
    }
  }
  const labels = new Set();
  for (const s of stmts) {
    chk(`${courseId} 正确变形: ${s.japanese}`, expected.has(s.japanese));
    if (expected.has(s.japanese)) {
      chk(`${courseId} kana 一致: ${s.japanese}`, s.kana === expected.get(s.japanese));
    }
    const m = s.chinese.match(/（(.+?)）$/);
    if (m) labels.add(m[1]);
    // 提示格式：形容词与动词一样带原型；名词保持「释义（标签）」
    if (withDict) {
      const pm = s.chinese.match(PROMPT_RE);
      chk(`${courseId} 提示为「原型 → 释义（标签）」: ${s.chinese}`, !!pm);
      if (pm) {
        const w = words.find((x) => x.dict === pm[1]);
        chk(`${courseId} 原型在词源表: ${pm[1]}`, !!w);
        if (w) chk(`${courseId} 释义一致: ${s.chinese}`, pm[2] === w.chinese);
        chk(`${courseId} 原型后带释义与标签: ${s.chinese}`, !!m && pm[3] === m[1]);
      }
    } else {
      chk(`${courseId} 提示为「释义（标签）」: ${s.chinese}`, /^.+（.+?）$/.test(s.chinese));
    }
  }
  for (const f of PRED_FORMS) {
    chk(`${courseId} 覆盖「${f.label}」`, labels.has(f.label));
  }
}

// ---- 动词课：30 题 + 全部活用类别 + 必修动词（音便/例外）+ 引擎一致 ----
// 2026-12-25：提示 = 「原型 → 释义（变形标签）」；一门课含 1~4 种变形（敬体 4 种、简体否定 2 种）
const PROMPT_RE = /^(.+?) → (.+)（(.+?)）$/;

function checkVerbCourse(courseId) {
  const course = JSON.parse(
    fs.readFileSync(path.join(COURSES_DIR, `${courseId}.json`), "utf8"),
  );
  const stmts = course.statements || [];
  const formKey = courseId.replace(/^jp-tr-verb-/, "");
  const def = VERB_COURSES.find((c) => c.key === formKey);
  chk(`${courseId} 有课程定义`, !!def);
  if (!def) return;

  chk(`${courseId} 题量=30`, stmts.length === 30);

  const badKana = stmts.filter((s) => !s.kana || !s.tokens?.length || !s.tokens[0].kana);
  chk(`${courseId} 每条都有 kana/token`, badKana.length === 0);

  const uniq = new Set(stmts.map((s) => s.japanese));
  chk(`${courseId} 无重复`, uniq.size === stmts.length);

  const engineByLabel = new Map(def.forms.map((f) => [f.label, f.engine]));
  const labels = new Set();
  const dicts = new Set();
  const classes = new Set();

  for (const s of stmts) {
    const m = (s.chinese || "").match(PROMPT_RE);
    chk(`${courseId} 提示为「原型 → 释义（标签）」: ${s.chinese}`, !!m);
    if (!m) continue;
    const [, dict, zh, label] = m;
    const v = SEED_VERBS.find((x) => x.dict === dict);
    chk(`${courseId} 原型在词源表: ${dict}`, !!v);
    if (!v) continue;
    chk(`${courseId} 释义一致: ${s.chinese}`, zh === v.chinese);
    chk(`${courseId} 标签属于本课: ${label}`, engineByLabel.has(label));
    if (!engineByLabel.has(label)) continue;

    const engine = engineByLabel.get(label);
    const r = conjugateVerbForm(v.dict, v.kana, engine);
    chk(`${courseId} 正确变形: ${s.japanese}`, expected_form_ok(r, s));
    labels.add(label);
    dicts.add(dict);
    classes.add(verbClassOf(dict));
  }

  // 本课定义的每种变形都要出现
  for (const f of def.forms) {
    chk(`${courseId} 覆盖「${f.label}」`, labels.has(f.label));
  }

  // 覆盖全部活用类别
  for (const c of ["godan", "ichidan", "suru", "kuru"]) {
    chk(`${courseId} 覆盖「${c}」`, classes.has(c));
  }

  // 必修动词全覆盖（音便 / 行く 例外 / る 结尾五段例外）—— 按原型判断（同课可能练不同变形）
  for (const mv of SEED_VERBS.filter((v) => MANDATORY_VERBS.has(v.dict))) {
    chk(`${courseId} 含必修「${mv.dict}」`, dicts.has(mv.dict));
  }
}

function expected_form_ok(r, s) {
  return s.japanese === r.japanese && s.kana === r.kana;
}

// ---- 执行 ----
console.log("== 谓语句课程 ==");
checkPredicateCourse("jp-tr-noun-01", conjugateNoun, SEED_NOUNS);
checkPredicateCourse("jp-tr-adj1-01", conjugateAdjI, SEED_A1, true);
checkPredicateCourse("jp-tr-adj2-01", conjugateAdjNa, SEED_A2, true);

console.log("== 动词课程 ==");
for (const id of pack.courses.filter((c) => c.startsWith("jp-tr-verb-"))) {
  checkVerbCourse(id);
}

console.log(`\n==== 课程校验结果: ${pass} 通过 / ${fail} 失败 ====`);
process.exit(fail === 0 ? 0 : 1);
