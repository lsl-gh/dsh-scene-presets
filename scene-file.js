/**
 * dsh-scene-presets 的场景文件读写。
 *
 * 界面和 AI 都通过这里改场景，所以「改一个场景」只有一份实现。
 *
 * ── 为什么不用 YAML 序列化整个文件 ─────────────────────────────
 *
 * 场景文件是用户手写的，里面常有注释、字段顺序、`!!js` 表达式。整份
 * `parse → stringify` 会把注释全部抹掉，用户下次打开就认不出自己的文件了。
 *
 * 所以这里只做**定点改写**：把文件按行切开，找到 `name:` / `mcp:` / `skills:`
 * 这几个顶层键，只替换那几行（或那一段列表），其余字节原样保留。
 * 新场景才用生成器整份写出。
 *
 * 支持的列表写法：
 *   mcp: [a, b]          单行流式
 *   mcp:\n  - a\n  - b   块式
 * 改写统一输出块式，好读也好 diff。
 */

import { readFileSync, writeFileSync } from 'node:fs'

/** 顶层标量键，改写时只动这一行。 */
const SCALAR_KEYS = new Set(['id', 'name', 'description', 'order', 'persona'])
/** 顶层列表键，改写时替换整段。 */
const LIST_KEYS = new Set(['mcp', 'tools', 'skills', 'skillRoots'])

/** 一行是否是顶层键（无缩进、`key:` 形式）。 */
function topLevelKey(line) {
  const match = /^([A-Za-z_][A-Za-z0-9_]*):(?:[ \t]|$)/u.exec(line)
  return match === null ? undefined : match[1]
}

/** 一行是否是缩进的列表项（`  - xxx`）。 */
function isListItem(line) {
  return /^[ \t]+-(?:[ \t]|$)/u.test(line)
}

/** 一行是否缩进（属于上一个键的值）。 */
function isIndented(line) {
  return /^[ \t]/u.test(line)
}

/** 一行是否空行或注释。 */
function isBlankOrComment(line) {
  const trimmed = line.trim()
  return trimmed === '' || trimmed.startsWith('#')
}

/**
 * 找一个顶层键在文件里的范围。
 * @param lines 文件行。
 * @param key 顶层键名。
 * @returns 起始行、结束行（不含）、以及该键是否用块式列表。
 */
function findKeyRange(lines, key) {
  for (let index = 0; index < lines.length; index++) {
    if (topLevelKey(lines[index]) !== key) continue
    const head = lines[index]
    // 单行流式或单行标量：范围只有这一行。
    const inline = /:[ \t]*\S/u.test(head)
    let end = index + 1
    // 往后吃掉缩进行和列表项，以及它们之间的空行（空行后若还有缩进行就继续）。
    while (end < lines.length) {
      const line = lines[end]
      if (isIndented(line) || isListItem(line)) {
        end++
        continue
      }
      if (isBlankOrComment(line)) {
        // 空行后面若跟着缩进内容，说明还属于这个键。
        let lookahead = end + 1
        while (lookahead < lines.length && isBlankOrComment(lines[lookahead])) lookahead++
        if (lookahead < lines.length && (isIndented(lines[lookahead]) || isListItem(lines[lookahead]))) {
          end = lookahead
          continue
        }
      }
      break
    }
    return { start: index, end, inline }
  }
  return undefined
}

/** 把值渲染成 YAML 标量（按需加引号）。 */
function scalar(value) {
  const text = String(value)
  // 空串、含特殊字符、看起来像别的东西，都要引起来。
  if (text === '') return "''"
  // 安全字符：字母数字、中文、空格、以及 . / _ - *（* 只在中间安全，
  // 开头会被 YAML 当成别名锚点，所以下面单独排除）。
  if (
    /^[\w\u4e00-\u9fff./ *-]+$/u.test(text)
    && !/^[-?:,[\]{}#&*!|>'"%@`]/u.test(text)
    && !/\s$/u.test(text)
    && !/^\s/u.test(text)
  ) {
    return text
  }
  return JSON.stringify(text)
}

/** 把列表渲染成块式行。 */
function blockList(key, values, indent) {
  const pad = ' '.repeat(indent)
  if (values.length === 0) return [`${pad}${key}: []`]
  return [`${pad}${key}:`, ...values.map(value => `${pad}  - ${scalar(value)}`)]
}

/**
 * 替换或插入一个顶层标量。
 * @param lines 文件行（会被复制）。
 * @param key 键名。
 * @param value 值；undefined 表示删掉这个键。
 * @returns 新行数组。
 */
function setScalar(lines, key, value) {
  const range = findKeyRange(lines, key)
  if (value === undefined) {
    if (range === undefined) return lines
    return [...lines.slice(0, range.start), ...lines.slice(range.end)]
  }
  const replacement = [`${key}: ${scalar(value)}`]
  if (range === undefined) return [...lines, ...replacement]
  return [...lines.slice(0, range.start), ...replacement, ...lines.slice(range.end)]
}

/**
 * 替换或插入一个顶层列表。
 * @param lines 文件行（会被复制）。
 * @param key 键名。
 * @param values 值数组；undefined 表示删掉这个键。
 * @returns 新行数组。
 */
function setList(lines, key, values) {
  const range = findKeyRange(lines, key)
  if (values === undefined) {
    if (range === undefined) return lines
    return [...lines.slice(0, range.start), ...lines.slice(range.end)]
  }
  const replacement = blockList(key, values, 0)
  if (range === undefined) {
    // 插在最后一个非空行之后，避免落在文件末尾注释后面。
    let at = lines.length
    while (at > 0 && lines[at - 1].trim() === '') at--
    return [...lines.slice(0, at), ...replacement, ...lines.slice(at)]
  }
  return [...lines.slice(0, range.start), ...replacement, ...lines.slice(range.end)]
}

/**
 * 定点改写一个场景文件的文本。
 *
 * 只动 `patch` 里给出的键，其余内容（注释、顺序、`plugins` 段）原样保留。
 * @param text 原文件文本。
 * @param patch 要改的字段；值为 undefined 表示删除该键。
 * @returns 新文本。
 */
export function patchSceneText(text, patch) {
  let lines = text.split('\n')
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      if (SCALAR_KEYS.has(key)) lines = setScalar(lines, key, undefined)
      else if (LIST_KEYS.has(key)) lines = setList(lines, key, undefined)
      continue
    }
    if (SCALAR_KEYS.has(key)) lines = setScalar(lines, key, value)
    else if (LIST_KEYS.has(key)) lines = setList(lines, key, value)
    // 其它键（plugins 等）不在界面里编辑，忽略。
  }
  return lines.join('\n')
}

/** 新场景文件的初始文本。 */
export function renderNewScene(scene) {
  const lines = [
    `# 场景：${scene.name}`,
    '#',
    '# 由「场景预设」界面创建。可以直接编辑这个文件，存盘即生效。',
    '',
    `id: ${scalar(scene.id)}`,
    `name: ${scalar(scene.name)}`,
  ]
  if (scene.description !== undefined) lines.push(`description: ${scalar(scene.description)}`)
  if (scene.order !== undefined) lines.push(`order: ${scene.order}`)
  lines.push('')
  lines.push(...blockList('mcp', scene.mcp ?? [], 0))
  lines.push('')
  lines.push(...blockList('skills', scene.skills ?? [], 0))
  lines.push('')
  return lines.join('\n')
}

/**
 * 把一个场景渲染成**可分享**的 YAML 文档。
 *
 * 和 `renderNewScene` 的唯一区别是保留「未设置」的语义：`mcp` / `skills`
 * 是 `undefined` 时**不写这两个键**（= 全部可见），而不是写成空列表
 * （= 一个都不要）。导出给别人用必须语义不变，所以不能复用
 * `renderNewScene` 的 `?? []`。
 *
 * @param scene 场景定义（来自 `scenes` Map，含 `mcp` / `skills` / `persona`）。
 * @returns 一段 YAML 文本，末尾带换行。
 */
export function renderSceneDocument(scene) {
  const lines = [
    `# 场景：${scene.name}`,
    '#',
    '# 复制到 <DSH_HOME>/scene-presets/<id>.yaml 即可使用，存盘即生效。',
    '# 不写 mcp / skills 就是「全部可见」；写成空列表 [] 才是「一个都不要」。',
    '',
    `id: ${scalar(scene.id)}`,
    `name: ${scalar(scene.name)}`,
  ]
  if (scene.description !== undefined) lines.push(`description: ${scalar(scene.description)}`)
  if (scene.order !== undefined) lines.push(`order: ${scene.order}`)
  if (scene.persona !== undefined) {
    const persona = String(scene.persona)
    if (persona.includes('\n')) {
      // 多行人设用**字面**块标量 `|-`：换行原样保留。
      // 不能用折叠标量 `>-` —— 它把换行折成空格，人设的分段结构会被改掉。
      lines.push('persona: |-')
      for (const line of persona.split('\n')) lines.push(`  ${line}`)
    } else {
      lines.push(`persona: ${scalar(persona)}`)
    }
  }
  for (const [key, value] of [['mcp', scene.mcp], ['tools', scene.tools], ['skills', scene.skills]]) {
    if (value === undefined) continue
    lines.push('')
    lines.push(...blockList(key, value, 0))
  }
  lines.push('')
  return lines.join('\n')
}

/** 读一个文件的文本。 */
export function readSceneText(file) {
  return readFileSync(file, 'utf8')
}

/** 写一个文件的文本。 */
export function writeSceneText(file, text) {
  writeFileSync(file, text, 'utf8')
}

export { LIST_KEYS, SCALAR_KEYS }
