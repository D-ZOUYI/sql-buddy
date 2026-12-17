import type { CourseChapter, SqlQuestion } from '../types'

const practiceUrl = 'https://www.nowcoder.com/exam/oj?page=1&tab=SQL%E7%AF%87&topicId=240'

const questions: SqlQuestion[] = [
  {
    id: 'group-1', difficulty: 'easy', sourceReference: 'nowcoder-sql-4', title: '统计各部门人数',
    prompt: '管理者需要一张部门人数概览：每个 department_id 及其对应的员工数量。', objective: '学习 COUNT(*) 与 GROUP BY 的配合。',
    schema: [{ name: 'employees', columns: ['id', 'department_id', 'employee_name'], sampleRows: [['1', '10', '沈月'], ['2', '10', '陈立'], ['3', '20', '方可']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'department-id', label: 'department_id', kind: 'field' },
      { id: 'count-slot', label: 'COUNT(□)', kind: 'semantic', slots: [{ id: 'count-target', accepts: ['operator'] }] },
      { id: 'count-star', label: '*', kind: 'operator' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'employees-table', label: 'employees', kind: 'field' },
      { id: 'group-by-keyword', label: 'GROUP BY', kind: 'keyword', startsClause: 'groupBy' },
      { id: 'count-id-slot', label: 'COUNT(id)', kind: 'semantic', distractor: true }, { id: 'employee-name', label: 'employee_name', kind: 'field', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'department-id', 'count-slot', 'count-star'] }, { kind: 'from', tokenIds: ['from-keyword', 'employees-table'] }, { kind: 'groupBy', tokenIds: ['group-by-keyword', 'department-id'] },
    ]], hints: ['结果同时含有普通字段和汇总值时，普通字段要成为分组依据。'],
    explanations: { select: 'SELECT 输出部门和每组的行数。', from: 'FROM 读取员工数据。', groupBy: 'GROUP BY department_id 把同部门员工归为一组。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'group-2', difficulty: 'medium', sourceReference: 'nowcoder-sql-5', title: '筛出平均分优秀的类别',
    prompt: '考试数据按类别存放。请列出平均分高于 80 的类别及其平均分。', objective: '区分 GROUP BY 后的 HAVING 过滤。',
    schema: [{ name: 'exams', columns: ['category', 'score'], sampleRows: [['语文', '85'], ['语文', '78'], ['数学', '92'], ['数学', '89']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'category-field', label: 'category', kind: 'field' },
      { id: 'avg-slot', label: 'AVG(□)', kind: 'semantic', slots: [{ id: 'average-target', accepts: ['field'] }] }, { id: 'score-field', label: 'score', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'exams-table', label: 'exams', kind: 'field' },
      { id: 'group-by-keyword', label: 'GROUP BY', kind: 'keyword', startsClause: 'groupBy' }, { id: 'having-keyword', label: 'HAVING', kind: 'keyword', startsClause: 'having' },
      { id: 'greater-than', label: '>', kind: 'operator' }, { id: 'score-80', label: '80', kind: 'literal' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', distractor: true }, { id: 'sum-slot', label: 'SUM(score)', kind: 'semantic', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'category-field', 'avg-slot', 'score-field'] }, { kind: 'from', tokenIds: ['from-keyword', 'exams-table'] },
      { kind: 'groupBy', tokenIds: ['group-by-keyword', 'category-field'] }, { kind: 'having', tokenIds: ['having-keyword', 'avg-slot', 'score-field', 'greater-than', 'score-80'] },
    ]], hints: ['先按类别形成组；对每个组算完平均分后，再决定保留哪个组。'],
    explanations: { select: 'SELECT 展示类别及其平均分。', from: 'FROM 使用考试记录。', groupBy: 'GROUP BY category 让 AVG 按类别分别计算。', having: 'HAVING 过滤的是已汇总的分组，因此可比较 AVG(score)。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'group-3', difficulty: 'hard', sourceReference: 'nowcoder-sql-6', title: '按月汇总销售额',
    prompt: '财务要按自然月份查看销售总额，结果需要从较早月份排到较晚月份。', objective: '练习分组汇总后的时间排序。',
    schema: [{ name: 'sales', columns: ['sale_month', 'amount'], sampleRows: [['2026-01', '120'], ['2026-01', '80'], ['2026-02', '150']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'sale-month', label: 'sale_month', kind: 'field' },
      { id: 'sum-slot', label: 'SUM(□)', kind: 'semantic', slots: [{ id: 'sum-target', accepts: ['field'] }] }, { id: 'amount-field', label: 'amount', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'sales-table', label: 'sales', kind: 'field' },
      { id: 'group-by-keyword', label: 'GROUP BY', kind: 'keyword', startsClause: 'groupBy' },
      { id: 'order-by-keyword', label: 'ORDER BY', kind: 'keyword', startsClause: 'orderBy' }, { id: 'asc-keyword', label: 'ASC', kind: 'keyword' },
      { id: 'desc-keyword', label: 'DESC', kind: 'keyword', distractor: true }, { id: 'avg-slot', label: 'AVG(amount)', kind: 'semantic', distractor: true },
    ],
    acceptedAnswers: [
      [
        { kind: 'select', tokenIds: ['select-keyword', 'sale-month', 'sum-slot', 'amount-field'] }, { kind: 'from', tokenIds: ['from-keyword', 'sales-table'] }, { kind: 'groupBy', tokenIds: ['group-by-keyword', 'sale-month'] }, { kind: 'orderBy', tokenIds: ['order-by-keyword', 'sale-month', 'asc-keyword'] },
      ],
      [
        { kind: 'select', tokenIds: ['select-keyword', 'sale-month', 'sum-slot', 'amount-field'] }, { kind: 'from', tokenIds: ['from-keyword', 'sales-table'] }, { kind: 'groupBy', tokenIds: ['group-by-keyword', 'sale-month'] }, { kind: 'orderBy', tokenIds: ['order-by-keyword', 'sale-month'] },
      ],
    ], hints: ['月份既是汇总粒度，也是最终排序键；较早到较晚使用升序。'],
    explanations: { select: 'SELECT 给出月份和该月销售额之和。', from: 'FROM 读取销售流水。', groupBy: 'GROUP BY sale_month 让每月金额独立求和。', orderBy: 'ORDER BY sale_month ASC 按时间正序展示；ASC 可以省略。' }, externalPracticeUrl: practiceUrl,
  },
]

export const groupingChapter: CourseChapter = { id: 'grouping', title: '聚合与分组', accent: '#8b5cf6', questions }
