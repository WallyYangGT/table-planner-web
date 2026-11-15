/**
 * 时间展示（复审 P2-3）：ISO 串是 UTC，直接切片会显示成 UTC 时间；
 * 展示层统一按本地时区格式化，无效输入返回 null 由调用方兜底。
 */

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** 本地时区的 MM-DD HH:mm（存档槽列表用） */
export function formatLocalDateTime(iso: unknown): string | null {
  if (typeof iso !== 'string' || !iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 本地时区的 YYYY-MM-DD（存档摘要用） */
export function formatLocalDate(iso: unknown): string | null {
  if (typeof iso !== 'string' || !iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
