/**
 * dsh-scene-presets 的浏览器半边：场景预设面板。
 *
 * ── 结构 ────────────────────────────────────────────────────
 *
 * 输入框左边的按钮显示当前会话的场景名；点开是一个两层面板，贴在按钮正上方：
 *
 *   第一层  场景清单。点一行 = 直接应用到当前会话（没有单独的「应用」按钮）。
 *           行尾的箭头进入第二层。
 *           手势：从左往右划 = 删除（先弹二次确认）；从右往左划 = 重命名（直接弹）。
 *
 *   第二层  这个场景的 MCP 与技能勾选，带搜索框。返回箭头回到第一层。
 *
 * 当前场景只体现在那个按钮上，不再额外往输入框下面塞一行，composer 保持默认布局。
 *
 * ── 不硬编码 ────────────────────────────────────────────────
 *
 * 颜色、圆角、字号全部来自宿主主题 token（`--dsw-alias-*` / `--dsw-radius-*` /
 * `--dsw-focus-ring-*`），所以浅色/深色、换主题都跟着走，这里不写任何字面颜色。
 *
 * ── 不重复既有实现 ──────────────────────────────────────────
 *
 * 宿主已有的东西一律直接复用：
 *  - `Switch`、箭头图标来自 `@deepseek-ai/dsh-client-ui-primitives`（在
 *    package.json 的 `dsh.client.external` 里声明），开关和箭头因此和 DSH
 *    插件页、权限选择器长得一模一样；
 *  - `MenuSurface` 提供菜单材质与 macOS 背衬，这里不再自己画一层半透明底；
 *  - 浮层位置用 CSS 锚点定位（`anchor-name` / `position-anchor`），和 DSH 自己
 *    的下拉菜单同一套机制，不靠 JS 量坐标；
 *  - `useDocumentPortal` 渲染浮层、`ctx.remote.commands.execute` 走 `/scene`
 *    命令切场景、`/api/scene-presets` 读写清单。
 */

window.__ModuleLoader__.load({
  id: 'dsh-scene-presets',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useMemo, useRef, useState } = React

    /**
     * 宿主共享的 UI 原子：开关、图标、菜单材质。
     *
     * 通过 `dsh.client.external` 声明依赖，模块系统保证它先于本插件注册完毕，
     * 所以这里可以直接同步 require。
     */
    const {
      IconDownloadOutlineRegular,
      IconChevronDownOutlineRegular,
      IconChevronLeftOutlineRegular,
      IconChevronRightOutlineRegular,
      IconPlusOutlineRegular,
      MenuSurface,
      Switch,
      useDismissOnOutsidePointer,
    } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** Host 的接口前缀，与 index.js 的 ROUTE 一致。 */
    const ROUTE = '/api/scene-presets'

    /**
     * DSH 的 composer 阻塞登记（在 `conversation` 服务上）。
     *
     * 组件在 Portal 里、又不在会话 scope 上，拿不到那个 ctx，所以由 `apply`
     * 把服务实例接出来存着。**不能一次性 `get`**：服务注册顺序不保证，本插件
     * 先于 `conversation` 就绪时 `get` 返回 undefined，闸门就永久失效（用户报的
     * 「新建对话不拦截」正是这个）。改用 `ctx.inject(['conversation'], …)` 等它
     * 就绪，并在就绪时通知已经挂载的组件重算。
     */
    let composerBlocks
    /** 服务迟到时，靠这个集合把已挂载的按钮叫醒重算。 */
    const composerBlocksListeners = new Set()
    const setComposerBlocks = blocks => {
      composerBlocks = blocks
      for (const listener of composerBlocksListeners) listener()
    }

    /** 读当前阻塞登记表，并在它迟到时自动重渲染。 */
    function useComposerBlocks() {
      const [, bump] = useState(0)
      useEffect(() => {
        const update = () => bump(value => value + 1)
        composerBlocksListeners.add(update)
        update()
        return () => composerBlocksListeners.delete(update)
      }, [])
      return composerBlocks
    }

    /** 列表先显示多少条，其余折叠在「展开」后面。 */
    const LIST_PREVIEW_COUNT = 10

    /** 划动多远算一次手势。 */
    const SWIPE_TRIGGER_PX = 64
    /** 划动方向判定的最小横向位移，避免把竖滑误判成横划。 */
    const SWIPE_MIN_PX = 12

    /**
     * 技能白名单里的「排除」前缀：`"!pinnote-prototype"` = 命中别的模式，但排除它。
     *
     * 允许式白名单能一次开一片（`pinnote-*`），却没法把其中某一个关掉 ——
     * 于是面板上那个开关点不动。用同一个列表里的 `!` 前缀表达排除，格式不变。
     * 通配只由 Host 的 `makeSkillMatcher` 解释，这里只负责增删条目。
     */
    const SKILL_NEGATION = '!'

    /** 关掉一个技能：无论它原来是精确列出的还是被模式命中的，都落一条排除项。 */
    const withoutSkill = (list, name) => {
      const negation = `${SKILL_NEGATION}${name}`
      // 未设置 = 全部。要关掉一个，就得先把「全部」写成「全部减它」。
      if (!Array.isArray(list)) return [negation]
      return [...list.filter(entry => entry !== name && entry !== negation), negation]
    }

    /** 打开一个技能：先撤掉排除项；原本就没被任何模式命中的再补上精确名。 */
    const withSkill = (list, name) => {
      if (!Array.isArray(list)) return undefined
      if (list.includes(name)) return list
      const negation = `${SKILL_NEGATION}${name}`
      if (list.includes(negation)) {
        const next = list.filter(entry => entry !== negation)
        // 排除项撤完就空了 = 回到「全部」（空数组另有含义，是「一个都不要」）。
        return next.length === 0 ? undefined : next
      }
      return [...list, name]
    }

    /** 调一次 Host 接口；`query` 里的字段会拼到 URL 上。 */
    async function callHost(action, body, query) {
      const base = action === '' ? ROUTE : `${ROUTE}/${action}`
      const search = query === undefined
        ? ''
        : `?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined)).toString()}`
      const response = await fetch(`${base}${search}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        ...body === undefined ? {} : { body: JSON.stringify(body) },
      })
      const data = await response.json().catch(() => ({ error: `HTTP ${response.status}` }))
      if (!response.ok || data.error !== undefined) throw new Error(data.error ?? `HTTP ${response.status}`)
      return data
    }

    /**
     * 取一段**纯文本**响应（导出用）。
     *
     * 不走 `callHost`：那条路按 JSON 解析，而导出回的是一份 YAML 原文。
     * 失败时后端仍然回 JSON `{error}`，所以这里按 content-type 分岔。
     */
    async function callHostText(action, body) {
      const response = await fetch(`${ROUTE}/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const type = response.headers.get('content-type') ?? ''
      if (!response.ok || type.includes('application/json')) {
        const data = await response.json().catch(() => ({ error: `HTTP ${response.status}` }))
        throw new Error(data.error ?? `HTTP ${response.status}`)
      }
      return response.text()
    }

    /** 把一段文本存成文件：建 Blob、点一次隐形链接，随后立刻回收。 */
    function downloadText(filename, text) {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/yaml;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      // 立即 revoke 会让部分浏览器的下载拿不到数据，交给下一轮事件循环。
      setTimeout(() => URL.revokeObjectURL(url), 0)
    }

    // ── 样式 ────────────────────────────────────────────────
    // 只引用主题 token，不写字面颜色。类名带 sp- 前缀。
    const css = `
.sp-root { position: relative; display: inline-flex; }

/* 触发按钮：和 DSH 模型选择器的 trigger 完全同规格（13/20 secondary，
   28px 高、4px 间距、12px 说明色箭头），所以并排放在工具行里是一条线。 */
.sp-trigger {
  display: inline-flex; align-items: center; gap: 4px;
  height: 28px; padding: 0 4px 0 8px; box-sizing: border-box;
  border: none; border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 13px; line-height: 20px; font-weight: 400;
  cursor: pointer; max-width: 240px; outline: none;
  /* 面板靠这个名字找锚点；名字由组件按实例生成，见 ScenePresetButton。 */
  anchor-name: var(--sp-anchor);
}
@media (hover: hover) {
  .sp-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.sp-trigger:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}
.sp-trigger-label {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sp-trigger-chevron {
  display: inline-flex; flex: 0 0 auto;
  color: var(--dsw-alias-label-caption);
  transition: transform 120ms ease;
}
.sp-trigger-chevron[data-open="true"] {
  transform: rotate(180deg);
}

/* 面板：贴在触发按钮正上方展开。

   位置全部交给 CSS 锚点定位（按钮上写 anchor-name，这里写 position-anchor），
   和 DSH 模型 / 权限选择器的下拉同一套机制，不写任何坐标字面量：

   - 纵向：只给 bottom（按钮顶边 + 间隙），top 保持 auto，高度由内容决定，
     于是面板从按钮顶边往上长 —— 这就是「正上方展开」；
   - 纵向上限用 anchor() 算出「按钮顶到视口上沿还剩多少」，所以永远不越界；
   - 横向：左边对齐按钮左边，右边留视口边距（right 在宽度确定后被忽略，
     所以左对齐生效，和 DSH 菜单卡一致）；
   - 上方真的塞不下时，--sp-panel-below 兜底翻到按钮下方。

   材质由 ui-primitives 的 MenuSurface 提供，这里只负责落位与尺寸。 */
.sp-panel {
  box-sizing: border-box;
  position: fixed;
  position-anchor: var(--sp-anchor);
  /* 面板高度上限：一个「矮卡片」的量级，列表再长也不会把面板撑满屏幕。
     上限只在这里定一次，向上翻、向下翻两条定位分支共用。 */
  --sp-panel-max-height: 260px;
  top: auto;
  bottom: calc(anchor(top) + 8px);
  left: max(12px, anchor(left));
  right: 12px;
  margin: 0;
  z-index: 1100;
  display: flex; flex-direction: column;
  width: max-content;
  height: fit-content;
  min-width: min(320px, calc(100vw - 24px));
  max-width: min(440px, calc(100vw - 24px));
  /* 视口再矮也留出上下边距，所以再和 dvh 取小。
     两条硬性约束：
     1) 不写 anchor() —— 锚点解不出来时整条声明在计算值阶段失效，
        max-height 退回 none，面板就被内容撑开（「完全展开」就是这么来的）；
     2) 用 max(120px, …) 兜底 —— min() 里只要有一项是负数，整个 max-height
        同样失效退回 none，翻到下方时 100dvh - 96px 就可能算出负数。 */
  max-height: min(var(--sp-panel-max-height), max(120px, 100dvh - 96px));
  overflow: hidden;
  padding: 4px;
  border-radius: var(--dsw-radius-lg);
  border: 0;
  position-try-fallbacks: --sp-panel-below;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
  font-size: 13px; line-height: 20px;
  /* 抬升面：滚动条缩略用 l2 令牌，和 DSH 每个菜单卡一致。 */
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}

/* 上方放不下面板时翻到按钮下方：改成只给 top，从按钮底边往下长。 */
@position-try --sp-panel-below {
  top: calc(anchor(bottom) + 8px);
  bottom: auto;
  max-height: min(var(--sp-panel-max-height), max(120px, 100dvh - 96px));
}

.sp-head {
  display: flex; align-items: center; gap: 8px;
  padding: 10px 8px 8px 12px; flex: none;
}
.sp-title {
  flex: 1; min-width: 0;
  font-size: 13px; line-height: 20px; font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 图标按钮：+ 与 ← 共用，尺寸与 MenuSurface 的关闭按钮一致。 */
.sp-icon {
  display: inline-flex; align-items: center; justify-content: center;
  flex: none; width: 28px; height: 28px; padding: 0; box-sizing: border-box;
  border: none; border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 16px; line-height: 1; cursor: pointer; outline: none;
}
/* 图标是 ui-primitives 的 svg，尺寸由这里统一，不依赖字形默认值。 */
.sp-icon svg, .sp-row-chevron svg, .sp-trigger-chevron svg {
  width: 16px; height: 16px;
}
@media (hover: hover) {
  .sp-icon:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
.sp-icon:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}

/* 列表区是唯一的滚动容器：面板高度封顶后，超出的内容在这里滚。
   flex:1 + min-height:0 让它能被父级高度夹住，否则内容会把面板顶出去。
   overscroll-behavior: contain 防止滚到底时把滚动传到对话区。 */
.sp-body {
  flex: 1 1 auto; min-height: 0;
  overflow-y: auto; overscroll-behavior: contain;
  padding: 2px 6px 8px;
}

/* 场景行：照模型菜单的 .cell —— 标签 + 值 + 箭头。 */
.sp-row {
  position: relative; box-sizing: border-box;
  display: flex; align-items: center; gap: 6px;
  width: 100%; min-width: 100%; height: 34px; padding: 0 8px;
  border: none; border-radius: var(--dsw-radius-md);
  background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; line-height: 20px;
  cursor: pointer; text-align: left; outline: none;
}
@media (hover: hover) {
  .sp-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.sp-row:focus-visible { background: var(--dsw-alias-interactive-bg-hover); }
.sp-row[data-current="true"] .sp-row-label { color: var(--dsw-alias-brand-text); }

.sp-row-label {
  flex: 0 0 auto; white-space: nowrap; max-width: 55%;
  overflow: hidden; text-overflow: ellipsis;
}
.sp-row-value {
  flex: 1 1 auto; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  text-align: right; color: var(--dsw-alias-label-tertiary);
}
.sp-row-chevron {
  flex: 0 0 auto; width: 16px; height: 16px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--dsw-alias-label-tertiary);
  border-radius: var(--dsw-radius-xs); outline: none;
}
.sp-row-chevron:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}

/* 划动时露出的操作提示。 */
.sp-swipe-hint {
  position: absolute; inset-block: 0; right: 0;
  display: flex; align-items: center; padding: 0 10px;
  border-radius: var(--dsw-radius-md);
  font-size: 12px; line-height: 20px;
  pointer-events: none;
}
.sp-swipe-hint[data-kind="delete"] {
  color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-interactive-bg-hover-danger);
}
.sp-swipe-hint[data-kind="rename"] {
  color: var(--dsw-alias-brand-text);
  background: var(--dsw-alias-interactive-bg-hover-accent);
}

/* 勾选行。 */
.sp-opt {
  display: flex; align-items: center; gap: 8px;
  height: 32px; padding: 0 8px; box-sizing: border-box;
  border-radius: var(--dsw-radius-md);
}
@media (hover: hover) {
  .sp-opt:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.sp-opt-name {
  flex: 1; min-width: 0; font-size: 13px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sp-opt-note {
  flex: none; font-size: 11px; color: var(--dsw-alias-label-tertiary);
}

/* 搜索框。 */
.sp-search {
  display: flex; align-items: center; gap: 6px;
  flex: none;
  margin: 0 6px 6px; padding: 0 8px;
  height: 30px; box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
}
.sp-search input {
  flex: 1; min-width: 0; height: 100%;
  border: none; background: transparent; outline: none;
  color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px;
}
.sp-search input::placeholder { color: var(--dsw-alias-label-tertiary); }

/* 分组标题行：左边说明文字，右边「全选 / 取消全选」。
   标题本身吃掉剩余宽度，按钮永远贴右，长文案不会把按钮挤走。 */
.sp-group-title {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 8px 2px; font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
}
.sp-group-title > .sp-group-text {
  flex: 1; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 行内文字按钮：分组标题右侧的批量操作，材质跟列表里的「展开其余 N 项」一致。 */
.sp-link {
  flex: none;
  padding: 0 4px; border: 0; border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  font: inherit; font-size: 12px; line-height: 18px;
  cursor: pointer; outline: none;
}
.sp-link:hover { background: var(--dsw-alias-bg-layer-1); }
.sp-link:disabled { color: var(--dsw-alias-label-quaternary); cursor: default; background: transparent; }
.sp-link:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}

/* 「展开其余 N 项 / 收起」：整行可点，样式跟列表行同一套 token。 */
.sp-expand {
  display: block; width: 100%;
  padding: 6px 8px; margin-top: 2px;
  border: none; border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 18px;
  cursor: pointer; text-align: center; outline: none;
}
@media (hover: hover) {
  .sp-expand:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.sp-expand:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}
.sp-note {
  padding: 4px 8px 6px; font-size: 11px; line-height: 1.5;
  color: var(--dsw-alias-label-tertiary);
}
.sp-empty {
  padding: 18px 8px; text-align: center; font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
}
.sp-error {
  margin: 0 8px 6px; padding: 6px 8px;
  border-radius: var(--dsw-radius-md);
  font-size: 12px; line-height: 1.5;
  color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-interactive-bg-hover-danger);
}
.sp-foot {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; flex: none;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  font-size: 11px; color: var(--dsw-alias-label-tertiary);
}
/* 尾行的说明文字吃掉剩余宽度，右侧的「不设置预设」永远贴边。 */
.sp-foot > span:first-child { flex: 1; min-width: 0; }

/* ── 对话框：就长在面板里 ────────────────────────────────────
   对话框不再铺一层全屏遮罩，而是复用面板自己的 .sp-head / .sp-body：
   和列表页、勾选页同一个外壳，于是位置（按钮正上方）、宽度、高度上限、
   滚动行为全部天然一致 —— 不用再维护第二套定位与尺寸。 */
.sp-head-actions {
  display: flex; align-items: center; gap: 6px;
  flex: none; margin-left: auto;
}
.sp-dialog-text {
  padding: 0 2px;
  font-size: 13px; line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

/* 按钮：照插件管理页的 Button 变体 —— 次要动作用 outline（0.5px 内描边），
   主要动作用 primary（填充 + label-primary-foreground）。全部走 token。 */
.sp-btn {
  box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  height: 28px; padding: 0 10px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; line-height: 18px;
  cursor: pointer; outline: none;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
}
.sp-btn:disabled { cursor: not-allowed; opacity: 0.4; }
@media (hover: hover) {
  .sp-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.sp-btn:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.sp-btn:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}
/* primary：填充色配 label-primary-foreground —— 这才是 DSH 的对比色搭配，
   用 label-on-color 在深色下会看不见字。 */
.sp-btn[data-variant="primary"] {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  box-shadow: none;
}
@media (hover: hover) {
  .sp-btn[data-variant="primary"]:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
}
/* danger：红字红框，hover 走红洗 —— 和插件页的 .danger 一致。 */
.sp-btn[data-variant="danger"] {
  color: var(--dsw-alias-state-error-primary);
  --dsh-button-outline-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent);
  --dsw-alias-interactive-bg-hover: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
}

.sp-input {
  box-sizing: border-box;
  height: 32px; padding: 0 10px; width: 100%;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; outline: none;
}
.sp-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.sp-input:focus-visible {
  border-color: var(--dsw-alias-border-selected);
  box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}
.sp-field { display: flex; flex-direction: column; gap: 6px; }
/* 直接挂在面板里的字段块（新建场景的名称）：左右留出和搜索框一致的 6px，
   并且不参与压缩 —— 只有列表区会滚。 */
.sp-panel-field { flex: none; margin: 0 6px 6px; }
.sp-field-label {
  font-size: 12px; line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

`

    /** 主题样式只在挂载时插一次，卸载即移除。 */
    function StyleOnce() {
      return h('style', { 'data-scene-presets': '' }, css)
    }

    /**
     * 列表先显示前 LIST_PREVIEW_COUNT 条，其余折叠在「展开」后面。
     *
     * MCP 和技能动辄几十条，全铺开会把对话框撑爆；先给前 10 条，剩下的点
     * 「展开」再看。搜索时不再截断 —— 用户已经在缩小范围了。
     * 场景清单、新建对话框、勾选页都用这一个实现，展开逻辑处处一致。
     */
    function PreviewList({ items, renderItem, searching }) {
      const [expanded, setExpanded] = useState(false)
      // 换了搜索词就把折叠状态复位，免得「搜出来的第一屏」还是折叠的。
      useEffect(() => { setExpanded(false) }, [searching])
      const visible = expanded || searching ? items : items.slice(0, LIST_PREVIEW_COUNT)
      const hidden = items.length - visible.length
      return [
        ...visible.map(renderItem),
        hidden <= 0 ? null : h('button', {
          key: 'expand',
          type: 'button',
          className: 'sp-expand',
          onClick: () => setExpanded(true),
        }, `展开其余 ${hidden} 项`),
        expanded && items.length > LIST_PREVIEW_COUNT ? h('button', {
          key: 'collapse',
          type: 'button',
          className: 'sp-expand',
          onClick: () => setExpanded(false),
        }, '收起') : null,
      ]
    }

    /**
     * 分组标题行：左边说明，右边「全选 / 取消全选」。
     *
     * 批量按钮只作用于传进来的那一组（也就是当前可见、已被搜索筛过的那组）：
     * 搜索「hmos」后点全选，选中的是这十几个，而不是全部六十个。
     * 全选时按钮变成「取消全选」，所以一个按钮就能来回切。
     */
    function GroupTitle({ text, selected, total, onToggleAll }) {
      const allSelected = total > 0 && selected >= total
      return h('div', { className: 'sp-group-title' },
        h('span', { className: 'sp-group-text' }, text),
        onToggleAll === undefined ? null : h('button', {
          type: 'button',
          className: 'sp-link',
          disabled: total === 0,
          'aria-label': allSelected ? '取消全选' : '全选',
          onClick: () => onToggleAll(!allSelected),
        }, allSelected ? '取消全选' : '全选'),
      )
    }

    /**
     * 一行的滑动手势。
     *
     * 返回给行的 pointer 处理器和当前位移。判定规则：
     *  - 横向位移超过 SWIPE_MIN_PX 才认作横划（否则交给点击/竖滑）；
     *  - 位移超过 SWIPE_TRIGGER_PX 时松手才触发；
     *  - 触发后抑制随后的 click，避免顺带把场景应用了。
     */
    function useSwipeRow({ onSwipe, disabled = false }) {
      const [offset, setOffset] = useState(0)
      const start = useRef(undefined)
      // 松手要读「当前」位移，而 setState 是异步的，闭包里的 offset 会滞后一帧。
      const latest = useRef(0)
      const swiped = useRef(false)

      const reset = useCallback(() => {
        start.current = undefined
        latest.current = 0
        setOffset(0)
      }, [])

      const onPointerDown = useCallback(event => {
        if (disabled) return
        if (event.button !== 0) return
        start.current = { x: event.clientX, y: event.clientY, horizontal: undefined }
        latest.current = 0
        swiped.current = false
      }, [disabled])

      const onPointerMove = useCallback(event => {
        const from = start.current
        if (from === undefined) return
        const dx = event.clientX - from.x
        const dy = event.clientY - from.y
        if (from.horizontal === undefined) {
          if (Math.abs(dx) < SWIPE_MIN_PX && Math.abs(dy) < SWIPE_MIN_PX) return
          from.horizontal = Math.abs(dx) > Math.abs(dy)
        }
        if (!from.horizontal) return
        if (typeof event.preventDefault === 'function') event.preventDefault()
        latest.current = dx
        setOffset(dx)
      }, [])

      const onPointerUp = useCallback(() => {
        const from = start.current
        const dx = latest.current
        reset()
        if (from === undefined || from.horizontal !== true) return
        if (Math.abs(dx) < SWIPE_TRIGGER_PX) return
        swiped.current = true
        onSwipe(dx > 0 ? 'rename' : 'delete')
      }, [onSwipe, reset])

      const guardClick = useCallback(handler => event => {
        if (swiped.current) {
          swiped.current = false
          event.preventDefault()
          event.stopPropagation()
          return
        }
        handler(event)
      }, [])

      return { offset, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: reset, guardClick }
    }

    /** Escape 关闭：每个对话框都挂这一个钩子，不再各自抄一遍监听。 */
    function useEscapeKey(onDismiss) {
      useEffect(() => {
        const onKeyDown = event => {
          if (event.key === 'Escape') onDismiss()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [onDismiss])
    }

    /**
     * 对话框的标题行：复用列表页的 `.sp-head`，标题左、按钮右。
     *
     * 对话框不再是铺满视口的模态层，而是长在面板里 —— 它和列表页、勾选页
     * 是同一个外壳，所以位置（触发按钮正上方）、宽度、高度上限和滚动
     * 全部天然一致，不需要第二套定位与尺寸。
     */
    function DialogHead({ title, actions }) {
      return h('div', { className: 'sp-head' },
        h('span', { className: 'sp-title' }, title),
        actions === undefined ? null : h('div', { className: 'sp-head-actions' }, actions),
      )
    }

    /** 二次确认。 */
    function ConfirmDialog({ text, confirmLabel, onConfirm, onCancel }) {
      useEscapeKey(onCancel)
      return [
        h(DialogHead, {
          key: 'head', title: '请确认',
          actions: [
            h('button', { key: 'cancel', type: 'button', className: 'sp-btn', onClick: onCancel }, '取消'),
            h('button', {
              key: 'ok', type: 'button', className: 'sp-btn', 'data-variant': 'danger', onClick: onConfirm,
            }, confirmLabel),
          ],
        }),
        h('div', { key: 'body', className: 'sp-body', role: 'alertdialog', 'aria-label': text },
          h('div', { className: 'sp-dialog-text' }, text),
        ),
      ]
    }

    /** 重命名：不需要二次确认，直接给输入框。 */
    function RenameDialog({ initial, onSubmit, onCancel }) {
      const [value, setValue] = useState(initial)
      useEscapeKey(onCancel)
      const submit = () => {
        const text = value.trim()
        if (text === '') return
        onSubmit(text)
      }
      return [
        h(DialogHead, {
          key: 'head', title: '重命名场景',
          actions: [
            h('button', { key: 'cancel', type: 'button', className: 'sp-btn', onClick: onCancel }, '取消'),
            h('button', {
              key: 'ok', type: 'button', className: 'sp-btn', 'data-variant': 'primary',
              disabled: value.trim() === '', onClick: submit,
            }, '保存'),
          ],
        }),
        h('div', { key: 'body', className: 'sp-body' },
          h('div', { className: 'sp-field' },
            h('label', { className: 'sp-field-label' }, '场景名称'),
            h('input', {
              className: 'sp-input', value, autoFocus: true,
              onChange: event => setValue(event.target.value),
              onKeyDown: event => { if (event.key === 'Enter') submit() },
            }),
          ),
        ),
      ]
    }

    /**
     * 新建：一步到位。
     *
     * 只问「叫什么」，下面直接就是这个场景的 MCP 与技能勾选，建完即用，
     * 不用先建空场景再进去补勾选。
     */
    function CreateDialog({ data, onCreate, onCancel }) {
      const [name, setName] = useState('')
      const [mcp, setMcp] = useState(() => new Set())
      const [skills, setSkills] = useState(() => new Set())
      const [query, setQuery] = useState('')
      const [failure, setFailure] = useState(undefined)
      const [busy, setBusy] = useState(false)

      const trimmed = name.trim()
      // id 由名字派生：小写、非字母数字转连字符。名字是中文时 id 会是空，
      // 那就退化成时间戳，保证合法。
      const derivedId = useMemo(() => {
        const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '')
        return slug !== '' ? slug : `scene-${Date.now().toString(36)}`
      }, [trimmed])

      const needle = query.trim().toLowerCase()
      const match = entry => needle === '' || entry.toLowerCase().includes(needle)
      const servers = (data?.servers ?? []).filter(server => match(server.name))
      const skillNames = (data?.skills ?? []).filter(entry => match(entry))

      const toggle = (setter, set, name_) => {
        const next = new Set(set)
        if (next.has(name_)) next.delete(name_)
        else next.add(name_)
        setter(next)
      }

      // 批量开 / 关：只动传进来的那一组，其余保持原样。
      const setAll = (setter, set, names, on) => {
        const next = new Set(set)
        for (const entry of names) {
          if (on) next.add(entry)
          else next.delete(entry)
        }
        setter(next)
      }

      useEscapeKey(onCancel)

      const submit = async () => {
        if (trimmed === '') return
        setBusy(true)
        setFailure(undefined)
        try {
          await onCreate({ id: derivedId, name: trimmed, mcp: [...mcp], skills: [...skills] })
        } catch (error) {
          setFailure(error.message)
        } finally {
          setBusy(false)
        }
      }

      const mcpNames = servers.map(server => server.name)
      const mcpPicked = mcpNames.filter(entry => mcp.has(entry)).length
      const skillPicked = skillNames.filter(entry => skills.has(entry)).length

      // 头部固定、名称与搜索固定、只有两个列表滚动 —— 和勾选页同一套结构。
      return [
        h(DialogHead, {
          key: 'head', title: '新建场景',
          // 取消 / 创建放在右上角，和插件页卡片头的按钮位置一致。
          actions: [
            h('button', { key: 'cancel', type: 'button', className: 'sp-btn', onClick: onCancel }, '取消'),
            h('button', {
              key: 'ok', type: 'button', className: 'sp-btn', 'data-variant': 'primary',
              disabled: trimmed === '' || busy, onClick: () => void submit(),
            }, busy ? '创建中…' : '创建'),
          ],
        }),
        h('div', { key: 'name', className: 'sp-field sp-panel-field' },
          h('label', { className: 'sp-field-label' }, '场景名称'),
          h('input', {
            className: 'sp-input', value: name, autoFocus: true,
            placeholder: '比如：鸿蒙开发',
            onChange: event => setName(event.target.value),
            onKeyDown: event => { if (event.key === 'Enter') void submit() },
          }),
        ),
        failure === undefined ? null : h('div', { key: 'failure', className: 'sp-error' }, failure),
        h('div', { key: 'search', className: 'sp-search' },
          h('input', {
            type: 'search', value: query, placeholder: '搜索 MCP 或技能',
            'aria-label': '搜索 MCP 或技能',
            onChange: event => setQuery(event.target.value),
          }),
        ),
        h('div', { key: 'body', className: 'sp-body' },
          h(GroupTitle, {
            text: `MCP 服务器（已选 ${mcpPicked} / 共 ${servers.length}）`,
            selected: mcpPicked, total: servers.length,
            onToggleAll: on => setAll(setMcp, mcp, mcpNames, on),
          }),
          servers.length === 0
            ? h('div', { className: 'sp-empty' }, '没有匹配的 MCP 服务器。')
            : h(PreviewList, {
                items: servers,
                searching: needle !== '',
                renderItem: server => h('div', { key: `mcp-${server.name}`, className: 'sp-opt' },
                  h('span', { className: 'sp-opt-name' }, server.name),
                  h(Switch, {
                    checked: mcp.has(server.name),
                    label: `${server.name} 的 MCP 开关`,
                    onChange: () => toggle(setMcp, mcp, server.name),
                  }),
                ),
              }),
          h(GroupTitle, {
            text: `技能（已选 ${skillPicked} / 共 ${skillNames.length}）`,
            selected: skillPicked, total: skillNames.length,
            onToggleAll: on => setAll(setSkills, skills, skillNames, on),
          }),
          skillNames.length === 0
            ? h('div', { className: 'sp-empty' }, '没有匹配的技能。')
            : h(PreviewList, {
                items: skillNames,
                searching: needle !== '',
                renderItem: entry => h('div', { key: `skill-${entry}`, className: 'sp-opt' },
                  h('span', { className: 'sp-opt-name' }, entry),
                  h(Switch, {
                    checked: skills.has(entry),
                    label: `${entry} 的技能开关`,
                    onChange: () => toggle(setSkills, skills, entry),
                  }),
                ),
              }),
        ),
      ]
    }

    /**
     * 第二层：一个场景的 MCP 与技能。
     *
     * 勾选即存盘。搜索框同时过滤两组。
     */
    function SceneOptions({
      scene, data, busy, onBack, onToggleMcp, onToggleSkill, onSetAllMcp, onSetAllSkill,
    }) {
      const [query, setQuery] = useState('')
      const needle = query.trim().toLowerCase()
      const match = entry => needle === '' || entry.toLowerCase().includes(needle)

      const mcpSet = scene.mcp === undefined || scene.mcp === null ? undefined : new Set(scene.mcp)
      const skillSet = scene.skills === undefined || scene.skills === null ? undefined : new Set(scene.skills)

      // 「未设置」在语义上等于全开。
      //
      // 已设置时以 Host 算好的交集（linkedServers）为准，不用白名单原文：
      // 原文里可能残留 profile 已经删掉的服务器名，那些名字根本没有开关可点，
      // 拿原文判定会让「已选 N」比真的亮着的开关多。与技能侧用 linkedSkills 对称。
      const linkedServers = scene.linkedServers ?? undefined
      const mcpOn = name => {
        if (mcpSet === undefined) return true
        return linkedServers === undefined ? mcpSet.has(name) : linkedServers.includes(name)
      }
      // 技能不能用 `skillSet.has(name)`：白名单里可能是一条 `pinnote-*` 这样的
      // **模式**，精确匹配会把命中的技能全判成「关」（实际是生效的）。
      // Host 的 materializeSkills 已经按模式解析出真实命中的名字（linkedSkills），
      // 直接用那个结果 —— 客户端不再重实现一遍通配符，两边的匹配规则就不可能分叉。
      const linkedSkills = scene.linkedSkills ?? undefined
      const skillOn = name => {
        if (skillSet === undefined) return true
        return linkedSkills === undefined ? skillSet.has(name) : linkedSkills.includes(name)
      }

      // 已生效的排到前面：MCP 与技能都可能几十上百个，列表折叠到首屏时如果
      // 已选项散在字母序后面，用户看不到自己选了什么 —— 行尾写着 8 个技能，
      // 首屏一个都看不到。只调顺序，不动折叠与搜索。
      const selectedFirst = (entries, isOn) => [
        ...entries.filter(entry => isOn(entry)),
        ...entries.filter(entry => !isOn(entry)),
      ]

      const servers = selectedFirst(
        (data?.servers ?? []).filter(server => match(server.name)),
        server => mcpOn(server.name),
      )
      const skills = selectedFirst(
        (data?.skills ?? []).filter(entry => match(entry)),
        entry => skillOn(entry),
      )
      const fixed = (data?.fixedSkills ?? []).filter(entry => match(entry))
      // 批量操作对内置场景没有意义（它没有文件可写），入口直接收起来。
      const bulk = scene.builtin === true ? undefined : true

      // 「已选几个」只算一次：分组标题的文字和「全选 / 取消全选」的判定
      // 读同一个数。分成两个表达式就是上一轮的缺陷 —— 标题说 9，开关只有 6。
      const mcpPicked = servers.filter(server => mcpOn(server.name)).length
      const skillPicked = skills.filter(entry => skillOn(entry)).length

      return [
        h('div', { key: 'head', className: 'sp-head' },
          h('button', {
            type: 'button', className: 'sp-icon', 'aria-label': '返回',
            onClick: onBack,
          }, h(IconChevronLeftOutlineRegular)),
          h('span', { className: 'sp-title' }, scene.name),
        ),
        h('div', { key: 'search', className: 'sp-search' },
          h('input', {
            type: 'search', value: query, placeholder: '搜索 MCP 或技能',
            'aria-label': '搜索 MCP 或技能',
            onChange: event => setQuery(event.target.value),
          }),
        ),
        h('div', { key: 'body', className: 'sp-body' },
          h(GroupTitle, {
            text: mcpSet === undefined
              ? `MCP 服务器（未设置 = 全部 ${data?.servers.length ?? 0} 个可见）`
              : `MCP 服务器（${mcpPicked} / ${servers.length}）`,
            selected: mcpPicked,
            total: servers.length,
            onToggleAll: bulk === undefined
              ? undefined
              : on => onSetAllMcp(scene, servers.map(server => server.name), on),
          }),
          servers.length === 0
            ? h('div', { className: 'sp-empty' }, needle === '' ? '仓库里还没有 MCP 服务器。' : '没有匹配的 MCP 服务器。')
            : h(PreviewList, {
                items: servers,
                searching: needle !== '',
                renderItem: server => {
                  return h('div', { key: server.name, className: 'sp-opt' },
                    h('span', { className: 'sp-opt-name' }, server.name),
                    server.state !== undefined && server.state !== 'connected'
                      ? h('span', { className: 'sp-opt-note' }, server.state)
                      : null,
                    h(Switch, {
                      checked: mcpOn(server.name),
                      label: `${server.name} 的 MCP 开关`,
                      onChange: () => onToggleMcp(scene, server.name),
                    }),
                  )
                },
              }),

          h(GroupTitle, {
            text: skillSet === undefined
              ? `技能（未设置 = 全部 ${data?.skills.length ?? 0} 个可见）`
              : `技能（${skillPicked} / ${skills.length}）`,
            selected: skillPicked,
            total: skills.length,
            onToggleAll: bulk === undefined
              ? undefined
              : on => onSetAllSkill(scene, skills, on),
          }),
          skills.length === 0
            ? h('div', { className: 'sp-empty' }, needle === '' ? '技能库里还没有技能。' : '没有匹配的技能。')
            : h(PreviewList, {
                items: skills,
                searching: needle !== '',
                renderItem: entry => {
                  return h('div', { key: entry, className: 'sp-opt' },
                    h('span', { className: 'sp-opt-name' }, entry),
                    h(Switch, {
                      checked: skillOn(entry),
                      label: `${entry} 的技能开关`,
                      onChange: () => onToggleSkill(scene, entry),
                    }),
                  )
                },
              }),

          fixed.length === 0 ? null : [
            h('div', { key: 'fixed-title', className: 'sp-group-title' },
              h('span', { className: 'sp-group-text' }, '由插件提供的技能')),
            h('div', { key: 'fixed-note', className: 'sp-note' },
              '这些技能来自已启用的插件，不受场景控制；要关掉请去插件页。'),
            ...fixed.map(entry => h('div', { key: `fixed-${entry}`, className: 'sp-opt' },
              h('span', { className: 'sp-opt-name' }, entry),
              h('span', { className: 'sp-opt-note' }, '始终可用'),
            )),
          ],
        ),
        h('div', { key: 'foot', className: 'sp-foot' },
          busy ? '保存中…' : '勾选即存盘，下一轮生效。',
        ),
      ]
    }

    /** 一行场景：主体点击应用，箭头进二级页，横划删除/重命名。 */
    function SceneListRow({ scene, isCurrent, busy, onApply, onOpenOptions, onRequestDelete, onRequestRename }) {
      // 内置场景没有文件，也就没有可改的勾选和可删的东西：手势与编辑入口都收起来。
      const editable = scene.builtin !== true
      const swipe = useSwipeRow({
        disabled: !editable,
        onSwipe: kind => {
          if (kind === 'delete') onRequestDelete(scene)
          else onRequestRename(scene)
        },
      })
      // MCP 数用**profile 里真的配了**的数量：白名单可能残留已经从 profile 删掉的
      // 名字，那些名字勾选页里没有开关可点，按白名单条数显示就是在撒谎。
      const mcpText = scene.mcp === undefined || scene.mcp === null
        ? '全部 MCP'
        : `${scene.linkedServers?.length ?? scene.mcp.length} 个 MCP`
      // 技能数用**实际链进来**的数量：白名单里可能只有 `hmos-*` 一条模式，
      // 命中的却是几十个技能，拿模式条数当技能数会差一个数量级。
      const skillText = scene.skills === undefined || scene.skills === null
        ? '全部技能'
        : `${scene.linkedSkills?.length ?? scene.skills.length} 个技能`
      const hint = swipe.offset === 0 ? undefined : swipe.offset > 0 ? '重命名' : '删除'
      const hintKind = swipe.offset > 0 ? 'rename' : 'delete'

      return h('div', {
        style: { position: 'relative' },
        onPointerDown: swipe.onPointerDown,
        onPointerMove: swipe.onPointerMove,
        onPointerUp: swipe.onPointerUp,
        onPointerCancel: swipe.onPointerCancel,
        onPointerLeave: swipe.onPointerCancel,
      },
        h('button', {
          type: 'button',
          className: 'sp-row',
          'data-current': isCurrent ? 'true' : 'false',
          'aria-current': isCurrent ? 'true' : 'false',
          disabled: busy,
          style: {
            transform: swipe.offset === 0 ? undefined : `translateX(${swipe.offset}px)`,
            transition: swipe.offset === 0 ? 'transform 120ms ease' : 'none',
          },
          onClick: swipe.guardClick(() => { if (!isCurrent) onApply(scene) }),
        },
          h('span', { className: 'sp-row-label' }, scene.name),
          h('span', { className: 'sp-row-value' }, `${mcpText} · ${skillText}`),
          editable
            ? h('span', {
                role: 'button',
                tabIndex: 0,
                className: 'sp-row-chevron',
                'aria-label': `编辑 ${scene.name} 的 MCP 与技能`,
                onClick: event => { event.stopPropagation(); onOpenOptions(scene) },
                onKeyDown: event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  event.stopPropagation()
                  onOpenOptions(scene)
                },
              }, h(IconChevronRightOutlineRegular))
            : null,
        ),
        hint === undefined ? null : h('span', {
          className: 'sp-swipe-hint', 'data-kind': hintKind,
        }, hint),
      )
    }

    /** 第一层：场景清单。 */
    function SceneList({ data, currentId, busy, onApply, onOpenOptions, onRequestDelete, onRequestRename }) {
      if (data === undefined) return h('div', { className: 'sp-empty' }, '读取中…')
      if (data.scenes.length === 0) {
        return h('div', { className: 'sp-empty' }, '还没有场景。点右上角的 + 建一个。')
      }
      // 场景清单也走同一套展开逻辑：超过 LIST_PREVIEW_COUNT 条就先折叠。
      return h('div', { className: 'sp-body' },
        h(PreviewList, {
          items: data.scenes,
          searching: false,
          renderItem: scene => h(SceneListRow, {
            key: scene.id,
            scene,
            isCurrent: scene.id === currentId,
            busy,
            onApply,
            onOpenOptions,
            onRequestDelete,
            onRequestRename,
          }),
        }),
      )
    }

    /** 面板主体：管数据、两层切换、三个对话框。 */
    /**
     * 会话的场景清单与写入通道。
     *
     * 触发按钮要用它把「当前场景 id」翻成中文名，面板要用整份数据，所以抽成
     * 一个 hook 由两者共用：一次会话只拉一份清单，改完也只更新这一份。
     */
    function useInventory(sessionId) {
      const [data, setData] = useState(undefined)
      const [error, setError] = useState(undefined)
      const [busy, setBusy] = useState(false)

      const refresh = useCallback(async () => {
        try {
          setData(await callHost('', undefined, { sessionId }))
          setError(undefined)
        } catch (failure) {
          setError(failure.message)
        }
      }, [sessionId])

      useEffect(() => { void refresh() }, [refresh])

      const mutate = useCallback(async (action, body) => {
        setBusy(true)
        setError(undefined)
        try {
          setData(await callHost(action, { ...body, sessionId }))
          return true
        } catch (failure) {
          setError(failure.message)
          return false
        } finally {
          setBusy(false)
        }
      }, [sessionId])

      return { data, error, busy, mutate, refresh, setError }
    }

    function ScenePanel({ sessionId, store, currentId, noPresetId, onClose }) {
      const { data, error, busy, mutate, setError } = store
      const [optionsFor, setOptionsFor] = useState(undefined)
      const [pendingDelete, setPendingDelete] = useState(undefined)
      const [pendingRename, setPendingRename] = useState(undefined)
      const [pendingOptOut, setPendingOptOut] = useState(false)
      const [creating, setCreating] = useState(false)

      const apply = useCallback(async scene => {
        await mutate('switch', { sessionId, id: scene.id })
        // 选完就收起来：这一步的目的就是「让这个会话用这套场景」，
        // 面板再开着只会挡住对话，用户还得再点一次按钮才能关。
        onClose?.()
      }, [mutate, sessionId, onClose])

      // 导出全部场景：后端回一份多文档 YAML，这里直接存成文件。
      const exportAll = useCallback(async () => {
        try {
          downloadText(`scene-presets-${new Date().toISOString().slice(0, 10)}.yaml`,
            await callHostText('export', {}))
        } catch (failure) {
          setError(failure.message)
        }
      }, [setError])

      const toggleMcp = useCallback(async (scene, name) => {
        // 基准取 Host 算好的交集（linkedServers），不取白名单原文。
        // 原文里可能残留 profile 已经删掉的服务器名 —— 它们没有开关可点，
        // 却会跟着每一次写回原样留在文件里，永远清不掉。以上游为准，
        // 第一次勾选就顺带把这类残留清干净。
        const base = scene.mcp === undefined || scene.mcp === null
          ? (data?.servers ?? []).map(server => server.name)
          : (scene.linkedServers ?? scene.mcp)
        const next = base.includes(name) ? base.filter(entry => entry !== name) : [...base, name]
        await mutate('update', { id: scene.id, mcp: next })
      }, [data, mutate])

      const toggleSkill = useCallback(async (scene, name) => {
        // 判定「现在是开还是关」看的是实际生效状态，不是「名字在不在数组里」：
        // `pinnote-*` 命中的技能根本不在数组里，按数组判断就永远只能追加、关不掉。
        const base = scene.skills === undefined || scene.skills === null ? undefined : scene.skills
        const on = (scene.linkedSkills ?? []).includes(name)
        const next = on ? withoutSkill(base, name) : withSkill(base, name)
        await mutate('update', { id: scene.id, skills: next })
      }, [mutate])

      // 批量开 / 关：和单个开关同一套语义（未设置 = 全开），只改传进来的那批名字，
      // 其余保持原样，最后合成一次 update 落盘 —— 不逐项发请求。
      const setAllMcp = useCallback(async (scene, names, on) => {
        const base = scene.mcp === undefined || scene.mcp === null
          ? (data?.servers ?? []).map(server => server.name)
          : (scene.linkedServers ?? scene.mcp)
        const next = new Set(base)
        for (const name of names) {
          if (on) next.add(name)
          else next.delete(name)
        }
        await mutate('update', { id: scene.id, mcp: [...next] })
      }, [data, mutate])

      const setAllSkill = useCallback(async (scene, names, on) => {
        let next = scene.skills === undefined || scene.skills === null ? undefined : [...scene.skills]
        for (const name of names) next = on ? withSkill(next, name) : withoutSkill(next, name)
        await mutate('update', { id: scene.id, skills: next })
      }, [mutate])

      const scene = optionsFor === undefined
        ? undefined
        : data?.scenes.find(entry => entry.id === optionsFor)

      // 同一时刻只渲染一个视图。
      //
      // 对话框现在是面板内联的一面，不是盖在上面的遮罩层；如果再和列表页并列
      // 渲染，两者会互相挤占同一块高度 —— 列表被压成一条缝，对话框也只能露出
      // 半个头。所以这里按「谁更具体谁优先」明确挑一个：删除确认 > 重命名 >
      // 新建 > 勾选页 > 列表页。
      const dialog = pendingDelete !== undefined
        ? h(ConfirmDialog, {
            key: 'confirm',
            text: `确定删除场景预设「${pendingDelete.name}」？这个操作不能撤销。`,
            confirmLabel: '删除',
            onConfirm: () => {
              const target = pendingDelete
              setPendingDelete(undefined)
              if (optionsFor === target.id) setOptionsFor(undefined)
              void mutate('delete', { id: target.id })
            },
            onCancel: () => setPendingDelete(undefined),
          })
        : pendingRename !== undefined
          ? h(RenameDialog, {
              key: 'rename',
              initial: pendingRename.name,
              onSubmit: name => {
                const target = pendingRename
                setPendingRename(undefined)
                void mutate('update', { id: target.id, name })
              },
              onCancel: () => setPendingRename(undefined),
            })
          : creating
            ? h(CreateDialog, {
                key: 'create',
                data,
                onCreate: async payload => {
                  if (await mutate('create', payload)) {
                    setCreating(false)
                    setOptionsFor(payload.id)
                  }
                },
                onCancel: () => setCreating(false),
              })
            : pendingOptOut
              ? h(ConfirmDialog, {
                  key: 'opt-out',
                  text: '不使用场景预设 = 切到内置的「无」：屏蔽不生效，所有 MCP 工具与全部技能都会开放，'
                    + '工具定义与上下文会明显变大，也更难让模型挑对工具。确认切到「无」？',
                  confirmLabel: '确认切到「无」',
                  onConfirm: () => {
                    setPendingOptOut(false)
                    // 放弃预设就是一次普通的场景选择：写同一条会话记录，
                    // 「记住选择」和「重启后仍然是它」因此天然成立。
                    void mutate('switch', { sessionId, id: noPresetId })
                    onClose?.()
                  },
                  onCancel: () => setPendingOptOut(false),
                })
              : undefined

      if (dialog !== undefined) return dialog

      if (scene !== undefined) {
        return h(SceneOptions, {
          scene, data, busy,
          onBack: () => setOptionsFor(undefined),
          onToggleMcp: (target, name) => void toggleMcp(target, name),
          onToggleSkill: (target, name) => void toggleSkill(target, name),
          onSetAllMcp: (target, names, on) => void setAllMcp(target, names, on),
          onSetAllSkill: (target, names, on) => void setAllSkill(target, names, on),
        })
      }

      return [
        h('div', { key: 'head', className: 'sp-head' },
          h('span', { className: 'sp-title' }, '场景预设'),
          h('button', {
            type: 'button', className: 'sp-icon', 'aria-label': '导出全部场景',
            title: '导出全部场景为 YAML，可分享给别人导入',
            disabled: busy || (data?.scenes.length ?? 0) === 0,
            onClick: () => void exportAll(),
          }, h(IconDownloadOutlineRegular)),
          h('button', {
            type: 'button', className: 'sp-icon', 'aria-label': '新建场景',
            disabled: busy, onClick: () => setCreating(true),
          }, h(IconPlusOutlineRegular)),
        ),
        error !== undefined ? h('div', { key: 'err', className: 'sp-error' }, error) : null,
        h(SceneList, {
          key: 'list',
          data, currentId: currentId ?? undefined, busy,
          onApply: sceneToApply => void apply(sceneToApply),
          onOpenOptions: sceneToOpen => setOptionsFor(sceneToOpen.id),
          onRequestDelete: setPendingDelete,
          onRequestRename: setPendingRename,
        }),
        h('div', { key: 'foot', className: 'sp-foot' },
          h('span', undefined, '点一行即应用 · 右划重命名 · 左划删除'),
          // 还没选时，允许直接跳到「无」，但必须先看清后果。
          currentId === null || currentId === undefined
            ? h('button', {
                type: 'button', className: 'sp-link', disabled: busy || noPresetId === undefined,
                onClick: () => setPendingOptOut(true),
              }, '不使用预设')
            : null,
        ),
      ]
    }

    /**
     * 输入框左边的入口：按钮显示当前场景的**名字**，点开面板。
     *
     * 面板贴在按钮正上方展开，用 CSS 锚点定位（`anchor-name` /
     * `position-anchor`），和 DSH 的模型、权限选择器同一套机制 ——
     * 不靠 JS 量坐标，滚动、缩放、换行都不会错位。
     */
    /**
     * 「这个会话现在是什么状态」—— 读 DSH 的会话投影，不读一次性快照。
     *
     * 场景选择存在会话日志里，DSH 恢复会话时会把日志重放进投影（`agentPreset`
     * 就是这么显示出来的）。用 HTTP 的 `currentScene` 回答这个问题会踩时机：
     * 页面刚打开时宿主侧可能还没有活 Agent，于是返回 null，按钮就一直显示
     * 「选择场景」—— 用户报的正是这个。
     */
    const createSceneStateSource = (sessions, sessionId) => {
      let cache
      const face = () => {
        try {
          return sessions.binding(sessionId)?.session.projections.faceOf('scenePreset')
        } catch {
          return undefined
        }
      }
      const read = () => {
        let value
        let known = false
        try {
          const surface = face()
          // DSH 0.3.0 的 `faceOf` 在绑定存在时总是返回一个面；投影还没 seed
          // 时 `getSnapshot()` 是 `undefined`。只有拿到真正的值（null 也算值：
          // 确认没选）才算「已知」；`undefined` 仍然是「还不知道」。
          if (surface !== undefined) {
            const snapshot = surface.getSnapshot()
            if (snapshot !== undefined) {
              value = snapshot
              known = true
            }
          }
        } catch {
          known = false
        }
        const sceneId = typeof value === 'string' ? value : null
        if (cache === undefined || cache.sceneId !== sceneId || cache.known !== known) {
          cache = { sceneId, known }
        }
        return cache
      }
      const subscribe = listener => {
        try {
          const dispose = face()?.subscribe?.(listener)
          return typeof dispose === 'function' ? dispose : () => {}
        } catch {
          // 投影面还没就绪：按钮退回 HTTP 里的 `currentScene`（见调用处）。
          return () => {}
        }
      }
      return { read, subscribe }
    }

    /** 拿不到会话投影时的空状态：`known: false` = 还不知道，不等于「没选」。 */
    const EMPTY_SCENE_STATE = Object.freeze({ sceneId: null, known: false })

    /** 读一次 + 跟着投影变。 */
    function useSceneState(source) {
      const [value, setValue] = useState(() => source?.read?.() ?? EMPTY_SCENE_STATE)
      useEffect(() => {
        if (source === undefined) return undefined
        const update = () => setValue(() => source.read())
        update()
        return source.subscribe(update)
      }, [source])
      return value
    }

    function ScenePresetButton({ sessionId, sceneState, sessionList, useDocumentPortal }) {
      const [open, setOpen] = useState(false)
      const rootRef = useRef(undefined)
      const menuRef = useRef(undefined)
      const Portal = useDocumentPortal()
      const store = useInventory(sessionId)
      const view = useSceneState(sceneState)
      const blocks = useComposerBlocks()

      // 会话清单变了 = 有会话被创建/恢复/移除。宿主的「知不知道这个会话的场景」
      // 会跟着变（没恢复时是 unknown，恢复后才知道）。清单是 DSH 自己的响应式
      // store，用它当信号重拉一次 —— 不是轮询。
      useEffect(() => {
        if (sessionList?.subscribe === undefined) return undefined
        return sessionList.subscribe(() => { void store.refresh() })
      }, [sessionList, store.refresh])

      // 面板每次打开都重新拉一次清单。
      //
      // 这份数据只在按钮挂载和写操作后拉取，而按钮是常驻的 —— 面板关着的
      // 那段时间里，profile 里的 MCP 服务器、插件提供的技能都可能被增删。
      // 不重拉就会把已经不存在的东西继续列出来（用户报的正是这个）。
      useEffect(() => {
        if (open) void store.refresh()
      }, [open, store.refresh])

      // 面板开着的时候切走再回来（改完插件页、动过 profile），也要重拉：
      // 页面不可见期间没有任何东西会通知这里上游变了。
      useEffect(() => {
        if (!open) return undefined
        const onVisible = () => {
          if (document.visibilityState === 'visible') void store.refresh()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
      }, [open, store.refresh])

      // 锚点名按实例唯一，避免同页两个按钮抢同一个锚点。
      const id = useId()
      const anchorStyle = { '--sp-anchor': `--sp-scene-${id.replace(/[^\w-]/g, '')}` }

      // 当前场景 = 会话投影（重启安全、随会话重放）优先，HTTP 的 `currentScene` 兜底。
      // 两个来源都要：投影面偶尔拿不到，只信投影会让「刚切完场景」仍然显示锁着。
      //
      // 但兜底只在**确实知道**的时候才算数：两个来源都说「不知道」时，
      // `currentId` 是 `undefined` 而不是 `null` —— 界面因此不会把这句
      // 「还不知道」误读成「你没选」，也就不会先提示再自己跳回上次的预设。
      const sceneKnown = view.known === true
      const httpKnown = store.data?.currentSceneKnown === true
      // 取值顺序不变（投影优先、HTTP 兜底、先到先得），只多一档「两个都不知道」。
      // 保留先到先得是必要的：刚切完场景那一瞬投影还是旧值（null），得让 HTTP 顶上，
      // 否则按钮会一直停在「选择场景」—— 07 的 `[G4c]` 盯的就是这个。
      const fromScene = sceneKnown ? view.sceneId : undefined
      const fromHttp = httpKnown ? (store.data?.currentScene ?? null) : undefined
      const picked = fromScene ?? fromHttp
      const currentId = picked !== undefined ? picked : (sceneKnown || httpKnown ? null : undefined)
      // 内置「无」的 id 由 Host 给（`builtin: true` 那一条），客户端不写死。
      const noPresetId = store.data?.scenes?.find(scene => scene.builtin === true)?.id

      // 没有场景就不让发消息。
      //
      // 走 DSH 自己的 composer 阻塞登记：InputBar 收到后会禁用主按钮、把编辑器
      // 变只读，并把 `reason` 直接当占位文字显示 —— 不自己画遮罩、不劫持键盘。
      useEffect(() => {
        if (blocks === undefined || sessionId === undefined) return
        // 清单还没拉回来时先别锁 —— 但只限「状态也还不知道」的情况。
        // 投影已经明确说「没选」时，锁是对的，不该被一次没返回的清单拖住
        // （用户报的「新建对话不拦截」有一半就出在这条早退上）。
        if (store.data === undefined && sceneKnown !== true) return
        const need = currentId === null
        // 只在状态真的变了才写：登记表按 `reason` 去重，解锁时若当前已是空，
        // 再写一次 `undefined` 会命中 `undefined === undefined` 早退。
        const current = (() => {
          try {
            return blocks.storeFor?.(sessionId)?.getSnapshot?.()
          } catch {
            return undefined
          }
        })()
        if (need) {
          const reason = '请先选择场景预设：这个会话用哪些 MCP 与技能，定下来再发消息'
          if (current?.reason !== reason) blocks.set(sessionId, { reason })
        } else if (current !== undefined) {
          blocks.set(sessionId, undefined)
        }
      }, [blocks, currentId, sessionId, store.data])
      // 显示名字而不是 id：id 是文件名（中文名派生不出 slug 时会退化成
      // scene-xxxx），拿它当按钮文字等于把内部标识暴露给用户。
      const currentName = currentId === undefined
        ? undefined
        : store.data?.scenes?.find(scene => scene.id === currentId)?.name ?? currentId
      // 还不知道的时候给个中性的占位，别冒充「选择场景」。
      const currentLabel = currentName ?? (currentId === undefined ? '…' : '选择场景')

      // 面板在 Portal 里，不在 root 的 DOM 子树内，所以要把它的 ref 一起传进去，
      // 否则点面板本身也会被当成「点了外面」。
      useDismissOnOutsidePointer(rootRef, open, setOpen, menuRef)

      return h('div', { className: 'sp-root', ref: rootRef },
        h(StyleOnce),
        h('button', {
          type: 'button',
          className: 'sp-trigger',
          style: anchorStyle,
          'aria-haspopup': 'dialog',
          'aria-expanded': open ? 'true' : 'false',
          title: '场景预设：这个会话带哪些 MCP 和技能',
          onClick: () => setOpen(value => !value),
        },
          h('span', { className: 'sp-trigger-label' }, currentLabel),
          h('span', {
            className: 'sp-trigger-chevron',
            'data-open': open ? 'true' : 'false',
            'aria-hidden': 'true',
          }, h(IconChevronDownOutlineRegular)),
        ),
        open
          ? h(Portal, undefined,
              h(MenuSurface, {
                ref: menuRef,
                className: 'sp-panel',
                style: anchorStyle,
                role: 'dialog',
                'aria-modal': 'false',
                'aria-label': '场景预设',
              },
                h(ScenePanel, {
                  sessionId, store, currentId, noPresetId,
                  onClose: () => setOpen(false),
                }),
              ),
            )
          : null,
      )
    }

    return {
      // `sessions` 是投影源与会话清单的依赖，必须由 Cordis 保证就绪后再 apply；
      // 一次性 `ctx.get('sessions')` 会受服务注册顺序影响（见 BOUNDARY B-18/B-19）。
      inject: ['slots', 'sessions'],
      apply(ctx) {
        const sessions = ctx.sessions

        // `conversation` 是别的插件提供的服务，注册顺序不保证。一次性 `get`
        // 拿到 undefined 就等于闸门永久失效（新建对话不拦、老会话不锁）。
        // 用 `ctx.inject` 等它就绪，走的是和 index.js 里等 `connection` 同一条路。
        ctx.inject(['conversation'], scope => {
          setComposerBlocks(scope.conversation?.blocks)
          return () => setComposerBlocks(undefined)
        })

        // 同一个会话只造一个投影源：每次渲染都新建的话，订阅会在 effect 里
        // 反复重挂，投影一变就抖动。
        const sources = new Map()
        // 只挂输入框左边这一个入口：按钮上已经写着当前场景名，输入框下面
        // 再常驻一行是重复信息，还会占掉 composer 的默认布局 —— 所以不挂
        // `conversation.composer.dock`。
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'scene-presets',
          order: -20,
          inject: sessionId => {
            let source = sources.get(sessionId)
            if (source === undefined) {
              source = createSceneStateSource(sessions, sessionId)
              sources.set(sessionId, source)
            }
            // DSH 0.3.0 槽位契约：`inject` 的返回值直接作为组件 props
            // （`hooks`/`keyedHooks` 之外不要再包一层 `props`）。
            return { sceneState: source, sessionList: sessions.list }
          },
        }, ScenePresetButton))
      },
    }
  },
})
