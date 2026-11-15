<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { TableInfo } from '../types'
import { TABLE_NAME_MAX, seatingStore } from '../stores/seating'
import { drag } from '../composables/useDrag'
import GuestCard from './GuestCard.vue'

const props = defineProps<{ table: TableInfo }>()

const seatsPerTable = computed(() => seatingStore.settings.value.seatsPerTable)
const headcount = computed(() => seatingStore.tableHeadcount(props.table.id))
const seated = computed(() => seatingStore.guestsOf(props.table.id))
const isFull = computed(() => headcount.value >= seatsPerTable.value)
const isOver = computed(() => headcount.value > seatsPerTable.value)
const countAria = computed(
  () =>
    `已安排 ${headcount.value} 人，上限 ${seatsPerTable.value} 人${isOver.value ? '，已超员' : ''}`,
)

/* 拖拽悬停状态（useDrag 的全局 drag 状态） */
const isHoverTarget = computed(
  () => drag.active && drag.target?.kind === 'table' && drag.target.tableId === props.table.id,
)
const isForbidden = computed(() => isHoverTarget.value && drag.forbidden)
const isShaking = computed(() => drag.shakeTableId === props.table.id)

/* ---- 桌名编辑（S3） ---- */
const editingName = ref(false)
const nameDraft = ref('')
const nameInputEl = ref<HTMLInputElement | null>(null)
const nameBtnEl = ref<HTMLButtonElement | null>(null)

function startNameEdit(): void {
  nameDraft.value = props.table.name
  editingName.value = true
  nextTick(() => nameInputEl.value?.select())
}

function endNameEdit(restoreFocus = false): void {
  editingName.value = false
  // 仅键盘提交/取消时回收焦点；blur 路径不抢焦点
  if (restoreFocus) nextTick(() => nameBtnEl.value?.focus())
}

/** 空名拒绝，保留原名；Esc 取消 */
function commitName(restoreFocus = false): void {
  if (!editingName.value) return
  seatingStore.renameTable(props.table.id, nameDraft.value)
  endNameEdit(restoreFocus)
}

function onNameKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter') {
    e.preventDefault()
    commitName(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    endNameEdit(true)
  }
}

/* ---- 座位格子化（S4）：空位最多画 4 格，其余折叠成文字 ---- */
const emptyCount = computed(() => Math.max(0, seatsPerTable.value - headcount.value))
const emptySlots = computed(() => Math.min(emptyCount.value, 4))

/* ---- 桌内删除的焦点回收（M5）：焦点落到被删位置的后一位宾客；桌空了回桌名按钮 ---- */
const tableEl = ref<HTMLElement | null>(null)

async function onSeatRemoved(oldOrder: number): Promise<void> {
  await nextTick()
  const root = tableEl.value
  if (!root) return
  const seatEls = [...root.querySelectorAll<HTMLElement>('.table__seat .guest')]
  if (seatEls.length > 0) {
    seatEls[Math.min(oldOrder, seatEls.length - 1)]?.focus()
    return
  }
  nameBtnEl.value?.focus()
}
</script>

<template>
  <article
    ref="tableEl"
    class="table"
    :class="{
      'table--full': isFull && !isOver,
      'table--over': isOver,
      'table--droppable': isHoverTarget && !isForbidden,
      'table--forbidden': isForbidden,
      'table--shake': isShaking,
    }"
    :data-table-id="table.id"
  >
    <header class="table__head">
      <h3 v-if="!editingName" class="table__name">
        <button ref="nameBtnEl" class="table__name-btn" title="点击修改桌名" @click="startNameEdit">
          {{ table.name }}
        </button>
      </h3>
      <input
        v-else
        ref="nameInputEl"
        v-model="nameDraft"
        class="input table__name-input"
        type="text"
        :maxlength="TABLE_NAME_MAX"
        aria-label="修改桌名"
        @keydown="onNameKeydown"
        @blur="commitName(false)"
      />
      <span
        class="table__count"
        :class="{ 'table__count--full': isFull && !isOver, 'table__count--over': isOver }"
      >
        {{ headcount }}/{{ seatsPerTable }}
        <span class="sr-only">{{ countAria }}</span>
      </span>
    </header>

    <ul class="table__seats">
      <li
        v-for="guest in seated"
        :key="guest.id"
        class="table__seat"
        :class="`table__seat--m${guest.multiplier}`"
        :data-guest-id="guest.id"
      >
        <GuestCard :guest="guest" variant="compact" @removed="onSeatRemoved(guest.order)" />
      </li>
      <li v-for="n in emptySlots" :key="`slot-${n}`" class="table__slot" aria-hidden="true">
        空位
      </li>
    </ul>
    <p v-if="emptyCount > emptySlots" class="table__slot-more">
      …还有 {{ emptyCount - emptySlots }} 个空位
    </p>

    <p v-if="seated.length === 0" class="table__empty">空桌 · 拖入宾客，或用宾客卡的 ⇄ 移桌</p>
  </article>
</template>

<style scoped>
.table {
  /* 一个座位的行高：宾客卡与空位格统一，×n 宾客占 n 行（与 CSV 口径一致）
     = 内容 24px + 卡片纵向 padding 4px + 上下边框（随 --border-w 走） */
  --seat-row: calc(24px + 4px + 2 * var(--border-w));
  background: var(--cream);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  transition: transform 80ms ease, box-shadow 80ms ease;
}

.table:hover {
  transform: translate(-2px, -2px);
  box-shadow: 6px 6px 0 var(--ink);
}

.table__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--mustard);
  border-bottom: var(--border-w) solid var(--ink);
}

.table--full .table__head {
  background: var(--sand);
}

/* 超员警示：整卡砖红描边 + 砖红桌头（项目书 §7.3：保留现状 + 标红） */
.table--over {
  border-color: var(--brick);
  box-shadow: 4px 4px 0 var(--brick);
}

.table--over:hover {
  box-shadow: 6px 6px 0 var(--brick);
}

.table--over .table__head {
  background: var(--brick);
  color: var(--cream);
}

/* ---- 拖拽悬停反馈 ---- */
.table--droppable {
  outline: 3px solid var(--primary);
  outline-offset: 2px;
}

.table--forbidden {
  outline: 3px solid var(--brick);
  outline-offset: 2px;
}

.table--forbidden .table__head {
  background: var(--brick);
  color: var(--cream);
}

.table--shake {
  animation: table-shake 0.4s ease;
}

@keyframes table-shake {
  0%,
  100% {
    transform: translateX(0);
  }
  20% {
    transform: translateX(-6px);
  }
  40% {
    transform: translateX(6px);
  }
  60% {
    transform: translateX(-4px);
  }
  80% {
    transform: translateX(4px);
  }
}

.table__name {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table__name-btn {
  display: block;
  width: 100%;
  padding: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  background: transparent;
  border: none;
  cursor: text;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table__name-input {
  flex: 1;
  min-width: 0;
  padding: 2px 6px;
  font-size: 14px;
  font-weight: 800;
}

.table__count {
  flex: none;
  padding: 2px 8px;
  font-size: 13px;
  font-weight: 900;
  background: var(--card);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
}

.table__count--full {
  background: var(--brick);
  color: var(--cream);
}

.table__count--over {
  background: var(--brick);
  color: var(--cream);
}

.table__seats {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-auto-rows: var(--seat-row);
  gap: 4px;
  padding: 10px;
  min-height: 56px;
}

.table__seat {
  min-width: 0;
}

/* ×n 宾客占 n 个座位行（×1 默认 1 行） */
.table__seat--m2 {
  grid-row: span 2;
}

.table__seat--m3 {
  grid-row: span 3;
}

/* 宾客卡撑满所占座位行，内容垂直居中 */
.table__seat :deep(.guest) {
  height: 100%;
}

/* ---- 空位格：与一个座位行等高 ---- */
.table__slot {
  display: grid;
  place-items: center;
  padding: 0 8px;
  font-size: 11px;
  font-weight: 700;
  text-align: center;
  color: var(--sand);
  border: 2px dashed var(--sand);
  border-radius: var(--radius);
}

.table__slot-more {
  margin: 0 10px 10px;
  font-size: 11px;
  font-weight: 700;
  text-align: center;
  color: var(--brown);
}

.table__empty {
  margin: 10px;
  padding: 14px 8px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--brown);
  border: 2px dashed var(--sand);
  border-radius: var(--radius);
}

/* ---- 打印视图（C5）：去阴影/悬停，整卡不跨页，隐藏空桌交互提示 ----
   min-width:0 允许卡片收窄到列宽（复审 P1-1）；操作按钮隐藏规则在 theme.css 全局打印块 */
@media print {
  .table {
    min-width: 0;
    box-shadow: none;
    break-inside: avoid;
  }

  .table:hover {
    transform: none;
    box-shadow: none;
  }

  .table__empty {
    display: none;
  }

  /* 打印时姓名可能换行：座位行改为"至少一行高、随内容增高"，卡片不再钉死 32px
     （复审 P2-1：避免长姓名垂直溢出压进下一座位行）；座位卡本身不跨页拆开 */
  .table__seats {
    grid-auto-rows: minmax(var(--seat-row), auto);
  }

  .table__seat {
    break-inside: avoid;
  }

  .table__seat :deep(.guest) {
    height: auto;
    min-height: 100%;
  }
}
</style>
