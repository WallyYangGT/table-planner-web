import { reactive } from 'vue'
import type { Guest } from '../types'
import { seatingStore } from '../stores/seating'

/**
 * 自研指针拖拽（替代 vuedraggable.next，选型变更见项目书 §2）：
 * - 组件不直接改 DOM 列表，落点统一走 store.moveGuest，Vue 重渲染始终是唯一真源
 * - 鼠标：按下后移动超过阈值即启动；触屏：长按 250ms 后允许拖拽，提前移动视为滚动
 * - 落点用 elementFromPoint 命中检测，容量不合法时实时标红并在松手时拒绝（shake）
 * - Esc 可随时取消；拖拽经过桌区边缘时自动滚动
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

interface Session {
  guest: Guest
  startX: number
  startY: number
  pointerType: string
  armed: boolean
  armedTimer?: ReturnType<typeof setTimeout>
  lastX: number
  lastY: number
  swallow?: (ev: MouseEvent) => void
  onTouchMove?: (ev: TouchEvent) => void
}

let session: Session | null = null
let rafId = 0
let shakeTimer: ReturnType<typeof setTimeout> | undefined

export function shakeTable(tableId: string): void {
  drag.shakeTableId = tableId
  clearTimeout(shakeTimer)
  shakeTimer = setTimeout(() => (drag.shakeTableId = null), SHAKE_MS)
}

function activate(): void {
  if (!session) return
  drag.active = true
  drag.guest = session.guest
  drag.x = session.lastX
  drag.y = session.lastY
  document.body.classList.add('is-dragging')
  // 吞掉拖拽结束后的那次 click，避免误触卡片内按钮
  const swallow = (ev: MouseEvent): void => {
    ev.preventDefault()
    ev.stopPropagation()
  }
  session.swallow = swallow
  document.addEventListener('click', swallow, { capture: true, once: true })
  // 触屏：激活后阻止滚动（touch-action 无法覆盖长按之后的手势）
  if (session.pointerType !== 'mouse') {
    const onTouchMove = (ev: TouchEvent): void => {
      if (drag.active) ev.preventDefault()
    }
    session.onTouchMove = onTouchMove
    document.addEventListener('touchmove', onTouchMove, { passive: false })
  }
}

function finish(): void {
  const s = session
  if (!s) return
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  window.removeEventListener('keydown', onKeydown, true)
  if (s.onTouchMove) document.removeEventListener('touchmove', s.onTouchMove)
  if (s.swallow) document.removeEventListener('click', s.swallow, { capture: true })
  clearTimeout(s.armedTimer)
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

/** 计算拖入某桌时的插入位置（undefined = 桌尾） */
function insertionIndex(tableId: string, guestEl: HTMLElement | null): number | undefined {
  const guest = drag.guest
  if (!guest || !guestEl) return undefined
  const hoveredId = guestEl.dataset.guestId
  if (!hoveredId || hoveredId === guest.id) return undefined
  const seq = seatingStore.guestsOf(tableId).filter((g) => g.id !== guest.id)
  const idx = seq.findIndex((g) => g.id === hoveredId)
  if (idx === -1) return undefined
  const rect = guestEl.getBoundingClientRect()
  return drag.y < rect.top + rect.height / 2 ? idx : idx + 1
}

function autoScroll(y: number): void {
  const board = document.querySelector<HTMLElement>('[data-board]')
  if (!board) return
  const rect = board.getBoundingClientRect()
  if (y < rect.top + EDGE_SCROLL_MARGIN) board.scrollTop -= EDGE_SCROLL_STEP
  else if (y > rect.bottom - EDGE_SCROLL_MARGIN) board.scrollTop += EDGE_SCROLL_STEP
}

function onMove(ev: PointerEvent): void {
  if (!session) return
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
      finish()
      return
    }
    if (!drag.active) return
  }
  ev.preventDefault()
  drag.x = ev.clientX
  drag.y = ev.clientY
  autoScroll(ev.clientY)
  if (!rafId) rafId = requestAnimationFrame(() => {
    rafId = 0
    computeTarget()
  })
}

function onUp(ev: PointerEvent): void {
  if (!session) return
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
  finish()
}

function onCancel(): void {
  finish()
}

function onKeydown(ev: KeyboardEvent): void {
  if (ev.key === 'Escape') finish()
}

/** 在宾客卡片 pointerdown 时调用（按钮内部按下除外，由组件自行过滤） */
export function beginDrag(guest: Guest, e: PointerEvent): void {
  if (session || drag.active) return
  if (e.pointerType === 'mouse' && e.button !== 0) return

  const s: Session = {
    guest,
    startX: e.clientX,
    startY: e.clientY,
    pointerType: e.pointerType,
    armed: e.pointerType === 'mouse',
    lastX: e.clientX,
    lastY: e.clientY,
  }
  if (e.pointerType !== 'mouse') {
    s.armed = false
    s.armedTimer = setTimeout(() => {
      s.armed = true
    }, TOUCH_ARM_DELAY)
  }
  session = s
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
  window.addEventListener('keydown', onKeydown, true)
}
