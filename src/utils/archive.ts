import { seatingStore } from '../stores/seating'

function timestamp(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`
}

/** 导出存档 JSON 文件（M11） */
export function downloadArchive(): void {
  const blob = new Blob([seatingStore.serialize()], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `坐次存档_${timestamp()}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 等浏览器启动下载后再回收
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 读取并解析用户选择的存档文件（解析失败由调用方提示） */
export async function readArchiveFile(file: File): Promise<unknown> {
  const text = await file.text()
  return JSON.parse(text) as unknown
}
