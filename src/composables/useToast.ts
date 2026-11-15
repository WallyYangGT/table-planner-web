import { reactive } from 'vue'

interface ToastState {
  visible: boolean
  message: string
  kind: 'info' | 'warn'
}

let timer: ReturnType<typeof setTimeout> | undefined

/** 全局轻提示（模块级单例） */
export const toast = reactive<ToastState>({ visible: false, message: '', kind: 'info' })

export function showToast(
  message: string,
  kind: 'info' | 'warn' = 'info',
  durationMs = 3200,
): void {
  toast.message = message
  toast.kind = kind
  toast.visible = true
  clearTimeout(timer)
  timer = setTimeout(() => (toast.visible = false), durationMs)
}
