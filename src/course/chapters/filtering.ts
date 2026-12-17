import type { CourseChapter, SqlQuestion } from '../types'

const practiceUrl = 'https://www.nowcoder.com/exam/oj?page=1&tab=SQL%E7%AF%87&topicId=240'

const employeeSchema = [{
  name: 'employees',
  columns: ['employee_name', 'salary', 'department_id'],
  sampleRows: [['林墨', '9200', '2'], ['周宁', '7600', '1'], ['许言', '10800', '2']],
}]

const questions: SqlQuestion[] = [
  {
    id: 'filter-1', difficulty: 'intro', sourceReference: 'nowcoder-sql-1', title: '找出高薪员工',
    prompt: '人事想先联系月薪超过 8000 的员工。请从 employees 取出他们的姓名。',
    objective: '练习用 WHERE 按数值条件筛选记录。', schema: employeeSchema,
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' },
      { id: 'employee-name', label: 'employee_name', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' },
      { id: 'employees-table', label: 'employees', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' },
      { id: 'salary-field', label: 'salary', kind: 'field' }, { id: 'greater-than', label: '>', kind: 'operator' },
      { id: 'salary-8000', label: '8000', kind: 'literal' },
      { id: 'less-than', label: '<', kind: 'operator', distractor: true }, { id: 'department-id', label: 'department_id', kind: 'field', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'employee-name'] },
      { kind: 'from', tokenIds: ['from-keyword', 'employees-table'] },
      { kind: 'where', tokenIds: ['where-keyword', 'salary-field', 'greater-than', 'salary-8000'] },
    ]], hints: ['先确定要展示的列，再把薪资比较条件放到 WHERE。'],
    explanations: { select: 'SELECT 指定结果里只显示员工姓名。', from: 'FROM 指明数据来自 employees。', where: 'WHERE 在返回前保留薪资大于 8000 的行。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-2', difficulty: 'easy', sourceReference: 'nowcoder-sql-2', title: '按最新顺序查看已付款订单',
    prompt: '运营只需要已付款订单的编号，并希望最近创建的订单排在最前面。',
    objective: '组合等值过滤与降序排序。',
    schema: [{ name: 'orders', columns: ['order_id', 'status', 'created_at'], sampleRows: [['A102', 'paid', '2026-05-18'], ['A103', 'pending', '2026-05-19'], ['A104', 'paid', '2026-05-20']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'order-id', label: 'order_id', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'orders-table', label: 'orders', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' }, { id: 'status-field', label: 'status', kind: 'field' },
      { id: 'equals', label: '=', kind: 'operator' }, { id: 'paid-value', label: "'paid'", kind: 'literal' },
      { id: 'order-by-keyword', label: 'ORDER BY', kind: 'keyword', startsClause: 'orderBy' }, { id: 'created-at', label: 'created_at', kind: 'field' }, { id: 'desc-keyword', label: 'DESC', kind: 'keyword' },
      { id: 'asc-keyword', label: 'ASC', kind: 'keyword', distractor: true }, { id: 'pending-value', label: "'pending'", kind: 'literal', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'order-id'] }, { kind: 'from', tokenIds: ['from-keyword', 'orders-table'] },
      { kind: 'where', tokenIds: ['where-keyword', 'status-field', 'equals', 'paid-value'] },
      { kind: 'orderBy', tokenIds: ['order-by-keyword', 'created-at', 'desc-keyword'] },
    ]], hints: ['付款状态是筛选条件；时间字段决定排序，最新在前需要降序。'],
    explanations: { select: 'SELECT 只取订单编号。', from: 'FROM 读取订单表。', where: 'WHERE 仅保留 status 为 paid 的订单。', orderBy: 'ORDER BY created_at DESC 让较新的时间先出现。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-3', difficulty: 'medium', sourceReference: 'nowcoder-sql-3', title: '挑选三件平价商品',
    prompt: '从商品目录中找出价格不高于 100 的商品，并返回其中最便宜的三件名称。',
    objective: '练习范围筛选、升序排序和 LIMIT。',
    schema: [{ name: 'products', columns: ['product_name', 'price'], sampleRows: [['帆布包', '79'], ['保温杯', '99'], ['耳机', '299'], ['便签', '12']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'product-name', label: 'product_name', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'products-table', label: 'products', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' }, { id: 'price-field', label: 'price', kind: 'field' }, { id: 'less-than-or-equal', label: '<=', kind: 'operator' }, { id: 'price-100', label: '100', kind: 'literal' },
      { id: 'order-by-keyword', label: 'ORDER BY', kind: 'keyword', startsClause: 'orderBy' }, { id: 'asc-keyword', label: 'ASC', kind: 'keyword' },
      { id: 'limit-keyword', label: 'LIMIT', kind: 'keyword', startsClause: 'limit' }, { id: 'limit-three', label: '3', kind: 'literal' },
      { id: 'greater-than-or-equal', label: '>=', kind: 'operator', distractor: true }, { id: 'limit-five', label: '5', kind: 'literal', distractor: true },
    ],
    acceptedAnswers: [
      [
        { kind: 'select', tokenIds: ['select-keyword', 'product-name'] }, { kind: 'from', tokenIds: ['from-keyword', 'products-table'] },
        { kind: 'where', tokenIds: ['where-keyword', 'price-field', 'less-than-or-equal', 'price-100'] },
        { kind: 'orderBy', tokenIds: ['order-by-keyword', 'price-field', 'asc-keyword'] }, { kind: 'limit', tokenIds: ['limit-keyword', 'limit-three'] },
      ],
      [
        { kind: 'select', tokenIds: ['select-keyword', 'product-name'] }, { kind: 'from', tokenIds: ['from-keyword', 'products-table'] },
        { kind: 'where', tokenIds: ['where-keyword', 'price-field', 'less-than-or-equal', 'price-100'] },
        { kind: 'orderBy', tokenIds: ['order-by-keyword', 'price-field'] }, { kind: 'limit', tokenIds: ['limit-keyword', 'limit-three'] },
      ],
    ], hints: ['先用价格上限缩小范围；要取“最便宜”时，排序方向应让低价排在前面。'],
    explanations: { select: 'SELECT 返回商品名称。', from: 'FROM 使用商品目录。', where: 'WHERE price <= 100 设定平价门槛。', orderBy: 'ORDER BY price ASC 按价格从低到高排列；ASC 可以省略。', limit: 'LIMIT 3 在排序后截取前三行。' }, externalPracticeUrl: practiceUrl,
  },
]

export const filteringChapter: CourseChapter = { id: 'filtering', title: '筛选与排序', accent: '#3b82f6', questions }
