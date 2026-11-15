import { describe, expect, it } from 'vitest'
import { projectSeatCount } from '../src/utils/seats'

/** 设置弹窗预览投影（复审 P1-1 抽取的纯函数） */
describe('projectSeatCount（C4 预览投影）', () => {
  const tables = [
    { seatLimit: 12 }, // 主桌独立上限
    { seatLimit: null },
    { seatLimit: null },
  ]

  it('10 桌 + 主桌独立 12 + 全局 10 → 102', () => {
    expect(projectSeatCount(tables, 10, 10)).toBe(102)
  })

  it('减到 5 桌（主桌保留）→ 12 + 4×10 = 52', () => {
    expect(projectSeatCount(tables, 5, 10)).toBe(52)
  })

  it('增到 12 桌 → 102 + 2×10 = 122', () => {
    expect(projectSeatCount(tables, 12, 10)).toBe(122)
  })

  it('全部跟随全局时按 tableCount × defaultSeats', () => {
    expect(projectSeatCount([{ seatLimit: null }, { seatLimit: null }], 5, 8)).toBe(40)
  })

  it('桌数为 0 时总座位为 0', () => {
    expect(projectSeatCount(tables, 0, 10)).toBe(0)
  })
})
