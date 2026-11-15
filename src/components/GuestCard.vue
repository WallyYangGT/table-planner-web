<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { Guest } from '../types'
import { GUEST_NAME_MAX, seatingStore } from '../stores/seating'
import { beginDrag, drag } from '../composables/useDrag'

const props = withDefaults(
  defineProps<{ guest: Guest; variant?: 'full' | 'compact' }>(),
  { variant: 'full' },
)

const emit = defineEmits<{ removed: [guestId: string] }>()

const { cycleMultiplier, removeGuest, renameGuest, moveGuest, canSeat, tableHeadcount, tableSeatLimit, tables } =
  seatingStore

const rootEl = ref<HTMLElement | null>(null)
defineExpose({ rootEl })

/* ---- 拖拽入口：按钮上的按下不触发拖拽 ---- */
function onPointerDown(e: PointerEvent): void {
  if (editing.value) return
  if ((e.target as HTMLElement).closest('button')) return
  beginDrag(props.guest, e)
}

/* ---- 人数标记 ---- */
const nextMultiplier = computed(() => ((props.guest.multiplier % 3) + 1) as 1 | 2 | 3)

/* ---- 改名（仅 full 形态） ---- */
const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)
const renameBtnEl = ref<HTMLButtonElement | null>(null)

function startEdit(): void {
  draft.value = props.guest.name
  editing.value = true
  nextTick(() => inputEl.value?.select())
}

function endEdit(restoreFocus = false): void {
  editing.value = false
  // 仅键盘提交/取消时回收焦点；blur 路径（如点击其他输入框）不抢焦点
  if (restoreFocus) nextTick(() => renameBtnEl.value?.focus())
}

function commitEdit(restoreFocus = false): void {
  if (!editing.value) return
  const trimmed = draft.value.trim()
  // 空名视为取消，保留原名
  if (trimmed) renameGuest(props.guest.id, trimmed)
  endEdit(restoreFocus)
}

function cancelEdit(): void {
  endEdit(true)
}

/** 兼容中文输入法：选词过程中的回车/Esc 不触发提交或取消 */
function onEditKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter') {
    e.preventDefault()
    commitEdit(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    cancelEdit()
  }
}

/* ---- 删除二段确认：首次点击进入确认态，Esc 可取消 ---- */
const DELETE_CONFIRM_MS = 5000
const confirmingDelete = ref(false)
let confirmTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(confirmTimer))

function onDeleteClick(): void {
  if (!confirmingDelete.value) {
    confirmingDelete.value = true
    confirmTimer = setTimeout(() => (confirmingDelete.value = false), DELETE_CONFIRM_MS)
    return
  }
  doRemove()
}

function doRemove(): void {
  const id = props.guest.id
  clearTimeout(confirmTimer)
  confirmingDelete.value = false
  removeGuest(id)
  emit('removed', id)
}

function onDeleteBlur(): void {
  confirmingDelete.value = false
  clearTimeout(confirmTimer)
}

function onDeleteKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && confirmingDelete.value) {
    e.preventDefault()
    e.stopPropagation()
    confirmingDelete.value = false
    clearTimeout(confirmTimer)
  }
}

/* ---- 移桌菜单（键盘/触屏的等价分桌路径；Teleport 到 body 避免被滚动容器裁剪） ---- */
const MENU_W = 200
const MENU_H_EST = 240
const menuOpen = ref(false)
const menuEl = ref<HTMLElement | null>(null)
const moveBtnEl = ref<HTMLButtonElement | null>(null)
const menuPos = ref({ left: 0, top: 0, above: false })

function toggleMenu(): void {
  if (menuOpen.value) {
    closeMenu()
    return
  }
  const btn = moveBtnEl.value
  if (!btn) return
  const rect = btn.getBoundingClientRect()
  const left = Math.max(8, Math.min(rect.right - MENU_W, window.innerWidth - MENU_W - 8))
  const belowFits = rect.bottom + MENU_H_EST + 8 < window.innerHeight
  menuPos.value = {
    left,
    top: belowFits ? rect.bottom + 6 : rect.top - 6,
    above: !belowFits,
  }
  menuOpen.value = true
  nextTick(() =>
    menuEl.value?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus(),
  )
}

function closeMenu(): void {
  menuOpen.value = false
}

function onDocPointerDown(ev: PointerEvent): void {
  const t = ev.target as Node
  if (menuEl.value?.contains(t)) return
  if (moveBtnEl.value?.contains(t)) return
  closeMenu()
}

function onWinScrollOrResize(ev: Event): void {
  // 菜单自身内容滚动（overflow-y:auto）不应关闭菜单；target 非 Node 时直接关闭
  if (ev.type === 'scroll' && ev.target instanceof Node && menuEl.value?.contains(ev.target)) {
    return
  }
  closeMenu()
}

watch(menuOpen, (open) => {
  if (open) {
    document.addEventListener('pointerdown', onDocPointerDown, true)
    window.addEventListener('scroll', onWinScrollOrResize, true)
    window.addEventListener('resize', onWinScrollOrResize)
  } else {
    document.removeEventListener('pointerdown', onDocPointerDown, true)
    window.removeEventListener('scroll', onWinScrollOrResize, true)
    window.removeEventListener('resize', onWinScrollOrResize)
  }
})

async function pick(tableId: string | null): Promise<void> {
  moveGuest(props.guest.id, tableId)
  closeMenu()
  // 移动后 GuestCard 卸载重建：等 Vue 更新完再聚焦新位置的移桌按钮；
  // id 来自存档时可能含特殊字符，用 CSS.escape；找不到则回退到添加输入框
  await nextTick()
  const btn = document.querySelector<HTMLButtonElement>(
    `[data-guest-id="${CSS.escape(props.guest.id)}"] .guest__move`,
  )
  if (btn) btn.focus()
  else document.querySelector<HTMLInputElement>('input.guests__input')?.focus()
}

function onMoveBtnKeydown(e: KeyboardEvent): void {
  // 焦点仍在触发器上时（如全部菜单项都不可用），Esc 也能关闭菜单
  if (e.key === 'Escape' && menuOpen.value) {
    e.preventDefault()
    e.stopPropagation()
    closeMenu()
  }
}

function onMenuKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeMenu()
    moveBtnEl.value?.focus()
    return
  }
  // 方向键在可用菜单项间循环移动（M5 键盘导航）
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const items = [
      ...(menuEl.value?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []),
    ]
    if (items.length === 0) return
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      e.key === 'ArrowDown'
        ? items[(idx + 1) % items.length]
        : items[(idx - 1 + items.length) % items.length]
    next?.focus()
  }
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('scroll', onWinScrollOrResize, true)
  window.removeEventListener('resize', onWinScrollOrResize)
  clearTimeout(confirmTimer)
})

/* ---- 折叠区显示所在桌名 ---- */
const tableLabel = computed(() => {
  if (props.variant !== 'full' || !props.guest.tableId) return ''
  return tables.value.find((t) => t.id === props.guest.tableId)?.name ?? ''
})

const isDragging = computed(() => drag.active && drag.guest?.id === props.guest.id)
</script>

<template>
  <article
    ref="rootEl"
    class="guest"
    :class="[`guest--${variant}`, { 'guest--dragging': isDragging }]"
    tabindex="-1"
    :data-guest-id="guest.id"
    @pointerdown="onPointerDown"
  >
    <button
      class="guest__x"
      :class="`guest__x--m${guest.multiplier}`"
      :title="`一家 ${guest.multiplier} 口，点击切换为 ×${nextMultiplier}`"
      :aria-label="`${guest.name}：一家 ${guest.multiplier} 口，点击切换为 ×${nextMultiplier}`"
      @click="cycleMultiplier(guest.id)"
    >
      ×{{ guest.multiplier }}
    </button>

    <input
      v-if="editing"
      ref="inputEl"
      v-model="draft"
      class="input guest__edit"
      type="text"
      :maxlength="GUEST_NAME_MAX"
      aria-label="修改姓名"
      @keydown="onEditKeydown"
      @blur="commitEdit(false)"
    />
    <span v-else class="guest__name" :title="guest.name">{{ guest.name }}</span>

    <span v-if="tableLabel" class="guest__table-chip">{{ tableLabel }}</span>

    <button
      v-if="!editing && variant === 'full'"
      ref="renameBtnEl"
      class="guest__icon"
      title="改名"
      :aria-label="`重命名 ${guest.name}`"
      @click="startEdit"
    >
      ✎
    </button>

    <button
      ref="moveBtnEl"
      class="guest__icon guest__move"
      title="移动到其他桌"
      :aria-label="`移动 ${guest.name} 到其他桌`"
      :aria-expanded="menuOpen"
      aria-haspopup="menu"
      @click.stop="toggleMenu"
      @keydown="onMoveBtnKeydown"
    >
      ⇄
    </button>

    <Teleport to="body">
      <div
        v-if="menuOpen"
        ref="menuEl"
        class="guest__menu"
        :class="{ 'guest__menu--above': menuPos.above }"
        :style="{ left: `${menuPos.left}px`, top: `${menuPos.top}px` }"
        role="menu"
        :aria-label="`移动「${guest.name}」到其他桌`"
        @keydown="onMenuKeydown"
      >
        <p class="guest__menu-title">移动「{{ guest.name }}」到：</p>
        <button
          v-if="guest.tableId"
          class="guest__menu-item"
          role="menuitem"
          @click="pick(null)"
        >
          <span>↩ 回到名单</span>
        </button>
        <button
          v-for="t in tables"
          :key="t.id"
          class="guest__menu-item"
          :class="{ 'guest__menu-item--current': t.id === guest.tableId }"
          role="menuitem"
          :disabled="t.id === guest.tableId || !canSeat(guest.id, t.id)"
          @click="pick(t.id)"
        >
          <span>{{ t.name }}</span>
          <span class="guest__menu-count">
            {{ tableHeadcount(t.id) }}/{{ tableSeatLimit(t.id) }}
            <span v-if="t.id === guest.tableId">（当前）</span>
          </span>
        </button>
      </div>
    </Teleport>

    <button
      class="guest__icon"
      :class="{ 'guest__icon--confirm': confirmingDelete }"
      :title="confirmingDelete ? '再点一次确认删除（Esc 取消）' : '删除'"
      :aria-label="confirmingDelete ? `确认删除 ${guest.name}` : `删除 ${guest.name}`"
      @click="onDeleteClick"
      @blur="onDeleteBlur"
      @keydown="onDeleteKeydown"
    >
      {{ confirmingDelete ? '？' : '✕' }}
    </button>
  </article>
</template>

<style scoped>
.guest {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  background: var(--card);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
  user-select: none;
  -webkit-user-select: none;
}

/* 紧凑形态（桌内）：高度恰好一个座位行 32px（内容 24 + padding 4 + 边框 4）；
   ×n 时由 TableCard 让 li 跨 n 行、卡片撑满 */
.guest--compact {
  padding: 2px 6px;
  gap: 6px;
  box-shadow: none;
}

.guest--dragging {
  opacity: 0.4;
}

.guest__x {
  flex: none;
  width: 38px;
  height: 30px;
  font-size: 14px;
  font-weight: 900;
  color: var(--ink);
  background: var(--card);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
  cursor: pointer;
}

.guest__x--m1 {
  color: var(--brown);
}

.guest__x--m2 {
  background: var(--mustard);
}

.guest__x--m3 {
  background: var(--primary-deep);
  color: var(--cream);
}

.guest__x:active {
  transform: translate(1px, 1px);
}

.guest__name {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.guest__edit {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  font-size: 14px;
}

.guest__table-chip {
  flex: none;
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 800;
  color: var(--cream);
  background: var(--brown);
  border-radius: var(--radius);
}

.guest__icon {
  flex: none;
  width: 26px;
  height: 26px;
  font-size: 13px;
  color: var(--ink);
  background: transparent;
  border: var(--border-w) solid transparent;
  border-radius: var(--radius);
  cursor: pointer;
}

.guest__icon:hover {
  background: var(--paper-deep);
  border-color: var(--ink);
}

.guest__icon--confirm {
  background: var(--brick);
  border-color: var(--ink);
  color: var(--cream);
  font-weight: 900;
}

/* ---- 紧凑形态（桌内） ---- */
.guest--compact .guest__name {
  font-size: 13px;
}

.guest--compact .guest__x {
  width: 32px;
  height: 24px;
  font-size: 12px;
}

/* 24px 最小点击目标（M5 可达性） */
.guest--compact .guest__icon {
  width: 24px;
  height: 24px;
  font-size: 11px;
}

/* ---- 移桌菜单（Teleport 到 body，fixed 定位） ---- */
.guest__menu {
  position: fixed;
  z-index: 1000;
  width: 200px;
  max-height: 240px;
  overflow-y: auto;
  padding: 6px;
  background: var(--card);
  border: 2px solid var(--ink);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}

.guest__menu--above {
  transform: translateY(-100%);
}

.guest__menu-title {
  padding: 2px 6px 6px;
  font-size: 12px;
  font-weight: 800;
  color: var(--brown);
}

.guest__menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  margin: 2px 0;
  padding: 6px 8px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  text-align: left;
  background: var(--cream);
  border: 2px solid var(--ink);
  border-radius: var(--radius);
  cursor: pointer;
}

.guest__menu-item:hover:not(:disabled) {
  background: var(--mustard);
}

.guest__menu-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.guest__menu-item--current {
  background: var(--paper-deep);
}

.guest__menu-count {
  font-size: 11px;
  font-weight: 800;
  color: var(--brown);
}
</style>
