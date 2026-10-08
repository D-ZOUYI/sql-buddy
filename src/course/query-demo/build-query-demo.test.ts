import { describe, expect, it } from 'vitest'
import { course, type SqlQuestion } from '../index'
import { buildQueryDemo } from './build-query-demo'

const question = (id: string): SqlQuestion => structuredClone(course.chapters.flatMap(chapter => chapter.questions).find(item => item.id === id)!)
const demoFor = (source: SqlQuestion) => {
  const result = buildQueryDemo(source)
  expect(result.kind).toBe('ready')
  if (result.kind !== 'ready') throw new Error('Expected a ready demo')
  return result.demo
}
const finalRows = (source: SqlQuestion) => demoFor(source).steps.at(-1)!.tables[0].rows.map(row => row.cells)

describe('query demo data', () => {
  it('shows WHERE decisions before projecting the selected names', () => {
    const demo = demoFor(question('filter-1'))
    expect(demo.questionId).toBe('filter-1')
    expect(demo.steps.map(step => step.clause)).toEqual(['FROM', 'WHERE', 'SELECT'])
    expect(demo.steps[0].tables[0].rows.map(row => row.cells)).toEqual([['林墨', '9200', '2'], ['周宁', '7600', '1'], ['许言', '10800', '2']])
    expect(demo.steps[1].tables[0].rows.map(row => row.kind)).toEqual(['kept', 'removed', 'kept'])
    expect(demo.steps[1].tables[0].rows[1].note).toContain('排除')
    expect(demo.steps[2].tables[0].columns).toEqual(['employee_name'])
    expect(demo.steps[2].tables[0].rows.map(row => row.cells)).toEqual([['林墨'], ['许言']])
  })

  it('uses the current sample values and excludes salary equal to 8000', () => {
    const source = question('filter-1')
    source.schema[0].sampleRows = [['新员工', '8000', '1'], ['另一位', '8001', '1']]
    expect(finalRows(source)).toEqual([['另一位']])
  })

  it('forms visible department groups with their original members', () => {
    const demo = demoFor(question('group-1'))
    expect(demo.steps.map(step => step.clause)).toEqual(['FROM', 'GROUP BY', 'SELECT'])
    expect(demo.steps[1].tables.map(table => table.label)).toEqual(['部门 10 · 2 位员工', '部门 20 · 1 位员工'])
    expect(demo.steps[1].tables[0].rows.map(row => row.cells)).toEqual([['1', '10', '沈月'], ['2', '10', '陈立']])
    expect(demo.steps[2].tables[0].columns).toEqual(['department_id', 'COUNT(*)'])
    expect(demo.steps[2].tables[0].rows.map(row => row.cells)).toEqual([['10', '2'], ['20', '1']])
  })

  it('groups by the field name rather than its column position', () => {
    const source = question('group-1')
    source.schema[0] = { name: 'employees', columns: ['employee_name', 'department_id', 'id'], sampleRows: [['甲', '30', '1'], ['乙', '30', '2'], ['丙', '40', '3']] }
    expect(finalRows(source)).toEqual([['30', '2'], ['40', '1']])
  })

  it('pairs JOIN rows by their customer key and projects name and amount', () => {
    const demo = demoFor(question('join-1'))
    expect(demo.steps.map(step => step.clause)).toEqual(['FROM', 'JOIN', 'SELECT'])
    expect(demo.steps[0].tables.map(table => table.label)).toEqual(['customers', 'orders'])
    expect(demo.steps[1].tables[0].columns).toEqual(['customers.id', 'customers.name', 'orders.id', 'orders.customer_id', 'orders.amount'])
    expect(demo.steps[1].tables[0].rows.map(row => row.cells)).toEqual([['1', '安然', 'O1', '1', '88'], ['2', '陆川', 'O2', '2', '120']])
    expect(demo.steps[1].tables[0].rows.every(row => row.kind === 'matched' && row.note?.includes('配对'))).toBe(true)
    expect(demo.steps[2].tables[0].columns).toEqual(['customers.name', 'orders.amount'])
    expect(demo.steps[2].tables[0].rows.map(row => row.cells)).toEqual([['安然', '88'], ['陆川', '120']])
  })

  it('keeps multiple matching orders but excludes unmatched INNER JOIN records', () => {
    const source = question('join-1')
    source.schema[1].sampleRows = [['O2', '2', '120'], ['O3', '1', '15'], ['O4', '3', '50'], ['O1', '1', '88']]
    expect(finalRows(source)).toEqual([['安然', '15'], ['安然', '88'], ['陆川', '120']])
  })

  it('does not pair two NULL customer keys in an equality JOIN', () => {
    const source = question('join-1')
    source.schema[0].sampleRows.push(['NULL', '无编号客户'])
    source.schema[1].sampleRows.push(['O3', 'NULL', '15'])
    expect(finalRows(source)).toEqual([['安然', '88'], ['陆川', '120']])
  })

  it.each(['filter-1', 'group-1', 'join-1'])('does not mutate or reuse %s sample arrays', id => {
    const source = question(id)
    const before = structuredClone(source)
    const demo = demoFor(source)
    expect(source).toEqual(before)
    expect(demo.steps[0].tables[0].columns).not.toBe(source.schema[0].columns)
    expect(demo.steps[0].tables[0].rows[0].cells).not.toBe(source.schema[0].sampleRows[0])
  })

  it.each(['filter-1', 'group-1', 'join-1'])('represents empty sample data for %s without invented results', id => {
    const source = question(id)
    for (const table of source.schema) table.sampleRows = []
    expect(finalRows(source)).toEqual([])
  })

  it('has no demo for other lessons or unknown IDs', () => {
    expect(buildQueryDemo(question('filter-2'))).toEqual({ kind: 'unsupported' })
    expect(buildQueryDemo({ ...question('filter-1'), id: 'not-a-question', schema: [] })).toEqual({ kind: 'unsupported' })
  })

  it.each([
    ['missing table', (source: SqlQuestion) => { source.schema = [] }],
    ['duplicate table', (source: SqlQuestion) => { source.schema.push(structuredClone(source.schema[0])) }],
    ['missing column', (source: SqlQuestion) => { source.schema[0].columns[1] = 'pay' }],
    ['duplicate column', (source: SqlQuestion) => { source.schema[0].columns[2] = 'salary' }],
    ['ragged row', (source: SqlQuestion) => { source.schema[0].sampleRows[0].pop() }],
    ['invalid salary', (source: SqlQuestion) => { source.schema[0].sampleRows[0][1] = 'unknown' }],
    ['empty salary', (source: SqlQuestion) => { source.schema[0].sampleRows[0][1] = '' }],
    ['infinite salary', (source: SqlQuestion) => { source.schema[0].sampleRows[0][1] = 'Infinity' }],
  ] as const)('fails closed for %s', (_name, change) => {
    const source = question('filter-1')
    change(source)
    expect(buildQueryDemo(source)).toEqual({ kind: 'unavailable' })
  })

  it('fails closed when either JOIN table is missing its key', () => {
    const source = question('join-1')
    source.schema[1].columns[1] = 'different_key'
    expect(buildQueryDemo(source)).toEqual({ kind: 'unavailable' })
  })
})
