import { reactive } from 'vue'
import type { Guest } from '../types'
import { seatingStore } from '../stores/seating'

/**
 * 自研指针拖拽（替代 vuedraggable.next，选型变更见项目书 §2）：
 * - 组件不直接改 DOM 列表，落点统一走 store.moveGuest，Vue 重渲染始终是唯一真源
 * - 鼠标：按下后移动超过阈值即启动；触屏：长按 250ms 后允许拖拽，提前移动视为滚动
 * - 指针捕获（setPointerCapture）：窗口外释放也能收到 pointerup；按 pointerId 隔离多指
 * - 落点用 elementFromPoint 命中检测；同桌悬在自己/空白处 = 保持原位（no-op）
 * - 容量不合法时实时标红并在松手时拒绝（shake）；Esc / 窗口失焦 / 页面隐藏均可取消
 * - 拖拽期间 rAF 循环边缘自动滚动（桌区可滚则滚桌区，否则滚页面）
 */

export type DropTarget =
  | { kind: 'table'; tableId: string; index?: number }
  | { kind: 'pool' }
  | null

interface DragState {
  active: boolean
  guest: Guest | null
  x: number
  y: number
  target: DropTarget
  /** 当前悬停桌是否非法（超员） */
  forbidden: boolean
  /** 需要播放"拒绝"抖动动画的桌 id */
  shakeTableId: string | null
}

export const drag = reactive<DragState>({
  active: false,
  guest: null,
  x: 0,
  y: 0,
  target: null,
  forbidden: false,
  shakeTableId: null,
})

const MOVE_THRESHOLD = 6
const TOUCH_SCROLL_CANCEL = 10
const TOUCH_ARM_DELAY = 250
const EDGE_SCROLL_MARGIN = 48
const EDGE_SCROLL_STEP = 10
const SHAKE_MS = 500
const SWALLOW_FALLBACK_MS = 500

interface Session {
  guest: Guest
  pointerId: number
  captureEl: Element | null
  startX: number
  startY: number
  pointerType: string
  armed: boolean
  armedTimer?: ReturnType<typeof setTimeout>
  lastX: number
  lastY: number
  swallow?: (ev: MouseEvent) => void
  onTouchMove?: (ev: TouchEvent) => void
  onLostCapture?: () => void
  onWinBlur?: () => void
  onVisChange?: () => void
}

let session: Session | null = null
let rafId = 0
let scrollRafId = 0
let shakeTimer: ReturnType<typeof setTimeout> | undefined

export function shakeTable(tableId: string): void {
  clearTimeout(shakeTimer)
  drag.shakeTableId = null
  // 先清空再下一帧赋值，保证同一桌连续被拒时动画能重新触发
  requestAnimationFrame(() => {
    drag.shakeTableId = tableId
    shakeTimer = setTimeout(() => (drag.shakeTableId = null), SHAKE_MS)
  })
}

/* ---- 启动激活 ---- */

function attachClickSwallow(s: Session): void {
  const swallow = (ev: MouseEvent): void => {
    ev.preventDefault()
    ev.stopPropagation()
  }
  s.swallow = swallow
  document.addEventListener('click', swallow, { capture: true, once: true })
  // once 在首次 click 后自移除；超时兜底防止残留吞掉后续点击
  window.setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), SWALLOW_FALLBACK_MS)
}

function activate(): void {
  if (!session) return
  drag.active = true
  drag.guest = session.guest
  drag.x = session.lastX
  drag.y = session.lastY
  document.body.classList.add('is-dragging')
  attachClickSwallow(session)
  if (!scrollRafId) scrollRafId = requestAnimationFrame(edgeScrollStep)
}

/**
 * 收尾。keepSwallow：落点后保留吞除监听到首次 click 或超时兜底（防拖后误点卡片）；
 * 取消路径（Esc/失焦/超员拒绝等）立即移除，避免吞掉用户下一次点击。
 */
function finish(keepSwallow = false): void {
  const s = session
  if (!s) return
  if (!keepSwallow && s.swallow) {
    document.removeEventListener('click', s.swallow, { capture: true })
    s.swallow = undefined
  }
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  window.removeEventListener('keydown', onKeydown, true)
  if (s.onTouchMove) document.removeEventListener('touchmove', s.onTouchMove)
  if (s.onWinBlur) window.removeEventListener('blur', s.onWinBlur)
  if (s.onVisChange) document.removeEventListener('visibilitychange', s.onVisChange)
  if (s.captureEl && s.onLostCapture) {
    s.captureEl.removeEventListener('lostpointercapture', s.onLostCapture)
  }
  if (s.captureEl?.hasPointerCapture?.(s.pointerId)) {
    try {
      s.captureEl.releasePointerCapture(s.pointerId)
    } catch {
      // pointerup 后捕获已被隐式释放
    }
  }
  clearTimeout(s.armedTimer)
  if (scrollRafId) {
    cancelAnimationFrame(scrollRafId)
    scrollRafId = 0
  }
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
  document.body.classList.remove('is-dragging')
  drag.active = false
  drag.guest = null
  drag.target = null
  drag.forbidden = false
  session = null
}

/** 取消拖拽：不落点 */
function cancel(): void {
  finish(false)
}

/* ---- 落点计算 ---- */

function computeTarget(): void {
  if (!drag.active || !drag.guest) return
  const el = document.elementFromPoint(drag.x, drag.y) as HTMLElement | null
  const tableEl = el?.closest<HTMLElement>('[data-table-id]') ?? null
  if (tableEl) {
    const tableId = tableEl.dataset.tableId ?? ''
    const guestEl = el?.closest<HTMLElement>('[data-guest-id]') ?? null
    drag.target = { kind: 'table', tableId, index: insertionIndex(tableId, guestEl) }
    drag.forbidden =
      tableId !== drag.guest.tableId && !seatingStore.canSeat(drag.guest.id, tableId)
    return
  }
  const poolEl = el?.closest<HTMLElement>('[data-drop="pool"]') ?? null
  if (poolEl) {
    drag.target = { kind: 'pool' }
    drag.forbidden = false
    return
  }
  drag.target = null
  drag.forbidden = false
}

/**
 * 计算拖入某桌时的插入位置（undefined = 桌尾）。
 * 同桌悬在自己卡片上或空白处时返回自己当前下标 → moveGuest 原位放回（no-op），
 * 避免桌内轻微拖动/落缝时误跳到桌尾。
 */
function insertionIndex(tableId: string, guestEl: HTMLElement | null): number | undefined {
  const guest = drag.guest
  if (!guest) return undefined

  const sameTableNoOp = (): number | undefined => {
    if (guest.tableId !== tableId) return undefined
    const seq = seatingStore.guestsOf(tableId)
    const idx = seq.findIndex((g) => g.id === guest.id)
    return idx === -1 ? undefined : idx
  }

  if (!guestEl || guestEl.dataset.guestId === guest.id) return sameTableNoOp()

  const hoveredId = guestEl.dataset.guestId
  if (!hoveredId) return sameTableNoOp()

  const seq = seatingStore.guestsOf(tableId).filter((g) => g.id !== guest.id)
  const idx = seq.findIndex((g) => g.id === hoveredId)
  if (idx === -1) return undefined
  const rect = guestEl.getBoundingClientRect()
  return drag.y < rect.top + rect.height / 2 ? idx : idx + 1
}

/* ---- 边缘自动滚动 ---- */

function getScrollContainer(): HTMLElement | null {
  const board = document.querySelector<HTMLElement>('[data-board]')
  if (board && board.scrollHeight > board.clientHeight + 1) return board
  // 窄屏堆叠布局下桌区不滚动，页面才是滚动容器
  return (document.scrollingElement as HTMLElement | null) ?? null
}

function scrollContainerBy(el: HTMLElement, dy: number): void {
  if (el === document.scrollingElement) window.scrollBy(0, dy)
  else el.scrollTop += dy
}

function edgeScrollStep(): void {
  if (!session || !drag.active) {
    scrollRafId = 0
    return
  }
  const container = getScrollContainer()
  if (container) {
    const rect =
      container === document.scrollingElement
        ? { top: 0, bottom: window.innerHeight }
        : container.getBoundingClientRect()
    if (drag.y < rect.top + EDGE_SCROLL_MARGIN) scrollContainerBy(container, -EDGE_SCROLL_STEP)
    else if (drag.y > rect.bottom - EDGE_SCROLL_MARGIN) {
      scrollContainerBy(container, EDGE_SCROLL_STEP)
    }
  }
  scrollRafId = requestAnimationFrame(edgeScrollStep)
}

/* ---- window 级事件 ---- */

function onMove(ev: PointerEvent): void {
  if (!session || ev.pointerId !== session.pointerId) return
  // 鼠标按键已释放却没收到 pointerup（如异常场景）→ 取消，防 session 泄漏
  if (ev.pointerType === 'mouse' && ev.buttons === 0) {
    cancel()
    return
  }
  session.lastX = ev.clientX
  session.lastY = ev.clientY
  if (!drag.active) {
    const dist = Math.hypot(ev.clientX - session.startX, ev.clientY - session.startY)
    if (session.pointerType === 'mouse') {
      if (dist > MOVE_THRESHOLD) activate()
    } else if (session.armed) {
      if (dist > 2) activate()
    } else if (dist > TOUCH_SCROLL_CANCEL) {
      // 触屏：尚未完成长按就开始移动 → 视为滚动，放弃拖拽
      cancel()
      return
    }
    if (!drag.active) return
  }
  ev.preventDefault()
  drag.x = ev.clientX
  drag.y = ev.clientY
  if (!rafId) {
    rafId = requestAnimationFrame(() => {
      rafId = 0
      computeTarget()
    })
  }
}

function onUp(ev: PointerEvent): void {
  if (!session || ev.pointerId !== session.pointerId) return
  if (drag.active && drag.guest) {
    drag.x = ev.clientX
    drag.y = ev.clientY
    computeTarget()
    const target = drag.target
    const guestId = drag.guest.id
    if (target?.kind === 'table') {
      if (!drag.forbidden) {
        const ok = seatingStore.moveGuest(guestId, target.tableId, target.index)
        if (!ok) shakeTable(target.tableId)
      } else {
        shakeTable(target.tableId)
      }
    } else if (target?.kind === 'pool') {
      seatingStore.moveGuest(guestId, null)
    }
  }
  finish(true)
}

function onCancel(ev: PointerEvent): void {
  if (!session || ev.pointerId !== session.pointerId) return
  cancel()
}

function onKeydown(ev: KeyboardEvent): void {
  if (ev.key === 'Escape') cancel()
}

/** 在宾客卡片 pointerdown 时调用（按钮内部按下除外，由组件自行过滤） */
export function beginDrag(guest: Guest, e: PointerEvent): void {
  if (session || drag.active) return
  if (e.pointerType === 'mouse' && e.button !== 0) return

  const captureEl = (e.currentTarget as Element | null) ?? null
  const s: Session = {
    guest,
    pointerId: e.pointerId,
    captureEl,
    startX: e.clientX,
    startY: e.clientY,
    pointerType: e.pointerType,
    armed: e.pointerType === 'mouse',
    lastX: e.clientX,
    lastY: e.clientY,
  }

  // 指针捕获：窗口外释放也能收到 pointerup；捕获丢失（元素被移除等）→ 取消
  if (captureEl && typeof captureEl.setPointerCapture === 'function') {
    try {
      captureEl.setPointerCapture(e.pointerId)
    } catch {
      // 元素可能不在布局中，忽略
    }
    const onLostCapture = (): void => {
      if (session === s) cancel()
    }
    s.onLostCapture = onLostCapture
    captureEl.addEventListener('lostpointercapture', onLostCapture)
  }

  if (e.pointerType !== 'mouse') {
    s.armed = false
    s.armedTimer = setTimeout(() => {
      s.armed = true
    }, TOUCH_ARM_DELAY)
  }

  // 触屏：armed/active 后阻止滚动；pointerdown 就注册，避免首帧 touchmove 竞态
  const onTouchMove = (ev: TouchEvent): void => {
    if (session === s && (s.armed || drag.active)) ev.preventDefault()
  }
  s.onTouchMove = onTouchMove
  document.addEventListener('touchmove', onTouchMove, { passive: false })

  // 窗口失焦 / 页面隐藏 → 取消，防 pointerup 丢失后 session 泄漏
  const onWinBlur = (): void => {
    if (session === s) cancel()
  }
  const onVisChange = (): void => {
    if (session === s && document.visibilityState === 'hidden') cancel()
  }
  s.onWinBlur = onWinBlur
  s.onVisChange = onVisChange
  window.addEventListener('blur', onWinBlur)
  document.addEventListener('visibilitychange', onVisChange)

  session = s
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  window.addEventListener('keydown', onKeydown, true)
}
