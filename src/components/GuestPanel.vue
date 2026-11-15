<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { GUEST_NAME_MAX, seatingStore } from '../stores/seating'
import { drag } from '../composables/useDrag'
import { showToast } from '../composables/useToast'
import GuestCard from './GuestCard.vue'

const { addGuest, unassignedGuests, assignedGuests, assignedHeadcount, guests, autoBalance } =
  seatingStore

const draftName = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

function submitDraft(): void {
  // 空名反馈（M5）：回车/点击时给出提示而不是静默忽略
  if (!draftName.value.trim()) {
    showToast('请先输入宾客姓名', 'warn')
    inputEl.value?.focus()
    return
  }
  addGuest(draftName.value)
  draftName.value = ''
  nextTick(() => inputEl.value?.focus())
}

/** 一键自动均分（C1）：大家庭优先、找剩余容量最大的桌 */
function onAutoBalance(): void {
  const r = autoBalance()
  if (r.placedGuests === 0) {
    showToast(
      r.leftoverGuests > 0 ? '剩余座位不足，无法安排更多宾客' : '没有待安排的宾客',
      'warn',
    )
    return
  }
  showToast(
    r.leftoverGuests > 0
      ? `已分桌 ${r.placedGuests} 位（${r.placedHeads} 人）；剩 ${r.leftoverGuests} 位（${r.leftoverHeads} 人）座位不足`
      : `已自动分桌 ${r.placedGuests} 位（${r.placedHeads} 人）`,
    r.leftoverGuests > 0 ? 'warn' : 'info',
  )
}

/* ---- 搜索过滤（S2） ---- */
const search = ref('')
const query = computed(() => search.value.trim().toLowerCase())
function matches(name: string): boolean {
  return query.value === '' || name.toLowerCase().includes(query.value)
}
const filteredUnassigned = computed(() => unassignedGuests.value.filter((g) => matches(g.name)))
const filteredAssigned = computed(() => assignedGuests.value.filter((g) => matches(g.name)))

// 数据被清空时重置搜索，让空态回到"还没有宾客"口径
watch(
  () => guests.value.length,
  (n) => {
    if (n === 0) search.value = ''
  },
)

/* ---- 已安排折叠区 ---- */
/** 折叠区是否实际占据展开空间（决定待定区是否进入紧凑档；两处绑定共用，防条件漂移） */
const assignedOpen = ref(false)
const foldOccupiesSpace = computed(() => assignedOpen.value && filteredAssigned.value.length > 0)
const assignedCount = computed(() => assignedGuests.value.length)
const poolHovered = computed(() => drag.active && drag.target?.kind === 'pool')

/** 删除后焦点回到添加输入框（终审认可的方案） */
function onRemoved(): void {
  nextTick(() => inputEl.value?.focus())
}
</script>

<template>
  <section class="panel guests">
    <header class="guests__head">
      <h2 class="guests__title">宾客名单</h2>
      <span class="guests__count" role="status">{{ unassignedGuests.length }}</span>
    </header>

    <form class="guests__form" @submit.prevent="submitDraft">
      <input
        ref="inputEl"
        v-model="draftName"
        class="input guests__input"
        type="text"
        :maxlength="GUEST_NAME_MAX"
        placeholder="输入姓名，回车添加"
        aria-label="宾客姓名"
      />
      <button class="btn btn--primary" type="submit">添加</button>
    </form>
    <p class="guests__hint">点击 × 切换一家几口；拖动宾客到右侧桌位，或用宾客卡的 ⇄ 移桌</p>

    <div class="guests__actions">
      <button
        class="btn btn--primary guests__auto"
        type="button"
        :disabled="unassignedGuests.length === 0"
        title="把未安排宾客按剩余容量自动均分到各桌"
        @click="onAutoBalance"
      >
        ⚡ 一键分桌
      </button>
    </div>

    <div class="guests__toolbar">
      <input
        v-model="search"
        class="input guests__search"
        type="search"
        placeholder="搜索宾客…"
        aria-label="搜索宾客"
      />
      <button
        v-if="search"
        class="guests__clear"
        aria-label="清空搜索"
        title="清空搜索"
        @click="search = ''"
      >
        ✕
      </button>
    </div>

    <ul
      v-if="filteredUnassigned.length > 0"
      class="guests__list guests__pool"
      :class="{
        'guests__list--droppable': poolHovered,
        'guests__pool--compact': foldOccupiesSpace,
      }"
      data-drop="pool"
    >
      <li v-for="guest in filteredUnassigned" :key="guest.id" class="guests__item">
        <GuestCard :guest="guest" @removed="onRemoved" />
      </li>
    </ul>
    <p
      v-else
      class="guests__empty guests__pool"
      :class="{
        'guests__empty--droppable': poolHovered,
        'guests__pool--compact': foldOccupiesSpace,
      }"
      role="status"
      data-drop="pool"
    >
      <template v-if="query !== ''">没有匹配「{{ search.trim() }}」的未安排宾客</template>
      <template v-else-if="guests.length > 0">全部宾客都已安排<br />可从右侧桌卡拖回名单</template>
      <template v-else>还没有宾客<br />在上方输入姓名开始吧</template>
    </p>

    <section v-if="assignedCount > 0" class="guests__assigned">
      <button
        class="guests__assigned-toggle"
        :aria-expanded="assignedOpen"
        @click="assignedOpen = !assignedOpen"
      >
        <span>
          已安排 {{ assignedCount }} 位（{{ assignedHeadcount }} 人）<span
            v-if="query !== ''"
          >&nbsp;· 匹配 {{ filteredAssigned.length }} 位</span>
        </span>
        <span class="guests__assigned-arrow" :class="{ open: assignedOpen }">▸</span>
      </button>
      <ul v-show="assignedOpen && filteredAssigned.length > 0" class="guests__assigned-list">
        <li v-for="guest in filteredAssigned" :key="guest.id" class="guests__assigned-item">
          <GuestCard :guest="guest" @removed="onRemoved" />
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.guests {
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* 极矮窗口等极端情况的兜底：内容超出面板时裁剪而非溢出圆角边框 */
  overflow: hidden;
  padding: 14px;
}

.guests__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.guests__title {
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 1px;
}

.guests__count {
  min-width: 26px;
  padding: 1px 6px;
  text-align: center;
  font-size: 13px;
  font-weight: 900;
  color: var(--ink);
  background: var(--sand);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
}

.guests__form {
  display: flex;
  gap: 8px;
  margin-bottom: 6px;
}

.guests__input {
  flex: 1;
  min-width: 0;
}

.guests__hint {
  margin-bottom: 10px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: var(--brown);
}

/* ---- 一键分桌（C1） ---- */
.guests__actions {
  margin-bottom: 10px;
}

.guests__auto {
  width: 100%;
}

.guests__auto:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  box-shadow: none;
}

/* ---- 打印视图（C5）：左栏不参与打印 ---- */
@media print {
  .guests {
    display: none !important;
  }
}

.guests__toolbar {
  position: relative;
  margin-bottom: 10px;
}

.guests__search {
  width: 100%;
  padding-right: 30px;
}

.guests__clear {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 22px;
  height: 22px;
  font-size: 11px;
  color: var(--ink);
  background: var(--paper-deep);
  border: var(--border-w) solid var(--ink);
  border-radius: var(--radius);
  cursor: pointer;
}

.guests__clear:hover {
  background: var(--brick);
  color: var(--cream);
}

.guests__list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}

/* 有宾客时列表收缩为内容高度（折叠区紧跟其后，内容整体从上往下排）；
   宾客多到超出面板时列表占据剩余空间并滚动。固定区块不参与收缩。 */
.guests__head,
.guests__form,
.guests__hint,
.guests__actions,
.guests__toolbar {
  flex-shrink: 0;
}

/* 待定区（列表/空态共用）：约半高的"池"（用户反馈：空态与 1~2 人时拖入框面积稳定不塌缩）。
   移动端（<861px）高度 auto，地板 180px；
   桌面高度 50%，但用 calc 上限适配矮视口（预留固定区块+折叠按钮约 300px），
   折叠区展开时进入紧凑档（地板降至 120px，把空间让给已安排列表内部滚动） */
.guests__pool {
  flex: 0 1 auto;
  height: auto;
  min-height: 180px;
}

@media (min-width: 861px) {
  .guests__pool {
    height: 50%;
    min-height: min(max(50%, 180px), calc(100% - 300px));
  }

  .guests__pool--compact {
    min-height: max(120px, min(max(50%, 180px), calc(100% - 480px)));
  }
}

/* ---- PC（≥1200px）双列宾客列表：左栏 478px/538px（App.vue 同断点需同步改），
     列表改两列网格；窄卡按"姓名 ≤6 字"假设收紧——
     scrollbar-gutter 预留滚动条宽度后，1200 档姓名可用约 83px（≥13px×6+5px 余量），
     6 字完整显示、7 字起省略号+悬停全名；行高约 39px ---- */
@media (min-width: 1200px) {
  .guests__list.guests__pool {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 6px;
    padding-right: 2px;
    scrollbar-gutter: stable;
  }

  .guests__list :deep(.guest--full) {
    padding: 5px;
    gap: 4px;
  }

  .guests__list :deep(.guest--full .guest__x) {
    width: 27px;
    height: 26px;
    font-size: 13px;
  }

  .guests__list :deep(.guest--full .guest__icon) {
    width: 24px;
    height: 24px;
    font-size: 13px;
  }

  .guests__list :deep(.guest--full .guest__name) {
    font-size: 13px;
  }

  .guests__list :deep(.guest--full .guest__edit) {
    padding: 2px 5px;
    font-size: 13px;
  }
}

.guests__empty {
  /* 基础态可收缩（有已安排宾客且折叠区展开时让位，防止溢出面板） */
  flex: 0 1 auto;
  display: grid;
  place-items: center;
  margin-top: 4px;
  padding: 18px 10px;
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.8;
  color: var(--brown);
  border: 2px dashed var(--sand);
  border-radius: var(--radius);
}

/* ---- 拖拽悬停反馈（未安排区可接收拖回） ---- */
.guests__list--droppable,
.guests__empty--droppable {
  outline: 3px dashed var(--primary);
  outline-offset: 3px;
}

/* ---- 已安排折叠区：可收缩的弹性列——空间不足时内部列表滚动，绝不溢出/裁剪 ---- */
.guests__assigned {
  flex: 0 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  margin-top: 12px;
  /* 左右 4px：给折叠按钮的 :focus-visible 轮廓留位，避免被 overflow:hidden 裁掉 */
  padding: 10px 4px 0;
  border-top: 2px solid var(--sand);
}

.guests__assigned-toggle {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 10px;
  font: inherit;
  font-size: 13px;
  font-weight: 900;
  color: var(--ink);
  background: var(--paper-deep);
  border: 2px solid var(--ink);
  border-radius: var(--radius);
  cursor: pointer;
}

.guests__assigned-arrow {
  transition: transform 0.15s ease;
}

.guests__assigned-arrow.open {
  transform: rotate(90deg);
}

.guests__assigned-list {
  flex: 0 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 220px;
  overflow-y: auto;
  margin-top: 8px;
  padding-right: 4px;
}

.guests__assigned-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
