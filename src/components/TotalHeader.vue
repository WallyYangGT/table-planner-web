<script setup lang="ts">
import { seatingStore } from '../stores/seating'
import HeaderActions from './HeaderActions.vue'

const { totalHeadcount, assignedHeadcount, unassignedHeadcount, totalSeats } = seatingStore
</script>

<template>
  <header class="header">
    <div class="brand">
      <span class="brand__badge" aria-hidden="true">席</span>
      <div class="brand__text">
        <h1 class="brand__title">瓦砾的座次排序表</h1>
        <span class="brand__tag" lang="en">WALLY'S&nbsp;TABLE&nbsp;PLANNER</span>
      </div>
    </div>

    <ul class="stats">
      <li class="stat stat--total">
        <span class="stat__num">{{ totalHeadcount }}</span>
        <span class="stat__label">总人数</span>
      </li>
      <li class="stat stat--assigned">
        <span class="stat__num">{{ assignedHeadcount }}</span>
        <span class="stat__label">已安排</span>
      </li>
      <li class="stat" :class="{ 'stat--warn': unassignedHeadcount > 0 }">
        <span class="stat__num">{{ unassignedHeadcount }}</span>
        <span class="stat__label">未安排</span>
      </li>
      <li class="stat stat--muted">
        <span class="stat__num">{{ totalSeats }}</span>
        <span class="stat__label">总座位</span>
      </li>
    </ul>

    <HeaderActions class="header__actions" />

    <!-- 项目书 §7.9：总座位不足时顶栏常驻提示（不阻断操作） -->
    <p v-if="totalSeats < totalHeadcount" class="header__warn" role="alert">
      ⚠ 总座位 {{ totalSeats }} 少于总人数 {{ totalHeadcount }}，请增加桌数或调整各桌上限
    </p>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 20px;
  background: var(--cream);
  border-bottom: 3px solid var(--ink);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand__badge {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  font-size: 22px;
  font-weight: 900;
  color: var(--ink);
  background: var(--mustard);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
  transform: rotate(-3deg);
}

.brand__title {
  font-size: 22px;
  font-weight: 900;
  letter-spacing: 2px;
  line-height: 1.1;
}

.brand__tag {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 3px;
  color: var(--brown);
}

.stats {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.stat {
  min-width: 84px;
  padding: 5px 12px;
  text-align: center;
  background: var(--card);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
}

.stat__num {
  display: block;
  font-size: 20px;
  font-weight: 900;
  line-height: 1.15;
}

.stat__label {
  display: block;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 2px;
}

.stat--total {
  background: var(--primary-deep);
  color: var(--cream);
}

.stat--assigned {
  background: var(--mustard);
}

.stat--muted {
  background: var(--paper-deep);
}

.stat--warn {
  background: var(--brick);
  color: var(--cream);
}

.header__warn {
  flex-basis: 100%;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 800;
  color: var(--cream);
  background: var(--brick);
  border: 2px solid var(--ink);
  border-radius: var(--radius);
}
</style>
