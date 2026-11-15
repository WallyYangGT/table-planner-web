<script setup lang="ts">
import { seatingStore } from '../stores/seating'
import TableCard from './TableCard.vue'

const { tables, settings, customLimitCount } = seatingStore
</script>

<template>
  <section class="board" data-board>
    <h2 class="sr-only">桌位区</h2>
    <p class="board__summary">
      共 {{ tables.length }} 桌 · 默认每桌 {{ settings.seatsPerTable }} 人{{
        customLimitCount > 0 ? ` · ${customLimitCount} 桌独立上限` : ''
      }} · 拖动宾客分桌
    </p>
    <div class="board__grid">
      <TableCard v-for="table in tables" :key="table.id" :table="table" />
    </div>
  </section>
</template>

<style scoped>
.board {
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
}

.board__summary {
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--brown);
}

.board__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 14px;
  align-items: start;
}

/* ---- 打印视图（C5）：桌区全量输出，固定三列便于 A4 排版 ----
   minmax(0,1fr) 防长姓名 nowrap 撑破列宽把第三列挤出页外（复审 P1-1） */
@media print {
  .board {
    overflow: visible;
    padding-right: 0;
  }

  .board__summary {
    display: none;
  }

  .board__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
}
</style>
