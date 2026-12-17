import type { CourseChapter, SqlQuestion } from '../../types'
import { field, literal, operator, practiceUrl, query } from './shared'

const schema = [{
  name: 'profiles', columns: ['id', 'user_name', 'city', 'age', 'phone', 'status'],
  sampleRows: [
    ['1', '林墨', '北京', '18', '138001', 'active'],
    ['2', '李宁', '上海', '25', 'NULL', 'active'],
    ['3', '许言', '北京', '30', '138003', 'inactive'],
    ['4', '李悦', '广州', '35', '', 'active'],
    ['5', '周沐', '上海', '19', '138005', 'active'],
    ['6', '陈星', '杭州', '28', 'NULL', 'inactive'],
    ['7', '小李', '上海', '31', '138007', 'inactive'],
  ],
}]

const questions: SqlQuestion[] = [
  {
    id: 'filter-4', difficulty: 'intro', sourceReference: 'nowcoder-topic-240:distinct', title: '去重查看用户所在城市',
    prompt: '运营想知道用户来自哪些城市。请从 profiles 返回不重复的 city，不要求排序。',
    objective: '用 DISTINCT 消除结果中的重复值。', schema,
    tokens: [query.select, { id: 'distinct', label: 'DISTINCT', kind: 'keyword' }, field('city', 'city'), query.from, field('profiles', 'profiles'), field('user-name', 'user_name', true), { id: 'all', label: 'ALL', kind: 'keyword', distractor: true }],
    acceptedAnswers: [[
      { kind: 'select', tokenIds: ['select', 'distinct', 'city'] }, { kind: 'from', tokenIds: ['from', 'profiles'] },
    ]],
    hints: ['北京和上海都出现了多次，但结果中每个城市只需出现一次。', '去重修饰的是 SELECT 的结果，放在结果字段之前。'],
    explanations: { select: 'DISTINCT city 让相同城市只输出一次。', from: '城市信息来自 profiles。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-5', difficulty: 'easy', sourceReference: 'nowcoder-topic-240:membership', title: '筛选北京和上海的用户',
    prompt: '活动面向北京和上海的全部用户。用 IN 查询这两个城市的 user_name，忽略账号状态，不要求排序。',
    objective: '用 IN 表达多个候选值的成员匹配。', schema,
    tokens: [query.select, field('user-name', 'user_name'), query.from, field('profiles', 'profiles'), query.where, field('city', 'city'),
      { id: 'city-list', label: 'IN (□, □)', kind: 'semantic', slots: [{ id: '城市一', accepts: ['literal'] }, { id: '城市二', accepts: ['literal'] }] },
      literal('beijing', "'北京'"), literal('shanghai', "'上海'"), literal('guangzhou', "'广州'", true),
      { id: 'not-in', label: "NOT IN ('北京', '上海')", kind: 'semantic', distractor: true }],
    acceptedAnswers: [
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'city', 'city-list', 'beijing', 'shanghai'] }],
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'city', 'city-list', 'shanghai', 'beijing'] }],
    ],
    hints: ['一个用户只要属于两个城市之一就符合条件。', 'IN 的两个位置都需要填入候选城市，候选值的顺序不影响结果。'],
    explanations: { select: '只返回用户姓名。', from: '从 profiles 读取用户信息。', where: 'city IN (...) 判断城市是否属于指定集合，NOT IN 表示相反含义。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-6', difficulty: 'easy', sourceReference: 'nowcoder-topic-240:range', title: '选出十八至三十岁的用户',
    prompt: '招募年龄在 18 至 30 岁之间的用户，包含 18 岁和 30 岁。返回 user_name，不要求排序。',
    objective: '理解 BETWEEN 的闭区间及等价的组合比较。', schema,
    tokens: [query.select, field('user-name', 'user_name'), query.from, field('profiles', 'profiles'), query.where, field('age', 'age'),
      operator('between', 'BETWEEN'), query.and, literal('eighteen', '18'), literal('thirty', '30'), operator('at-least', '>='), operator('at-most', '<='),
      operator('greater', '>', true), operator('less', '<', true), { id: 'or', label: 'OR', kind: 'keyword', distractor: true }],
    acceptedAnswers: [
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'age', 'between', 'eighteen', 'and', 'thirty'] }],
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'age', 'at-least', 'eighteen', 'and', 'age', 'at-most', 'thirty'] }],
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'age', 'at-most', 'thirty', 'and', 'age', 'at-least', 'eighteen'] }],
    ],
    hints: ['注意题目明确包含两个端点，不能只使用严格大于或小于。', '区间可以用 BETWEEN 表达，也可以把下限和上限条件用 AND 连接。'],
    explanations: { select: '输出符合年龄要求的用户姓名。', from: '年龄列在 profiles 中。', where: 'BETWEEN 18 AND 30 包含两端；age >= 18 AND age <= 30 与它等价。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-7', difficulty: 'easy', sourceReference: 'nowcoder-topic-240:like', title: '寻找姓李的用户',
    prompt: '请使用 LIKE 返回 user_name 以“李”开头的用户姓名。名字中间或末尾出现“李”不符合条件。',
    objective: '辨别 LIKE 中百分号的位置。', schema,
    tokens: [query.select, field('user-name', 'user_name'), query.from, field('profiles', 'profiles'), query.where, operator('like', 'LIKE'),
      literal('prefix', "'李%'"), literal('suffix', "'%李'", true), literal('contains', "'%李%'", true), query.equals],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'user-name', 'like', 'prefix'] }]],
    hints: ['李宁、李悦符合要求，小李不符合要求。', '百分号可以匹配任意长度的字符，放在固定前缀之后。'],
    explanations: { select: '只输出姓名列。', from: '读取 profiles。', where: "LIKE '李%' 限定开头是李，'%李%' 会把小李也选出来。" }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-8', difficulty: 'easy', sourceReference: 'nowcoder-topic-240:null', title: '找出尚未填写手机号的用户',
    prompt: '返回 phone 为 SQL 空值 NULL 的用户姓名。示例中的 NULL 表示空值，空字符串是已填写但内容为空，不计入本题。',
    objective: '使用 IS NULL 判断空值，区分 NULL 与空字符串。', schema,
    tokens: [query.select, field('user-name', 'user_name'), query.from, field('profiles', 'profiles'), query.where, field('phone', 'phone'),
      operator('is-null', 'IS NULL'), operator('is-not-null', 'IS NOT NULL', true), operator('equals-null', '= NULL', true), literal('empty-string', "''", true)],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'phone', 'is-null'] }]],
    hints: ['李宁和陈星的手机号是 NULL；李悦的空字符串不是 NULL。', '空值需要专门的判断运算符，普通等号无法完成该判断。'],
    explanations: { select: '返回待补手机号的用户姓名。', from: '手机号来自 profiles。', where: 'IS NULL 才能识别 SQL 空值，phone = NULL 不会得到真值。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'filter-9', difficulty: 'medium', sourceReference: 'nowcoder-topic-240:logical-conditions', title: '为两座城市筛选活跃用户',
    prompt: '返回状态为 active 且城市是北京或上海的 user_name。使用 AND、OR 和括号表达条件，不要求排序。',
    objective: '用括号控制 AND 与 OR 的条件优先级。', schema,
    tokens: [query.select, field('user-name', 'user_name'), query.from, field('profiles', 'profiles'), query.where, field('status', 'status'), query.equals,
      literal('active', "'active'"), query.and, operator('open', '('), field('city', 'city'), literal('beijing', "'北京'"),
      { id: 'or', label: 'OR', kind: 'keyword' }, literal('shanghai', "'上海'"), operator('close', ')'), literal('inactive', "'inactive'", true)],
    acceptedAnswers: [
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'status', 'equals', 'active', 'and', 'open', 'city', 'equals', 'beijing', 'or', 'city', 'equals', 'shanghai', 'close'] }],
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'status', 'equals', 'active', 'and', 'open', 'city', 'equals', 'shanghai', 'or', 'city', 'equals', 'beijing', 'close'] }],
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'open', 'city', 'equals', 'beijing', 'or', 'city', 'equals', 'shanghai', 'close', 'and', 'status', 'equals', 'active'] }],
      [{ kind: 'select', tokenIds: ['select', 'user-name'] }, { kind: 'from', tokenIds: ['from', 'profiles'] }, { kind: 'where', tokenIds: ['where', 'open', 'city', 'equals', 'shanghai', 'or', 'city', 'equals', 'beijing', 'close', 'and', 'status', 'equals', 'active'] }],
    ],
    hints: ['活跃状态必须同时约束两座城市，不能让某一城市的停用用户混入。', '先用括号把城市的两种可能归成一组，再与状态条件组合。'],
    explanations: { select: '返回活动目标用户的姓名。', from: '从 profiles 查找用户。', where: 'AND 的优先级高于 OR；把两个城市条件括起来，状态条件才会约束它们全部。' }, externalPracticeUrl: practiceUrl,
  },
]

export const advancedFilteringChapter: CourseChapter = { id: 'filtering-advanced', title: '筛选进阶', accent: '#3b82f6', questions }
