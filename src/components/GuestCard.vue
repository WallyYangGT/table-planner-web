<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { Guest } from '../types'
import { seatingStore } from '../stores/seating'

const props = defineProps<{ guest: Guest }>()

const { cycleMultiplier, removeGuest, renameGuest } = seatingStore

const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

function startEdit(): void {
  draft.value = props.guest.name
  editing.value = true
  nextTick(() => inputEl.value?.select())
}

function commitEdit(): void {
  if (!editing.value) return
  renameGuest(props.guest.id, draft.value)
  editing.value = false
}

function cancelEdit(): void {
  editing.value = false
}
</script>

<template>
  <article class="guest">
    <button
      class="guest__x"
      :class="`guest__x--m${guest.multiplier}`"
      :title="`一家 ${guest.multiplier} 口，点击切换`"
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
      aria-label="修改姓名"
      @keydown.enter.prevent="commitEdit"
      @keydown.esc="cancelEdit"
      @blur="commitEdit"
    />
    <span v-else class="guest__name">{{ guest.name }}</span>

    <button v-if="!editing" class="guest__icon" title="改名" @click="startEdit">✎</button>
    <button class="guest__icon guest__icon--del" title="删除" @click="removeGuest(guest.id)">
      ✕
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
  background: var(--primary);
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

.guest__icon--del:hover {
  background: var(--brick);
  color: var(--cream);
}
</style>
