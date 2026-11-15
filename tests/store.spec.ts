import { beforeEach, describe, expect, it } from 'vitest'
import {
  HISTORY_MAX,
  TABLE_COUNT_MAX,
  createSeatingStore,
  type SeatingStore,
} from '../src/stores/seating'
import { toast } from '../src/composables/useToast'

function mockStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length(): number {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  } as Storage
}

function makeStore(storage: Storage | null = mockStorage()): SeatingStore {
  return createSeatingStore({ storage, registerLifecycle: false })
}

let store: SeatingStore

beforeEach(() => {
  store = makeStore()
})

/** 快速造宾客（默认未安排），返回 id 列表 */
function add(names: string[], multiplier: 1 | 2 | 3 = 1): string[] {
  return names.map((n) => {
    store.addGuest(n)
    const g = store.guests.value[store.guests.value.length - 1]
    for (let i = 1; i < multiplier; i++) store.cycleMultiplier(g.id)
    return g.id
  })
}

describe('初始状态', () => {
  it('默认 10 桌 × 10 人，桌名 1桌..10桌，无撤销历史', () => {
    expect(store.tables.value).toHaveLength(10)
    expect(store.tables.value.map((t) => t.name)).toEqual(
      Array.from({ length: 10 }, (_, i) => `${i + 1}桌`),
    )
    expect(store.settings.value).toEqual({ tableCount: 10, seatsPerTable: 10 })
    expect(store.totalHeadcount.value).toBe(0)
    expect(store.canUndo.value).toBe(false)
    expect(store.canRedo.value).toBe(false)
  })

  it('注入已有存档启动时载入数据，且不产生撤销历史', () => {
    const storage = mockStorage()
    const first = makeStore(storage)
    first.addGuest('张三')
    first.saveNow()
    const second = makeStore(storage)
    expect(second.guests.value).toHaveLength(1)
    expect(second.canUndo.value).toBe(false)
  })
})

describe('宾客管理', () => {
  it('添加/改名/倍数循环/删除', () => {
    const [id] = add(['张三'])
    expect(store.guests.value[0].multiplier).toBe(1)
    store.cycleMultiplier(id)
    store.cycleMultiplier(id)
    expect(store.guests.value[0].multiplier).toBe(3)
    store.cycleMultiplier(id)
    expect(store.guests.value[0].multiplier).toBe(1)
    expect(store.renameGuest(id, '  李四  ')).toBe(true)
    expect(store.guests.value[0].name).toBe('李四')
    store.removeGuest(id)
    expect(store.guests.value).toHaveLength(0)
  })

  it('空名添加被忽略；同名改名与空名改名返回 false 且不入撤销栈', () => {
    const [id] = add(['张三'])
    store.addGuest('   ')
    expect(store.guests.value).toHaveLength(1)
    const undoDepthBefore = store.canUndo.value
    expect(store.renameGuest(id, '张三')).toBe(false)
    expect(store.renameGuest(id, '')).toBe(false)
    expect(store.canUndo.value).toBe(undoDepthBefore)
  })
})

describe('容量拦截（M7）', () => {
  it('跨桌超员拒绝且不改动状态；同桌移动放行', () => {
    store.applySettings({ tableCount: 2, seatsPerTable: 4 })
    const t1 = store.tables.value[0].id
    const t2 = store.tables.value[1].id
    const [a, b, c] = add(['甲', '乙', '丙'])
    store.moveGuest(a, t1)
    store.cycleMultiplier(a) // ×1→×2
    store.cycleMultiplier(a) // ×2→×3
    store.moveGuest(b, t1) // 3+1=4 满
    expect(store.tableHeadcount(t1)).toBe(4)
    expect(store.canSeat(c, t1)).toBe(false)
    expect(store.moveGuest(c, t1)).toBe(false)
    expect(store.tableHeadcount(t1)).toBe(4)
    expect(store.unassignedGuests.value.map((g) => g.id)).toEqual([c])
    expect(store.canSeat(a, t1)).toBe(true) // 同桌
    expect(store.canSeat(c, t2)).toBe(true)
    expect(t2).toBeTruthy()
  })
})

describe('moveGuest 语义', () => {
  it('桌内插入指定位置：先剔除再插入', () => {
    store.applySettings({ tableCount: 1 })
    const t1 = store.tables.value[0].id
    const [a, b, c] = add(['甲', '乙', '丙'])
    store.moveGuest(a, t1)
    store.moveGuest(b, t1)
    store.moveGuest(c, t1)
    store.moveGuest(a, t1, 1) // rest=[乙,丙] → 插到 1 → 乙,甲,丙
    expect(store.guestsOf(t1).map((g) => g.name)).toEqual(['乙', '甲', '丙'])
  })

  it('跨桌移动后原桌 order 压缩为 0..n-1', () => {
    store.applySettings({ tableCount: 2 })
    const [t1, t2] = store.tables.value.map((t) => t.id)
    const [a, b, c] = add(['甲', '乙', '丙'])
    store.moveGuest(a, t1)
    store.moveGuest(b, t1)
    store.moveGuest(c, t1)
    store.moveGuest(a, t2)
    expect(store.guestsOf(t1).map((g) => g.name)).toEqual(['乙', '丙'])
    expect(store.guestsOf(t1).map((g) => g.order)).toEqual([0, 1])
  })
})

describe('设置变更迁移（§7.2）', () => {
  it('减桌：被移除桌上的宾客全部退回名单，绝不静默丢弃', () => {
    store.applySettings({ tableCount: 3 })
    const t3 = store.tables.value[2].id
    const [a, b] = add(['甲', '乙'])
    store.moveGuest(a, t3)
    store.moveGuest(b, t3)
    store.applySettings({ tableCount: 2 })
    expect(store.tables.value).toHaveLength(2)
    expect(store.settings.value.tableCount).toBe(2)
    expect(store.unassignedGuests.value.map((g) => g.name).sort()).toEqual(['乙', '甲'])
    expect(store.totalHeadcount.value).toBe(2)
  })

  it('调小每桌人数：超员桌保留现状不驱逐（标红由 UI 处理）', () => {
    store.applySettings({ tableCount: 1, seatsPerTable: 10 })
    const t1 = store.tables.value[0].id
    const [a, b] = add(['甲', '乙'], 3)
    store.moveGuest(a, t1)
    store.moveGuest(b, t1)
    store.applySettings({ seatsPerTable: 2 })
    expect(store.tableHeadcount(t1)).toBe(6)
    expect(store.guestsOf(t1)).toHaveLength(2)
    expect(store.totalSeats.value).toBe(2)
  })

  it('sanitize：非法值回退当前值而非最小值，越界钳位', () => {
    store.applySettings({ tableCount: 8 })
    store.applySettings({ tableCount: 0 })
    expect(store.tables.value).toHaveLength(1)
    store.applySettings({ tableCount: 99 })
    expect(store.tables.value).toHaveLength(TABLE_COUNT_MAX)
    store.applySettings({ tableCount: '' as unknown as number })
    expect(store.tables.value).toHaveLength(TABLE_COUNT_MAX)
    store.applySettings({ tableCount: Number.NaN })
    expect(store.tables.value).toHaveLength(TABLE_COUNT_MAX)
    store.applySettings({ tableCount: 5.7 })
    expect(store.tables.value).toHaveLength(6)
  })
})

describe('单桌独立上限（C4，v1.1）', () => {
  it('独立上限生效：高于全局可多坐，低于全局提前拦截', () => {
    store.applySettings({ tableCount: 2, seatsPerTable: 4 })
    const [t1, t2] = store.tables.value.map((t) => t.id)
    const [a, b] = add(['甲', '乙'])
    // 主桌独立上限 6（高于全局 4）
    expect(store.setTableSeatLimit(t1, 6)).toBe(true)
    store.moveGuest(a, t1)
    store.cycleMultiplier(a)
    store.cycleMultiplier(a) // 甲×3
    store.moveGuest(b, t1) // 3+1=4 ≤ 6 → 全局会拦，独立上限放行
    expect(store.tableHeadcount(t1)).toBe(4)
    // t2 跟随全局 4：甲×3 已在 t1，b 已占……改测：新宾客进 t2 到 4 满后再进被拒
    const [c, d] = add(['丙', '丁'])
    store.moveGuest(c, t2)
    store.moveGuest(d, t2)
    store.moveGuest(d, t2) // 已在 t2，同桌放行
    store.applySettings({ tableCount: 2 }) // 无操作刷新
    expect(store.setTableSeatLimit(t2, 2)).toBe(true) // 独立上限降到 2（< 现 2 人）→ 满不超
    const [e] = add(['戊'])
    expect(store.canSeat(e, t2)).toBe(false)
    expect(store.moveGuest(e, t2)).toBe(false)
    // 总座位 = Σ生效上限：6 + 2 = 8
    expect(store.totalSeats.value).toBe(8)
    expect(store.customLimitCount.value).toBe(2)
  })

  it('setTableSeatLimit 钳位 1–20、恢复全局、可撤销；no-op 不入栈（undo 证明）', () => {
    store.applySettings({ tableCount: 1, seatsPerTable: 10 })
    const t1 = store.tables.value[0].id
    expect(store.setTableSeatLimit(t1, 99)).toBe(true)
    expect(store.tableSeatLimit(t1)).toBe(20)
    expect(store.setTableSeatLimit(t1, 0)).toBe(true)
    expect(store.tableSeatLimit(t1)).toBe(1)
    expect(store.setTableSeatLimit(t1, 12)).toBe(true)
    // no-op：相同值不入撤销栈——undo 撤的是"设 12"，回退到上一步的 1（而非全局 10）；redo 恢复 12
    expect(store.setTableSeatLimit(t1, 12)).toBe(false)
    expect(store.undo()).toBe(true)
    expect(store.tableSeatLimit(t1)).toBe(1)
    expect(store.redo()).toBe(true)
    expect(store.tableSeatLimit(t1)).toBe(12)
    expect(store.setTableSeatLimit(t1, null)).toBe(true)
    expect(store.tableSeatLimit(t1)).toBe(store.settings.value.seatsPerTable)
    store.undo()
    expect(store.tableSeatLimit(t1)).toBe(12) // 撤销"恢复全局"
  })

  it('调整全局不影响独立上限的桌；applySettings 后独立上限保留', () => {
    store.applySettings({ tableCount: 2, seatsPerTable: 10 })
    const t1 = store.tables.value[0].id
    store.setTableSeatLimit(t1, 15)
    store.applySettings({ seatsPerTable: 6 })
    expect(store.tableSeatLimit(t1)).toBe(15)
    expect(store.tableSeatLimit(store.tables.value[1].id)).toBe(6)
    expect(store.customLimitCount.value).toBe(1)
  })

  it('autoBalance 按独立上限分配容量', () => {
    store.applySettings({ tableCount: 2, seatsPerTable: 3 })
    const t1 = store.tables.value[0].id
    store.setTableSeatLimit(t1, 6) // 主桌 6、副桌 3
    add(['甲', '乙', '丙'], 3) // 3 家 ×3 = 9 人
    const r = store.autoBalance()
    expect(r.placedHeads).toBe(9)
    expect(r.leftoverGuests).toBe(0)
    expect(store.tableHeadcount(t1)).toBe(6) // 主桌装 2 家
  })
})

describe('存档 v2 迁移（C4）', () => {
  it('v1 存档导入后 seatLimit 规范化为 null；再次导出为 v2', () => {
    const storage = mockStorage()
    const s1 = makeStore(storage)
    const payload = {
      schemaVersion: 1,
      settings: { tableCount: 2, seatsPerTable: 8 },
      tables: [{ id: 't1', name: '主桌' }],
      guests: [{ id: 'g1', name: '张三', multiplier: 1, tableId: 't1', order: 0 }],
    }
    expect(s1.validateArchive(payload).ok).toBe(true)
    s1.applyArchive(payload)
    expect(s1.tables.value[0].seatLimit).toBeNull()
    s1.saveNow()
    const s2 = makeStore(storage)
    expect(s2.tables.value[0].seatLimit).toBeNull()
    expect(JSON.parse(s2.serialize()).schemaVersion).toBe(2)
  })

  it('v2 存档 seatLimit 钳位 1–20；非法 seatLimit 整体拒绝；v2 通过 validateArchive 正例', () => {
    const base = {
      schemaVersion: 2,
      settings: { tableCount: 2, seatsPerTable: 8 },
      guests: [],
    }
    // v2 正例必须走 validateArchive（防 SUPPORTED 版本表误删 2 时测试仍全绿）
    const v2ok = {
      ...base,
      tables: [{ id: 't1', name: '主桌', seatLimit: 12 }],
    }
    expect(store.validateArchive(v2ok).ok).toBe(true)
    store.applyArchive({
      ...base,
      tables: [
        { id: 't1', name: '主桌', seatLimit: 99 },
        { id: 't2', name: '2桌', seatLimit: null },
      ],
    })
    expect(store.tableSeatLimit(store.tables.value[0].id)).toBe(20)
    expect(store.tables.value[1].seatLimit).toBeNull()
    expect(store.validateArchive({ ...base, tables: [{ id: 't1', name: 'x', seatLimit: 'abc' }] }).ok).toBe(false)
  })

  it('独立上限持久化 roundtrip + no-op 不入撤销栈 + 减桌再增桌保留语义', () => {
    const storage = mockStorage()
    const s1 = makeStore(storage)
    s1.applySettings({ tableCount: 3, seatsPerTable: 10 })
    const t1 = s1.tables.value[0].id
    const t3 = s1.tables.value[2].id
    s1.setTableSeatLimit(t1, 12)
    // no-op：相同值不入撤销栈
    const undoBefore = s1.canUndo.value
    expect(s1.setTableSeatLimit(t1, 12)).toBe(false)
    expect(s1.canUndo.value).toBe(undoBefore)
    s1.saveNow()
    // roundtrip：新实例恢复独立上限
    const s2 = makeStore(storage)
    expect(s2.tableSeatLimit(s2.tables.value[0].id)).toBe(12)
    // 减桌：t3 被移除；增桌回来是新桌（null）；undo 恢复被移除桌的独立上限
    s2.setTableSeatLimit(t3, 8)
    s2.applySettings({ tableCount: 2 })
    expect(s2.tables.value).toHaveLength(2)
    s2.applySettings({ tableCount: 3 })
    expect(s2.tables.value[2].seatLimit).toBeNull()
    expect(s2.tableSeatLimit(s2.tables.value[0].id)).toBe(12) // 保留桌的独立上限保留
    expect(s2.undo()).toBe(true) // 撤销增桌 → 回到 2 桌
    expect(s2.undo()).toBe(true) // 撤销减桌 → 原 t3 回来
    expect(s2.tables.value[2].seatLimit).toBe(8) // 独立上限随快照恢复
  })
})

describe('存档校验 validateArchive', () => {
  const valid = {
    schemaVersion: 1,
    settings: { tableCount: 2, seatsPerTable: 8 },
    tables: [{ id: 't1', name: '主桌' }],
    guests: [{ id: 'g1', name: '张三', multiplier: 9, tableId: 't1', order: 0 }],
  }

  it('合法存档通过并给出摘要（倍数按钳位后的值统计）；v1/v2 均接受', () => {
    const r = store.validateArchive(valid)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.summary).toContain('约 3 人')
    // v1（无 seatLimit 字段的旧存档）仍然可导入
    const v1: { schemaVersion: number; settings: unknown; tables: unknown; guests: unknown } = {
      ...valid,
      schemaVersion: 1,
      tables: valid.tables.map((t) => ({ id: t.id, name: t.name })),
    }
    expect(store.validateArchive(v1).ok).toBe(true)
  })

  it('整体拒绝：非对象/数组/版本不符/settings 非法/缺数组/条目畸形', () => {
    expect(store.validateArchive(null).ok).toBe(false)
    expect(store.validateArchive('x').ok).toBe(false)
    expect(store.validateArchive([]).ok).toBe(false)
    // 版本 3 不支持（当前支持 1/2）
    expect(store.validateArchive({ ...valid, schemaVersion: 3 }).ok).toBe(false)
    expect(store.validateArchive({ ...valid, schemaVersion: 0 }).ok).toBe(false)
    expect(
      store.validateArchive({ ...valid, settings: { tableCount: '2', seatsPerTable: 8 } }).ok,
    ).toBe(false)
    expect(
      store.validateArchive({ ...valid, settings: { tableCount: 0, seatsPerTable: 8 } }).ok,
    ).toBe(false)
    const { tables, ...noTables } = valid
    void tables
    expect(store.validateArchive(noTables).ok).toBe(false)
    expect(store.validateArchive({ ...valid, tables: [null] }).ok).toBe(false)
    expect(store.validateArchive({ ...valid, guests: [42] }).ok).toBe(false)
  })
})

describe('applyArchive 规范化', () => {
  it('倍数钳位 1–3、悬空 tableId 置 null、order 压缩、重复 id 重新生成', () => {
    const payload = {
      schemaVersion: 1,
      settings: { tableCount: 2, seatsPerTable: 10 },
      tables: [
        { id: 't1', name: '  主桌  ' },
        { id: 't1', name: '重复id桌' },
      ],
      guests: [
        { id: 'g1', name: '张三', multiplier: 99, tableId: 't1', order: 5 },
        { id: 'g1', name: '李四', multiplier: 0, tableId: 't_gone', order: -3 },
        { id: 'g2', name: '   ', multiplier: 2, tableId: 't1', order: 2 },
      ],
    }
    store.applyArchive(payload)
    expect(store.tables.value.map((t) => t.name)).toEqual(['主桌', '重复id桌'])
    const g = store.guests.value
    expect(new Set(g.map((x) => x.id)).size).toBe(3) // 重复 id 已重新生成
    const zhang = g.find((x) => x.name === '张三')!
    expect(zhang.multiplier).toBe(3)
    expect(zhang.tableId).toBe(store.tables.value[0].id)
    const li = g.find((x) => x.name === '李四')!
    expect(li.multiplier).toBe(1)
    expect(li.tableId).toBeNull()
    expect(store.unassignedGuests.value.map((x) => x.name)).toContain('李四')
    const unnamed = g.find((x) => x.name === '未命名')!
    expect(unnamed.order).toBe(0) // 桌内按原 order 升序压缩：2 排在前
    expect(zhang.order).toBe(1)
    expect(store.settings.value.tableCount).toBe(2)
  })

  it('桌数超过 50：多余桌的宾客退回名单；空 tables 回退 1 张默认桌', () => {
    const tables = Array.from({ length: 52 }, (_, i) => ({ id: `t${i}`, name: `${i + 1}桌` }))
    const payload = {
      schemaVersion: 1,
      settings: { tableCount: 52, seatsPerTable: 2 },
      tables,
      guests: [
        { id: 'g1', name: '甲', multiplier: 1, tableId: 't49', order: 0 },
        { id: 'g2', name: '乙', multiplier: 1, tableId: 't51', order: 0 },
      ],
    }
    store.applyArchive(payload)
    expect(store.tables.value).toHaveLength(50)
    expect(store.unassignedGuests.value.map((g) => g.name)).toEqual(['乙'])

    store.applyArchive({
      schemaVersion: 1,
      settings: { tableCount: 1, seatsPerTable: 1 },
      tables: [],
      guests: [{ id: 'g1', name: '甲', multiplier: 1, tableId: 'tx', order: 0 }],
    })
    expect(store.tables.value).toHaveLength(1)
    expect(store.unassignedGuests.value).toHaveLength(1)
  })

  it('导入可撤销：undo 恢复导入前状态', () => {
    const [id] = add(['张三'])
    store.applyArchive({
      schemaVersion: 1,
      settings: { tableCount: 2, seatsPerTable: 10 },
      tables: [{ id: 't1', name: '主桌' }],
      guests: [{ id: 'g9', name: '李四', multiplier: 1, tableId: null, order: 0 }],
    })
    expect(store.guests.value).toHaveLength(1)
    expect(store.canUndo.value).toBe(true)
    expect(store.undo()).toBe(true)
    expect(store.guests.value.map((g) => g.id)).toEqual([id])
  })
})

describe('一键均分 autoBalance（C1）', () => {
  it('大家庭优先、找剩余容量最大的桌；全员安排', () => {
    store.applySettings({ tableCount: 4, seatsPerTable: 5 })
    const ids = [...add(['甲', '乙', '丙'], 3), ...add(['丁'], 2), ...add(['戊'], 1)]
    const r = store.autoBalance()
    expect(r.placedGuests).toBe(5)
    expect(r.placedHeads).toBe(12)
    expect(r.leftoverGuests).toBe(0)
    for (const id of ids) {
      const g = store.guests.value.find((x) => x.id === id)!
      expect(g.tableId).not.toBeNull()
    }
    for (const t of store.tables.value) {
      expect(store.tableHeadcount(t.id)).toBeLessThanOrEqual(5)
    }
    expect(store.assignedHeadcount.value).toBe(12)
  })

  it('座位不足时剩余宾客留在名单并计数，绝不丢人', () => {
    store.applySettings({ tableCount: 2, seatsPerTable: 3 })
    const ids = [...add(['甲', '乙'], 3), ...add(['丙'], 1)]
    const r = store.autoBalance()
    expect(r.placedGuests).toBe(2)
    expect(r.leftoverGuests).toBe(1)
    expect(r.leftoverHeads).toBe(1)
    const left = store.guests.value.find((g) => g.id === ids[2])!
    expect(left.tableId).toBeNull()
  })

  it('无空位时全员留名单（真实造宾客验证，复审 P3）', () => {
    store.applySettings({ tableCount: 1, seatsPerTable: 2 })
    const ids = add(['甲'], 3)
    const r = store.autoBalance()
    expect(r.placedGuests).toBe(0)
    expect(r.leftoverGuests).toBe(1)
    expect(r.leftoverHeads).toBe(3)
    expect(store.guests.value.find((g) => g.id === ids[0])?.tableId).toBeNull()
    expect(store.unassignedGuests.value).toHaveLength(1)
  })
})

describe('撤销/重做（C2）', () => {
  it('添加→撤销→重做', () => {
    add(['张三'])
    expect(store.canUndo.value).toBe(true)
    expect(store.undo()).toBe(true)
    expect(store.guests.value).toHaveLength(0)
    expect(store.canRedo.value).toBe(true)
    expect(store.redo()).toBe(true)
    expect(store.guests.value.map((g) => g.name)).toEqual(['张三'])
  })

  it('非法落点不产生历史；新变更清空重做栈', () => {
    const [a] = add(['甲'])
    expect(store.moveGuest(a, 't_not_exist')).toBe(false)
    expect(store.undo()).toBe(true) // 只有 add 一步
    expect(store.canUndo.value).toBe(false)
    add(['乙'])
    expect(store.canRedo.value).toBe(false)
    expect(store.guests.value.map((g) => g.name)).toEqual(['乙'])
  })

  it('autoBalance 整体只记一步撤销（一次 undo 撤掉全部分桌，而不是逐位回退）', () => {
    store.applySettings({ tableCount: 2 }) // 历史: [设置]
    add(['甲', '乙', '丙']) // 历史: [设置, 加甲, 加乙, 加丙]
    store.autoBalance() // 历史: [设置, 加甲, 加乙, 加丙, 均分]
    expect(store.undo()).toBe(true)
    expect(store.unassignedGuests.value).toHaveLength(3)
    expect(store.undo()).toBe(true) // 回到"加丙之前"
    expect(store.guests.value).toHaveLength(2)
    expect(store.canUndo.value).toBe(true)
  })

  it('resetAll 可撤销；桌名重命名可撤销', () => {
    add(['张三'])
    store.resetAll()
    expect(store.guests.value).toHaveLength(0)
    store.undo()
    expect(store.guests.value.map((g) => g.name)).toEqual(['张三'])

    const t1 = store.tables.value[0].id
    store.renameTable(t1, '主桌')
    store.undo()
    expect(store.tables.value[0].name).toBe('1桌')
  })

  it('历史上限 HISTORY_MAX：超出后最旧的被丢弃', () => {
    for (let i = 0; i < HISTORY_MAX + 5; i++) store.addGuest(`客${i}`)
    let undos = 0
    while (store.undo()) undos++
    expect(undos).toBe(HISTORY_MAX)
    expect(store.guests.value).toHaveLength(5)
  })

  it('撤销后自动落盘：重建 store 能恢复撤销后的状态', () => {
    const storage = mockStorage()
    const s1 = makeStore(storage)
    s1.addGuest('张三')
    s1.saveNow()
    s1.undo()
    s1.saveNow()
    const s2 = makeStore(storage)
    expect(s2.guests.value).toHaveLength(0)
  })
})

describe('持久化', () => {
  it('saveNow → 新实例恢复全部数据', () => {
    const storage = mockStorage()
    const s1 = makeStore(storage)
    s1.applySettings({ tableCount: 3, seatsPerTable: 8 })
    s1.renameTable(s1.tables.value[0].id, '主桌')
    s1.addGuest('张三')
    s1.moveGuest(s1.guests.value[0].id, s1.tables.value[1].id)
    s1.saveNow()
    const s2 = makeStore(storage)
    expect(s2.settings.value).toEqual({ tableCount: 3, seatsPerTable: 8 })
    expect(s2.tables.value[0].name).toBe('主桌')
    expect(s2.guests.value[0].tableId).toBe(s2.tables.value[1].id)
  })

  it('存档损坏时回退默认状态，不抛异常', () => {
    const storage = mockStorage()
    storage.setItem('seating-chart:v1', '{ not json')
    const s = makeStore(storage)
    expect(s.tables.value).toHaveLength(10)
    expect(s.guests.value).toHaveLength(0)
  })

  it('存储写入失败：不抛异常并弹节流提示', () => {
    const storage = mockStorage()
    storage.setItem = () => {
      throw new Error('quota')
    }
    const s = makeStore(storage)
    s.saveNow()
    expect(toast.visible).toBe(true)
    expect(toast.message).toContain('本地自动保存失败')
  })
})
