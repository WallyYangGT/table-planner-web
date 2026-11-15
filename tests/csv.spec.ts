import { describe, expect, it } from 'vitest'
import { buildSeatingCsv, csvCell } from '../src/utils/csv'
import type { Guest, TableInfo } from '../src/types'

let seq = 0
function guest(name: string, multiplier: 1 | 2 | 3, order: number, tableId: string | null): Guest {
  seq += 1
  return { id: `g${seq}`, name, multiplier, tableId, order }
}

function table(id: string, name: string): TableInfo {
  return { id, name, seatLimit: null }
}

describe('csvCell 转义', () => {
  it('普通文本原样输出', () => {
    expect(csvCell('张三')).toBe('张三')
  })

  it('含逗号/引号/换行时包裹双引号并翻倍内部引号（RFC 4180）', () => {
    expect(csvCell('张,三')).toBe('"张,三"')
    expect(csvCell('他说"你好"')).toBe('"他说""你好"""')
    expect(csvCell('a\nb')).toBe('"a\nb"')
    expect(csvCell('a\rb')).toBe('"a\rb"')
  })

  it('公式样文本前置单引号，防 Excel 公式注入（复审 P3）', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('+1+1')).toBe("'+1+1")
    expect(csvCell('-2')).toBe("'-2")
    expect(csvCell('@cmd')).toBe("'@cmd")
    expect(csvCell('\t=1')).toBe("'\t=1")
  })
})

describe('buildSeatingCsv（M10）', () => {
  it('×n 宾客连续 n 行重复名字；空位留空；BOM + CRLF；未安排宾客计入提示', () => {
    const tables = [table('t1', '1桌'), table('t2', '2桌')]
    const guests = [
      guest('张三', 2, 0, 't1'),
      guest('陈七', 1, 1, 't1'),
      guest('李四', 1, 0, 't2'),
      guest('王五', 1, 1, 't2'),
      guest('钱七', 1, 2, 't2'),
      guest('赵六', 1, 0, null),
    ]
    const r = buildSeatingCsv({ tables, guests, seatsPerTable: 3 })
    expect(r.content.startsWith('\uFEFF')).toBe(true)
    expect(r.content.endsWith('\r\n')).toBe(true)
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines).toEqual([
      '序号,1桌,2桌',
      '1,张三,李四',
      '2,张三,王五',
      '3,陈七,钱七',
    ])
    expect(r.rows).toBe(3)
    expect(r.assignedHeads).toBe(6)
    expect(r.unassignedHeads).toBe(1)
    expect(r.unassignedGuests).toBe(1)
    expect(r.extraRows).toBe(0)
  })

  it('超员桌延长行数导出全部宾客，不截断；其余桌留空（§13 决策）', () => {
    const tables = [table('t1', '主桌')]
    const guests = [
      guest('甲', 1, 0, 't1'),
      guest('乙', 1, 1, 't1'),
      guest('丙', 1, 2, 't1'),
    ]
    const r = buildSeatingCsv({ tables, guests, seatsPerTable: 2 })
    expect(r.rows).toBe(3)
    expect(r.extraRows).toBe(1)
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines).toEqual(['序号,主桌', '1,甲', '2,乙', '3,丙'])
  })

  it('未坐满时序号行数仍为每桌上限，多余行留空', () => {
    const r = buildSeatingCsv({
      tables: [table('t1', '1桌')],
      guests: [guest('甲', 1, 0, 't1')],
      seatsPerTable: 4,
    })
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines).toEqual(['序号,1桌', '1,甲', '2,', '3,', '4,'])
    expect(r.rows).toBe(4)
  })

  it('悬空 tableId 的宾客不进列、计入未安排（与 store 外键兜底口径一致）', () => {
    const r = buildSeatingCsv({
      tables: [table('t1', '1桌')],
      guests: [guest('甲', 1, 0, 't1'), guest('乙', 2, 0, 't_gone')],
      seatsPerTable: 2,
    })
    expect(r.assignedHeads).toBe(1)
    expect(r.unassignedHeads).toBe(2)
    expect(r.unassignedGuests).toBe(1)
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines).toEqual(['序号,1桌', '1,甲', '2,'])
  })

  it('桌名含逗号/引号时表头正确转义', () => {
    const r = buildSeatingCsv({
      tables: [table('t1', '主,桌')],
      guests: [],
      seatsPerTable: 1,
    })
    expect(r.content).toContain('"主,桌"')
  })

  it('无桌位时输出表头与 1 行序号（行数取各桌生效上限与人数的最大值）', () => {
    const r = buildSeatingCsv({ tables: [], guests: [], seatsPerTable: 10 })
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines[0]).toBe('序号')
    expect(lines).toHaveLength(2)
  })

  it('独立上限低于全局时行数按较低值缩短', () => {
    const tables = [
      { id: 't1', name: '1桌', seatLimit: 4 },
      { id: 't2', name: '2桌', seatLimit: 5 },
    ]
    const r = buildSeatingCsv({
      tables,
      guests: [guest('甲', 1, 0, 't2')],
      seatsPerTable: 10,
    })
    expect(r.rows).toBe(5)
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines[0]).toBe('序号,1桌,2桌')
    expect(lines[1]).toBe('1,,甲')
    expect(lines).toHaveLength(6)
  })

  it('独立上限桌（C4）：行数按最大生效上限延长，其余桌留空', () => {
    const tables = [
      { id: 't1', name: '主桌', seatLimit: 12 },
      { id: 't2', name: '2桌', seatLimit: null },
    ]
    const guests = [
      guest('甲', 1, 0, 't1'),
      guest('乙', 1, 1, 't2'),
    ]
    const r = buildSeatingCsv({ tables, guests, seatsPerTable: 10 })
    expect(r.rows).toBe(12)
    const lines = r.content.slice(1).split('\r\n').filter((l) => l !== '')
    expect(lines[0]).toBe('序号,主桌,2桌')
    expect(lines[1]).toBe('1,甲,乙')
    expect(lines[2]).toBe('2,,') // t2 上限 10 但只有 1 位 ×1 宾客 → 第 2 行留空
    expect(lines[12]).toBe('12,,')
    expect(lines).toHaveLength(13)
  })
})
