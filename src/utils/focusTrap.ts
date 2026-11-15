/**
 * 弹窗辅助（P2-7）：
 * - trapTabKey：Tab/Shift+Tab 焦点在容器（弹窗）内循环
 * - setBackgroundInert：弹窗打开时给 #app 加 inert，挡住背景的鼠标/键盘交互；
 *   计数式设计允许多层弹窗叠加（如存档菜单上的确认弹窗）
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function trapTabKey(e: KeyboardEvent, container: HTMLElement | null | undefined): void {
  if (e.key !== 'Tab' || !container) return
  const els = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((el) => !el.hasAttribute('disabled') && el.tabIndex >= 0)
  if (els.length === 0) return
  const first = els[0]
  const last = els[els.length - 1]
  const active = document.activeElement
  const contained = active instanceof Node && container.contains(active)
  if (e.shiftKey) {
    if (!contained || active === first) {
      e.preventDefault()
      last.focus()
    }
  } else if (!contained || active === last) {
    e.preventDefault()
    first.focus()
  }
}

let inertCount = 0

/** 弹窗打开时同步给"悬浮在 #app 之外"的浮层加/去 inert（终审 P3：Teleport 到 body 的菜单不在 #app inert 范围内） */
function syncFloatingLayers(): void {
  const inert = inertCount > 0
  for (const el of document.querySelectorAll<HTMLElement>('.guest__menu, .archive-menu')) {
    if (inert) el.setAttribute('inert', '')
    else el.removeAttribute('inert')
  }
}

export function setBackgroundInert(on: boolean): void {
  inertCount = Math.max(0, inertCount + (on ? 1 : -1))
  const app = document.getElementById('app')
  if (app) {
    if (inertCount > 0) app.setAttribute('inert', '')
    else app.removeAttribute('inert')
  }
  syncFloatingLayers()
}
