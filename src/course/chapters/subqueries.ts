import type { CourseChapter, SqlQuestion } from '../types'

const practiceUrl = 'https://www.nowcoder.com/exam/oj?page=1&tab=SQL%E7%AF%87&topicId=240'

const questions: SqlQuestion[] = [
  {
    id: 'subquery-1', difficulty: 'medium', sourceReference: 'nowcoder-sql-10', title: '寻找高于公司平均薪资的员工',
    prompt: '请返回薪资高于全公司平均薪资的员工姓名。', objective: '使用返回单个值的聚合子查询作为比较基准。',
    schema: [{ name: 'employees', columns: ['employee_name', 'salary'], sampleRows: [['赵一', '7000'], ['吴双', '9000'], ['唐禾', '11000']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'employee-name', label: 'employee_name', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'employees-table', label: 'employees', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' }, { id: 'salary-field', label: 'salary', kind: 'field' }, { id: 'greater-than', label: '>', kind: 'operator' },
      { id: 'scalar-subquery-slot', label: '(SELECT AVG(□) FROM employees)', kind: 'semantic', slots: [{ id: 'scalar-value', accepts: ['field'] }] }, { id: 'inner-salary-field', label: 'salary', kind: 'field' },
      { id: 'less-than', label: '<', kind: 'operator', distractor: true }, { id: 'max-salary-slot', label: '(SELECT MAX(salary) FROM employees)', kind: 'semantic', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'employee-name'] }, { kind: 'from', tokenIds: ['from-keyword', 'employees-table'] }, { kind: 'where', tokenIds: ['where-keyword', 'salary-field', 'greater-than', 'scalar-subquery-slot', 'inner-salary-field'] },
    ]], hints: ['比较对象不是固定数字；先想想怎样从同一张表算出唯一的平均值。'],
    explanations: { select: 'SELECT 只展示符合条件的姓名。', from: 'FROM 的外层查询遍历员工。', where: 'WHERE 把每位员工的 salary 与子查询算出的 AVG(salary) 比较。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-2', difficulty: 'easy', sourceReference: 'nowcoder-sql-11', title: '找出下过单的用户',
    prompt: '用户表包含所有注册用户。请返回至少在 orders 中出现过一次的用户姓名。', objective: '学习 IN 与单列子查询的成员匹配。',
    schema: [
      { name: 'users', columns: ['id', 'name'], sampleRows: [['1', '宋青'], ['2', '姜宁'], ['3', '白露']] },
      { name: 'orders', columns: ['id', 'user_id'], sampleRows: [['O1', '1'], ['O2', '1'], ['O3', '3']] },
    ],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'name-field', label: 'name', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'users-table', label: 'users', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' }, { id: 'id-field', label: 'id', kind: 'field' },
      { id: 'in-subquery-slot', label: 'IN (SELECT □ FROM orders)', kind: 'semantic', slots: [{ id: 'membership-values', accepts: ['field'] }] }, { id: 'orders-user-id', label: 'orders.user_id', kind: 'field' },
      { id: 'not-in-subquery-slot', label: 'NOT IN (SELECT user_id FROM orders)', kind: 'semantic', distractor: true }, { id: 'orders-table', label: 'orders', kind: 'field', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'name-field'] }, { kind: 'from', tokenIds: ['from-keyword', 'users-table'] }, { kind: 'where', tokenIds: ['where-keyword', 'id-field', 'in-subquery-slot', 'orders-user-id'] },
    ]], hints: ['子查询可以先给出所有下过单的 user_id；外层只需判断用户 id 是否在这个集合内。'],
    explanations: { select: 'SELECT 输出用户姓名。', from: 'FROM 从完整的用户清单开始。', where: 'WHERE id IN (...) 保留 id 出现在订单 user_id 集合中的用户。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-3', difficulty: 'hard', sourceReference: 'nowcoder-sql-12', title: '找出每个部门的最高薪员工',
    prompt: '请返回每个部门中薪资最高的员工姓名。子查询需要根据外层当前员工所在部门计算该部门最高薪资。', objective: '认识与外层行有关的相关子查询。',
    schema: [{ name: 'employees', columns: ['employee_name', 'salary', 'department_id'], sampleRows: [['林原', '9000', '10'], ['程真', '12000', '10'], ['洛书', '9500', '20'], ['江晚', '8800', '20']] }],
    tokens: [
      { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' }, { id: 'employee-name', label: 'employee_name', kind: 'field' },
      { id: 'from-keyword', label: 'FROM', kind: 'keyword', startsClause: 'from' }, { id: 'employees-alias', label: 'employees e', kind: 'field' },
      { id: 'where-keyword', label: 'WHERE', kind: 'keyword', startsClause: 'where' }, { id: 'salary-field', label: 'salary', kind: 'field' }, { id: 'equals', label: '=', kind: 'operator' },
      { id: 'correlated-max-subquery-slot', label: '(SELECT MAX(salary) FROM employees WHERE department_id = □)', kind: 'semantic', slots: [{ id: 'outer-department', accepts: ['field'] }] }, { id: 'outer-department-id', label: 'e.department_id', kind: 'field' },
      { id: 'company-max-subquery-slot', label: '(SELECT MAX(salary) FROM employees)', kind: 'semantic', distractor: true }, { id: 'avg-subquery-slot', label: '(SELECT AVG(salary) FROM employees)', kind: 'semantic', distractor: true },
    ],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select-keyword', 'employee-name'] }, { kind: 'from', tokenIds: ['from-keyword', 'employees-alias'] }, { kind: 'where', tokenIds: ['where-keyword', 'salary-field', 'equals', 'correlated-max-subquery-slot', 'outer-department-id'] },
    ]], hints: ['子查询不能只算全公司最高值；它需要拿到外层当前行的 department_id 作为条件。'],
    explanations: { select: 'SELECT 返回每个符合条件员工的姓名。', from: 'FROM 给外层 employees 起别名 e，方便子查询引用当前部门。', where: 'WHERE 将外层 salary 与“同部门”的 MAX(salary) 比较，因此是相关子查询。' }, externalPracticeUrl: practiceUrl,
  },
]

export const subqueriesChapter: CourseChapter = { id: 'subqueries', title: '子查询', accent: '#10b981', questions }
