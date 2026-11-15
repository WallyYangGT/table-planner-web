<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { seatingStore } from '../stores/seating'
import GuestCard from './GuestCard.vue'

const { addGuest, unassignedGuests } = seatingStore

const draftName = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

function submitDraft(): void {
  addGuest(draftName.value)
  draftName.value = ''
  nextTick(() => inputEl.value?.focus())
}
</script>

<template>
  <section class="panel guests">
    <header class="guests__head">
      <h2 class="guests__title">宾客名单</h2>
      <span class="guests__count">{{ unassignedGuests.length }}</span>
    </header>

    <form class="guests__form" @submit.prevent="submitDraft">
      <input
        ref="inputEl"
        v-model="draftName"
        class="input guests__input"
        type="text"
        placeholder="输入姓名，回车添加"
        aria-label="宾客姓名"
      />
      <button class="btn btn--primary" type="submit">添加</button>
    </form>

    <ul class="guests__list">
      <li v-for="guest in unassignedGuests" :key="guest.id" class="guests__item">
        <GuestCard :guest="guest" />
      </li>
    </ul>

    <p v-if="unassignedGuests.length === 0" class="guests__empty">
      还没有宾客<br />在上方输入姓名开始吧
    </p>
  </section>
</template>

<style scoped>
.guests {
  display: flex;
  flex-direction: column;
  min-height: 0;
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
  margin-bottom: 12px;
}

.guests__input {
  flex: 1;
  min-width: 0;
}

.guests__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}

.guests__empty {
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
</style>
