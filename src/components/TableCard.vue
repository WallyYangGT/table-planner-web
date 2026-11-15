<script setup lang="ts">
import { computed } from 'vue'
import type { TableInfo } from '../types'
import { seatingStore } from '../stores/seating'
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
</script>

<template>
  <article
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
      <h3 class="table__name">{{ table.name }}</h3>
      <span
        class="table__count"
        :class="{ 'table__count--full': isFull && !isOver, 'table__count--over': isOver }"
      >
        {{ headcount }}/{{ seatsPerTable }}
        <span class="sr-only">{{ countAria }}</span>
      </span>
    </header>

    <ul class="table__seats">
      <li v-for="guest in seated" :key="guest.id" class="table__seat" :data-guest-id="guest.id">
        <GuestCard :guest="guest" variant="compact" />
      </li>
    </ul>

    <p v-if="seated.length === 0" class="table__empty">空桌 · 拖入宾客，或用宾客卡的 ⇄ 移桌</p>
  </article>
</template>

<style scoped>
.table {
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
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  min-height: 56px;
}

.table__seat {
  min-width: 0;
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
</style>
