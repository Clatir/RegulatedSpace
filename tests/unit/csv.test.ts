import { describe, expect, it } from 'vitest'
import { csvDate, toCsv } from '@shared/csv'

describe('a list as CSV', () => {
  it('keeps quotes, semicolons and line ends inside one cell', () => {
    expect(toCsv(['Nazwa', 'Bajty'], [['a;b "c"\nd', 12], ['zażółć', 0]])).toBe('\ufeffNazwa;Bajty\r\n"a;b ""c""\nd";12\r\nzażółć;0\r\n')
  })
  it('a name that looks like a formula stays a text; a number stays a number', () => {
    expect(toCsv(['x'], [['=HYPERLINK("http://a")'], ['+1'], ['-1'], ['@x'], [-5]]).split('\r\n').slice(1, 6)).toEqual([`"'=HYPERLINK(""http://a"")"`, `"'+1"`, `"'-1"`, `"'@x"`, '-5'])
  })
  it('an unknown date is empty', () => {
    expect(csvDate(0)).toBe('')
    expect(csvDate(new Date(2026, 0, 5, 7, 9).getTime())).toBe('2026-01-05 07:09')
  })
})
