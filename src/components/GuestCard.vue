<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Guest, Multiplier } from '../types'
import { seatingStore } from '../stores/seating'

const props = defineProps<{ guest: Guest }>()

const { cycleMultiplier, removeGuest, renameGuest } = seatingStore

const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)
const renameBtnEl = ref<HTMLButtonElement | null>(null)

/** 删除二段确认：首次点击进入确认态，3 秒无操作自动复位 */
const confirmingDelete = ref(false)
let confirmTimer: ReturnType<typeof setTimeout> | undefined

/** 下一个倍数档位，用于按钮提示 */
const nextMultiplier = computed(() => ((props.guest.multiplier % 3) + 1) as Multiplier)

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

function onDeleteClick(): void {
  if (!confirmingDelete.value) {
    confirmingDelete.value = true
    confirmTimer = setTimeout(() => (confirmingDelete.value = false), 3000)
    return
  }
  clearTimeout(confirmTimer)
  removeGuest(props.guest.id)
}

function onDeleteBlur(): void {
  confirmingDelete.value = false
  clearTimeout(confirmTimer)
}
</script>

<template>
  <article class="guest">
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
      maxlength="30"
      aria-label="修改姓名"
      @keydown="onEditKeydown"
      @blur="commitEdit(false)"
    />
    <span v-else class="guest__name">{{ guest.name }}</span>

    <button
      v-if="!editing"
      ref="renameBtnEl"
      class="guest__icon"
      title="改名"
      :aria-label="`重命名 ${guest.name}`"
      @click="startEdit"
    >
      ✎
    </button>
    <button
      class="guest__icon"
      :class="{ 'guest__icon--confirm': confirmingDelete }"
      :title="confirmingDelete ? '再点一次确认删除' : '删除'"
      :aria-label="confirmingDelete ? `确认删除 ${guest.name}` : `删除 ${guest.name}`"
      @click="onDeleteClick"
      @blur="onDeleteBlur"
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
</style>
