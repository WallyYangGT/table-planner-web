<script setup lang="ts">
import { computed } from 'vue'
import type { TableInfo } from '../types'
import { seatingStore } from '../stores/seating'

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
</script>

<template>
  <article class="table" :class="{ 'table--full': isFull && !isOver, 'table--over': isOver }">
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
      <li v-for="guest in seated" :key="guest.id" class="table__guest">
        <span class="table__guest-name">{{ guest.name }}</span>
        <i v-if="guest.multiplier > 1" class="table__x">×{{ guest.multiplier }}</i>
      </li>
    </ul>

    <p v-if="seated.length === 0" class="table__empty">空桌 · 宾客将从左侧拖入</p>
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

.table__guest {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  font-size: 14px;
  font-weight: 700;
  background: var(--card);
  border: 2px solid var(--ink);
  border-radius: var(--radius);
}

.table__guest-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table__x {
  flex: none;
  font-style: normal;
  font-size: 12px;
  font-weight: 900;
  color: var(--brick);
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
