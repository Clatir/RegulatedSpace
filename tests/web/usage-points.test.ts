import { expect, it } from 'vitest'
import type { ScanSummary } from '@shared/api'
import { usagePoints, worthChart } from '../../src/renderer/features/scan/UsageChart'

const DAY = 24 * 60 * 60_000
const noon = new Date(2026, 2, 1, 12).getTime()
const scan = (at: number, used: number) => ({ finishedAt: at, balance: { usedByWindows: used } }) as ScanSummary

it('joins the days of the program with the kept scans, one point a day, the last of it', () => {
  const p = usagePoints([{ at: noon, used: 10, total: 99 }, { at: noon + 2 * DAY, used: 30, total: 99 }], [scan(noon + 2 * DAY + 5, 31), scan(noon - DAY, 5)])
  expect(p).toEqual([{ at: noon - DAY, used: 5 }, { at: noon, used: 10 }, { at: noon + 2 * DAY + 5, used: 31 }])
})
it('one day is not a line', () => {
  expect(worthChart([{ at: noon }])).toBe(false)
  expect(worthChart([{ at: noon }, { at: noon + DAY }])).toBe(true)
})
