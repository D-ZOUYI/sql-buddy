import type { CourseChapter, SqlQuestion } from '../types'

const practiceUrl = 'https://www.nowcoder.com/exam/oj?page=1&tab=SQL%E7%AF%87&topicId=240'

const questions: SqlQuestion[] = [
  {
    id: 'join-1', difficulty: 'easy', sourceReference: 'nowcoder-sql-7', title: '给订单补上客户姓名',
    prompt: '订单表只保存客户编号。请把每笔订单的金额和客户姓名一起展示。', objective: '掌握两表 INNER JOIN 的连接条件。',
    schema: [
      { name: 'customers', columns: ['id', 'name'], sampleRows: [['1', '安然'], ['2', '陆川']] },
      { name: 'orders', columns: ['id', 'customer_id', 'amount'], sampleRows: [['O1', '1', '88'], ['O2', '2', '120']] },
    ],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'customers-name', label: 'customers.name', kind: 'field' }, { id: 'orders-amount', label: 'orders.amount', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'customers-table', label: 'customers', kind: 'field' },
      { id: 'join-keyword', label: 'JOIN', kind: 'keyword', startsClause: 'join' }, { id: 'orders-table', label: 'orders', kind: 'field' }, { id: 'on-keyword', label: 'ON', kind: 'keyword' }, { id: 'customers-id', label: 'customers.id', kind: 'field' }, { id: 'equals', label: '=', kind: 'operator' }, { id: 'orders-customer-id', label: 'orders.customer_id', kind: 'field' },
      { id: 'left-join-keyword', label: 'LEFT JOIN', kind: 'keyword', distractor: true }, { id: 'orders-id', label: 'orders.id', kind: 'field', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'customers-name', 'orders-amount'] }, { kind: 'from', tokenIds: ['from-keyword', 'customers-table'] }, { kind: 'join', tokenIds: ['join-keyword', 'orders-table', 'on-keyword', 'customers-id', 'equals', 'orders-customer-id'] },
    ]], hints: ['两张表共同保存的是客户编号；用客户表主键和订单表外键连接。'],
    explanations: { select: 'SELECT 输出姓名和订单金额。', from: 'FROM 从客户表开始。', join: 'JOIN orders ON customers.id = orders.customer_id 把同一客户的记录配在一起。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'join-2', difficulty: 'medium', sourceReference: 'nowcoder-sql-8', title: '保留没有员工的部门',
    prompt: '部门清单不能漏项，即使该部门暂时没有员工，也要显示部门名和人数。', objective: '理解 LEFT JOIN 与 COUNT(关联表字段) 的组合。',
    schema: [
      { name: 'departments', columns: ['id', 'name'], sampleRows: [['10', '研发'], ['20', '设计'], ['30', '法务']] },
      { name: 'employees', columns: ['id', 'department_id'], sampleRows: [['1', '10'], ['2', '10'], ['3', '20']] },
    ],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'departments-name', label: 'departments.name', kind: 'field' },
      { id: 'count-employees-slot', label: 'COUNT(□)', kind: 'semantic', slots: [{ id: 'count-target', accepts: ['field'] }] }, { id: 'employees-id', label: 'employees.id', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'departments-table', label: 'departments', kind: 'field' },
      { id: 'left-join-keyword', label: 'LEFT JOIN', kind: 'keyword', startsClause: 'join' }, { id: 'employees-table', label: 'employees', kind: 'field' }, { id: 'on-keyword', label: 'ON', kind: 'keyword' }, { id: 'departments-id', label: 'departments.id', kind: 'field' }, { id: 'equals', label: '=', kind: 'operator' }, { id: 'employees-department-id', label: 'employees.department_id', kind: 'field' },
      { id: 'group-by-keyword', label: 'GROUP BY', kind: 'keyword', startsClause: 'groupBy' },
      { id: 'join-keyword', label: 'JOIN', kind: 'keyword', startsClause: 'join', distractor: true }, { id: 'count-star-slot', label: 'COUNT(*)', kind: 'semantic', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'departments-name', 'count-employees-slot', 'employees-id'] }, { kind: 'from', tokenIds: ['from-keyword', 'departments-table'] },
      { kind: 'join', tokenIds: ['left-join-keyword', 'employees-table', 'on-keyword', 'departments-id', 'equals', 'employees-department-id'] }, { kind: 'groupBy', tokenIds: ['group-by-keyword', 'departments-name'] },
    ]], hints: ['要以部门清单为准保留左侧所有行；计数时避免把空匹配也算成一人。'],
    explanations: { select: 'SELECT 显示部门名及匹配到的员工数。', from: 'FROM 先选择必须完整保留的 departments。', join: 'LEFT JOIN 会保留没有对应员工的部门。', groupBy: 'GROUP BY departments.name 使每个部门得到单独的计数。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'join-3', difficulty: 'hard', sourceReference: 'nowcoder-sql-9', title: '查看成功支付的客户订单',
    prompt: '请找出支付状态为 paid 的交易，展示对应客户姓名和支付金额。', objective: '练习连续 JOIN 后按第三张表条件过滤。',
    schema: [
      { name: 'customers', columns: ['id', 'name'], sampleRows: [['1', '许澄'], ['2', '顾川']] },
      { name: 'orders', columns: ['id', 'customer_id'], sampleRows: [['O1', '1'], ['O2', '2']] },
      { name: 'payments', columns: ['order_id', 'amount', 'status'], sampleRows: [['O1', '50', 'paid'], ['O2', '70', 'failed']] },
    ],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'customers-name', label: 'customers.name', kind: 'field' }, { id: 'payments-amount', label: 'payments.amount', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'customers-table', label: 'customers', kind: 'field' },
      { id: 'join-orders-keyword', label: 'JOIN', kind: 'keyword', startsClause: 'join' }, { id: 'join-orders-table', label: 'orders', kind: 'field' }, { id: 'join-orders-on', label: 'ON', kind: 'keyword' }, { id: 'join-orders-customers-id', label: 'customers.id', kind: 'field' }, { id: 'join-orders-equals', label: '=', kind: 'operator' }, { id: 'join-orders-customer-id', label: 'orders.customer_id', kind: 'field' },
      { id: 'join-payments-keyword', label: 'JOIN', kind: 'keyword', startsClause: 'join' }, { id: 'join-payments-table', label: 'payments', kind: 'field' }, { id: 'join-payments-on', label: 'ON', kind: 'keyword' }, { id: 'join-payments-orders-id', label: 'orders.id', kind: 'field' }, { id: 'join-payments-equals', label: '=', kind: 'operator' }, { id: 'join-payments-order-id', label: 'payments.order_id', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' }, { id: 'payments-status', label: 'payments.status', kind: 'field' }, { id: 'equals', label: '=', kind: 'operator' }, { id: 'paid-value', label: "'paid'", kind: 'literal' },
      { id: 'left-join-payments', label: 'LEFT JOIN payments', kind: 'keyword', distractor: true }, { id: 'failed-value', label: "'failed'", kind: 'literal', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'customers-name', 'payments-amount'] }, { kind: 'from', tokenIds: ['from-keyword', 'customers-table'] },
      { kind: 'join', tokenIds: ['join-orders-keyword', 'join-orders-table', 'join-orders-on', 'join-orders-customers-id', 'join-orders-equals', 'join-orders-customer-id'] }, { kind: 'join', tokenIds: ['join-payments-keyword', 'join-payments-table', 'join-payments-on', 'join-payments-orders-id', 'join-payments-equals', 'join-payments-order-id'] }, { kind: 'where', tokenIds: ['where-keyword', 'payments-status', 'equals', 'paid-value'] },
    ]], hints: ['客户先通过订单关联，订单再通过订单号关联支付；状态条件属于 payments。'],
    explanations: { select: 'SELECT 返回客户名和支付金额。', from: 'FROM 从客户表建立关联链。', join: '两次 JOIN 分别连接客户与订单、订单与支付。', where: 'WHERE payments.status = paid 只保留成功支付。' }, externalPracticeUrl: practiceUrl,
  },
]

export const joinsChapter: CourseChapter = { id: 'joins', title: '多表关联', accent: '#f97316', questions }
