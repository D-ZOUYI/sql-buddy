import type { SqlQuestion } from '../types'
import type { DemoRow, DemoStep, DemoTable, QueryDemoResult } from './types'

type SampleTable = SqlQuestion['schema'][number]
const unavailable: QueryDemoResult = { kind: 'unavailable' }

const getTable = (question: SqlQuestion, name: string, required: readonly string[]): SampleTable | null => {
  const tables = question.schema.filter(table => table.name === name)
  if (tables.length !== 1) return null
  const table = tables[0]
  if (!Array.isArray(table.columns) || !Array.isArray(table.sampleRows)
    || !table.columns.every(column => typeof column === 'string')
    || new Set(table.columns).size !== table.columns.length
    || !required.every(column => table.columns.includes(column))
    || !table.sampleRows.every(row => Array.isArray(row) && row.length === table.columns.length && row.every(value => typeof value === 'string'))) return null
  return table
}

const tableView = (table: SampleTable, label = table.name, rows = table.sampleRows): DemoTable => ({
  label, columns: [...table.columns], rows: rows.map(cells => ({ cells: [...cells] })),
})

const ready = (questionId: string, steps: readonly DemoStep[]): QueryDemoResult => ({ kind: 'ready', demo: { questionId, steps } })

const filtering = (question: SqlQuestion): QueryDemoResult => {
  const employees = getTable(question, 'employees', ['employee_name', 'salary'])
  if (!employees) return unavailable
  const salary = employees.columns.indexOf('salary')
  const name = employees.columns.indexOf('employee_name')
  if (!employees.sampleRows.every(row => /^-?\d+(?:\.\d+)?$/.test(row[salary]) && Number.isFinite(Number(row[salary])))) return unavailable
  const decisions: DemoRow[] = employees.sampleRows.map(row => {
    const kept = Number(row[salary]) > 8000
    return { cells: [...row], kind: kept ? 'kept' : 'removed', note: kept ? `${row[salary]} > 8000，保留` : `${row[salary]} ≤ 8000，排除` }
  })
  return ready(question.id, [
    { clause: 'FROM', title: '读取员工记录', description: 'FROM employees：先看员工表里的每一行。', tables: [tableView(employees)] },
    { clause: 'WHERE', title: '筛选符合条件的员工', description: 'WHERE salary > 8000：逐行检查薪资，只保留超过 8000 的员工。被排除的行留在这里，方便对照。', tables: [{ label: '薪资筛选过程', columns: [...employees.columns], rows: decisions }] },
    { clause: 'SELECT', title: '只输出员工姓名', description: 'SELECT employee_name：筛选完成后，只展示需要的姓名列。', tables: [{ label: '查询结果', columns: ['employee_name'], rows: employees.sampleRows.filter(row => Number(row[salary]) > 8000).map(row => ({ cells: [row[name]] })) }] },
  ])
}

const grouping = (question: SqlQuestion): QueryDemoResult => {
  const employees = getTable(question, 'employees', ['id', 'department_id', 'employee_name'])
  if (!employees) return unavailable
  const department = employees.columns.indexOf('department_id')
  const groups = new Map<string, string[][]>()
  for (const row of employees.sampleRows) {
    const members = groups.get(row[department]) ?? []
    members.push(row)
    groups.set(row[department], members)
  }
  return ready(question.id, [
    { clause: 'FROM', title: '读取员工记录', description: 'FROM employees：每行代表一位员工。', tables: [tableView(employees)] },
    { clause: 'GROUP BY', title: '把同部门员工放在一组', description: 'GROUP BY department_id：部门编号相同的员工归为一组，每组单独计算人数。', tables: [...groups].map(([id, members]) => tableView(employees, `部门 ${id} · ${members.length} 位员工`, members)) },
    { clause: 'SELECT', title: '输出每个部门的人数', description: 'SELECT department_id, COUNT(*)：每组输出一行；COUNT(*) 统计的是这一组的行数。', tables: [{ label: '查询结果', columns: ['department_id', 'COUNT(*)'], rows: [...groups].map(([id, members]) => ({ cells: [id, String(members.length)] })) }] },
  ])
}

const joining = (question: SqlQuestion): QueryDemoResult => {
  const customers = getTable(question, 'customers', ['id', 'name'])
  const orders = getTable(question, 'orders', ['id', 'customer_id', 'amount'])
  if (!customers || !orders) return unavailable
  const customerId = customers.columns.indexOf('id')
  const customerName = customers.columns.indexOf('name')
  const orderId = orders.columns.indexOf('id')
  const orderCustomer = orders.columns.indexOf('customer_id')
  const amount = orders.columns.indexOf('amount')
  const pairs = customers.sampleRows.flatMap(customer => orders.sampleRows
    .filter(order => customer[customerId] !== 'NULL' && order[orderCustomer] !== 'NULL' && customer[customerId] === order[orderCustomer])
    .map(order => ({ customer, order })))
  return ready(question.id, [
    { clause: 'FROM', title: '先看客户表和订单表', description: '客户姓名在 customers，订单金额在 orders。共同的客户编号让两张表能够关联。', tables: [tableView(customers), tableView(orders)] },
    { clause: 'JOIN', title: '把同一客户的记录配对', description: 'JOIN orders ON customers.id = orders.customer_id：编号相等才配成一行，NULL 不与 NULL 配对。JOIN 不保留没有匹配记录的行；同一客户的多笔订单各占一行。', tables: [{
      label: '客户与订单配对', columns: [...customers.columns.map(column => `customers.${column}`), ...orders.columns.map(column => `orders.${column}`)],
      rows: pairs.map(({ customer, order }) => ({ cells: [...customer, ...order], kind: 'matched', note: `客户 ${customer[customerId]} ↔ 订单 ${order[orderId]}，配对成功` })),
    }] },
    { clause: 'SELECT', title: '输出客户姓名和订单金额', description: 'SELECT customers.name, orders.amount：从每一对记录中取出姓名和金额，得到查询结果。', tables: [{ label: '查询结果', columns: ['customers.name', 'orders.amount'], rows: pairs.map(({ customer, order }) => ({ cells: [customer[customerName], order[amount]] })) }] },
  ])
}

export const buildQueryDemo = (question: SqlQuestion): QueryDemoResult => {
  switch (question.id) {
    case 'filter-1': return filtering(question)
    case 'group-1': return grouping(question)
    case 'join-1': return joining(question)
    default: return { kind: 'unsupported' }
  }
}
