import { queryStructure, subqueryPattern } from '../../query-structure'
import type { ClausePattern, CourseChapter, SqlQuestion } from '../../types'
import { field, literal, operator, practiceUrl, query } from './shared'

const subqueryTokens = [queryStructure.subqueryStart, queryStructure.subqueryEnd]
const boundaries = {
  subqueryStart: '开始内层查询，单独拼出外层需要的结果。',
  subqueryEnd: '结束内层查询，把结果交给外层。',
}
const totalsQuery: ClausePattern[] = [
  { kind: 'select', tokenIds: ['select', 'customer-id', 'comma', 'sum', 'amount', 'as', 'total-amount'] },
  { kind: 'from', tokenIds: ['from', 'orders'] },
  { kind: 'groupBy', tokenIds: ['group-by', 'customer-id'] },
]

const customerTotalsProjection = (customer: string, amount: string): ClausePattern =>
  ({ kind: 'select', tokenIds: ['select', customer, 'comma', amount] })

const customerTotalsTail = (amount: string): ClausePattern[] => [
  { kind: 'where', tokenIds: ['where', amount, 'greater', 'two-hundred'] },
  { kind: 'orderBy', tokenIds: ['order-by', amount, 'desc'] },
]

const questions: SqlQuestion[] = [
  {
    id: 'subquery-4', difficulty: 'easy', sourceReference: 'nowcoder-topic-240:scalar-minimum', title: '找出全部最低价商品',
    prompt: '返回 products 中价格最低的全部 product_name。若多件商品并列最低价，应全部保留，不要求排序。',
    objective: '用 MIN 标量子查询匹配最小值，保留并列结果。',
    schema: [{ name: 'products', columns: ['product_name', 'price'], sampleRows: [['便签', '12'], ['铅笔', '12'], ['帆布包', '79']] }],
    tokens: [query.select, field('product-name', 'product_name'), query.from, field('products', 'products'), query.where, field('price', 'price'), query.equals,
      ...subqueryTokens, { id: 'minimum', label: 'MIN(□)', kind: 'semantic', slots: [{ id: '最低价字段', accepts: ['field'] }] },
      { id: 'maximum', label: 'MAX(□)', kind: 'semantic', slots: [{ id: '最高价字段', accepts: ['field'] }], distractor: true }, operator('less', '<', true)],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'product-name'] }, { kind: 'from', tokenIds: ['from', 'products'] },
      { kind: 'where', tokenIds: ['where', 'price', 'equals'] },
      ...subqueryPattern([{ kind: 'select', tokenIds: ['select', 'minimum', 'price'] }, { kind: 'from', tokenIds: ['from', 'products'] }])]],
    hints: ['便签和铅笔价格相同，不能只取排序后的第一条记录。', '先计算唯一的最低价格，再保留价格与它相等的所有商品。'],
    explanations: { ...boundaries, select: '内层计算最低价格，外层输出符合条件的商品名称。', from: '内外两层都读取 products。', where: '让商品价格等于内层最低价，保留所有并列最低价。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-5', difficulty: 'medium', sourceReference: 'nowcoder-topic-240:filtered-membership', title: '找出成功付款的用户',
    prompt: '返回在 orders 中至少有一笔 paid 订单的 users.name。使用 IN 子查询，每位用户只输出一次，不要求排序。',
    objective: '在集合子查询内部先过滤记录再匹配外层主键。',
    schema: [
      { name: 'users', columns: ['id', 'name'], sampleRows: [['1', '林墨'], ['2', '李宁'], ['3', '许言']] },
      { name: 'orders', columns: ['id', 'user_id', 'status'], sampleRows: [['O1', '1', 'paid'], ['O2', '2', 'pending'], ['O3', '1', 'paid'], ['O4', '3', 'failed']] },
    ],
    tokens: [query.select, field('name', 'name'), query.from, field('users', 'users'), query.where, field('id', 'id'),
      operator('in', 'IN'), ...subqueryTokens, field('orders', 'orders'), field('status', 'status'), query.equals,
      field('user-id', 'user_id'), literal('paid', "'paid'"), field('order-id', 'orders.id', true), literal('pending', "'pending'", true)],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'name'] }, { kind: 'from', tokenIds: ['from', 'users'] },
      { kind: 'where', tokenIds: ['where', 'id', 'in'] },
      ...subqueryPattern([
        { kind: 'select', tokenIds: ['select', 'user-id'] }, { kind: 'from', tokenIds: ['from', 'orders'] },
        { kind: 'where', tokenIds: ['where', 'status', 'equals', 'paid'] },
      ])]],
    hints: ['下过单不等于付款成功；李宁和许言不能入选。', '子查询应输出用户外键，而不是订单编号，并限定付款状态。'],
    explanations: { ...boundaries, select: '内层选订单的用户编号，外层逐个用户输出姓名。', from: '订单来自 orders，姓名来自 users。', where: '内层检查付款状态，外层用 IN 匹配用户编号集合。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-6', difficulty: 'hard', sourceReference: 'nowcoder-topic-240:not-exists', title: '安全找出没有订单的用户',
    prompt: 'orders.user_id 可能含 NULL。使用 NOT EXISTS，返回没有任何订单匹配的 users 用户姓名；外层 users 使用别名 u。NULL 表示 SQL 空值。',
    objective: '使用相关 NOT EXISTS 避免 NOT IN 的空值陷阱。',
    schema: [
      { name: 'users', columns: ['id', 'name'], sampleRows: [['1', '林墨'], ['2', '李宁'], ['3', '许言']] },
      { name: 'orders', columns: ['id', 'user_id'], sampleRows: [['O1', '1'], ['O2', 'NULL']] },
    ],
    tokens: [query.select, field('name', 'u.name'), query.from, field('users', 'users u'), query.where,
      operator('not-exists', 'NOT EXISTS'), ...subqueryTokens, literal('one', '1'), field('orders', 'orders'),
      field('outer-id', 'u.id'), field('inner-id', 'orders.user_id'), query.equals, operator('exists', 'EXISTS', true)],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'name'] }, { kind: 'from', tokenIds: ['from', 'users'] },
      { kind: 'where', tokenIds: ['where', 'not-exists'] },
      ...subqueryPattern([
        { kind: 'select', tokenIds: ['select', 'one'] }, { kind: 'from', tokenIds: ['from', 'orders'] },
        { kind: 'where', tokenIds: ['where', 'inner-id', 'equals', 'outer-id'] },
      ])]],
    hints: ['订单中的空用户编号不应该导致所有未下单用户都消失。', '逐个外层用户检查：是否找不到 user_id 等于当前用户 id 的订单。'],
    explanations: { ...boundaries, select: '内层只检查有无订单，选 1 即可。u.name 指明姓名来自外层 users。', from: '外层给 users 起别名 u，内层检查 orders。', where: '内层匹配外层用户编号。NOT EXISTS 保留找不到匹配行的用户。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-7', difficulty: 'hard', sourceReference: 'nowcoder-topic-240:correlated-average', title: '找出高于同类均价的商品',
    prompt: '返回价格高于自己所属类别平均价格的商品名称。外层 products 使用别名 p，子查询按当前商品的 category_id 限定类别。',
    objective: '使用相关 AVG 子查询为不同外层行计算各自的比较基准。',
    schema: [{ name: 'products', columns: ['product_name', 'price', 'category_id'], sampleRows: [['鼠标', '100', '1'], ['键盘', '300', '1'], ['触控笔', '200', '1'], ['便签', '10', '2'], ['笔记本', '30', '2']] }],
    tokens: [query.select, field('product-name', 'p.product_name'), query.from, field('products', 'products p'), query.where, field('price', 'p.price'), operator('greater', '>'),
      ...subqueryTokens, { id: 'average', label: 'AVG(□)', kind: 'semantic', slots: [{ id: '价格字段', accepts: ['field'] }] },
      field('inner-products', 'products'), field('inner-price', 'price'), field('inner-category', 'category_id'), query.equals,
      field('category', 'p.category_id'), operator('at-least', '>=', true)],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'product-name'] }, { kind: 'from', tokenIds: ['from', 'products'] },
      { kind: 'where', tokenIds: ['where', 'price', 'greater'] },
      ...subqueryPattern([
        { kind: 'select', tokenIds: ['select', 'average', 'inner-price'] }, { kind: 'from', tokenIds: ['from', 'inner-products'] },
        { kind: 'where', tokenIds: ['where', 'inner-category', 'equals', 'category'] },
      ])]],
    hints: ['数码和文具的价格水平不同，不能使用全表的统一平均值。', '子查询需要引用 p.category_id，保证比较对象始终来自同一个类别。'],
    explanations: { ...boundaries, select: '内层求均价，外层只返回商品名称。', from: 'products p 中的 p 用来让子查询引用当前商品。', where: '内层要限制为 p.category_id 对应的类别，外层使用严格大于比较。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-8', difficulty: 'hard', sourceReference: 'nowcoder-topic-240:grouped-membership', title: '找出订单数超过两笔的用户',
    prompt: '使用 IN 子查询返回订单数超过 2 笔的 users.name。恰好 2 笔不符合条件，不要求排序。',
    objective: '把 GROUP BY 与 HAVING 的分组筛选结果用于外层集合判断。',
    schema: [
      { name: 'users', columns: ['id', 'name'], sampleRows: [['1', '林墨'], ['2', '李宁'], ['3', '许言']] },
      { name: 'orders', columns: ['id', 'user_id'], sampleRows: [['O1', '1'], ['O2', '1'], ['O3', '1'], ['O4', '2'], ['O5', '2'], ['O6', '3']] },
    ],
    tokens: [query.select, field('name', 'name'), query.from, field('users', 'users'), query.where, field('id', 'id'),
      operator('in', 'IN'), ...subqueryTokens, field('orders', 'orders'), field('user-id', 'user_id'), query.groupBy, query.having,
      { id: 'count', label: 'COUNT(*)', kind: 'semantic' }, operator('greater', '>'), literal('two', '2'), operator('at-least', '>=', true)],
    acceptedAnswers: [[{ kind: 'select', tokenIds: ['select', 'name'] }, { kind: 'from', tokenIds: ['from', 'users'] },
      { kind: 'where', tokenIds: ['where', 'id', 'in'] },
      ...subqueryPattern([
        { kind: 'select', tokenIds: ['select', 'user-id'] }, { kind: 'from', tokenIds: ['from', 'orders'] },
        { kind: 'groupBy', tokenIds: ['group-by', 'user-id'] }, { kind: 'having', tokenIds: ['having', 'count', 'greater', 'two'] },
      ])]],
    hints: ['先按订单的 user_id 分组，才知道每位用户下了几笔订单。', '子查询应返回用户编号集合，门槛是大于 2，不是大于等于 2。'],
    explanations: { ...boundaries, select: '内层输出达标的用户编号，外层输出这些用户的姓名。', from: '外层读取 users，内层按 orders 统计。', where: 'IN 连接用户主键与内层返回的用户集合。', groupBy: '同一用户的订单进入同一组。', having: '只保留订单数严格大于 2 的组。' }, externalPracticeUrl: practiceUrl,
  },
  {
    id: 'subquery-9', difficulty: 'expert', sourceReference: 'nowcoder-topic-240:derived-table', title: '从汇总结果中筛出高消费客户',
    prompt: '先按 customer_id 汇总订单 amount，把汇总结果命名为 totals。依次返回客户编号和 total_amount，只保留总金额超过 200 的客户，按总金额降序。可以用 FROM 子查询或 WITH。',
    objective: '独立搭出汇总查询，用派生表或 WITH 将它接到外层查询。',
    schema: [{ name: 'orders', columns: ['id', 'customer_id', 'amount'], sampleRows: [['O1', '1', '120'], ['O2', '1', '100'], ['O3', '2', '200'], ['O4', '3', '300']] }],
    tokens: [query.select, query.from, query.where, query.groupBy, query.orderBy, queryStructure.with,
      ...subqueryTokens, { id: 'as', label: 'AS', kind: 'keyword' },
      field('customer-id', 'customer_id'), field('amount', 'amount'), field('orders', 'orders'),
      field('total-amount', 'total_amount'), field('totals', 'totals'),
      field('qualified-customer', 'totals.customer_id'), field('qualified-total', 'totals.total_amount'),
      { id: 'sum', label: 'SUM(□)', kind: 'semantic', slots: [{ id: '汇总金额字段', accepts: ['field'] }] },
      { id: 'avg', label: 'AVG(□)', kind: 'semantic', slots: [{ id: '平均金额字段', accepts: ['field'] }], distractor: true },
      query.comma, operator('greater', '>'), operator('at-least', '>=', true), literal('two-hundred', '200'),
      { id: 'desc', label: 'DESC', kind: 'keyword' }, { id: 'asc', label: 'ASC', kind: 'keyword', distractor: true }],
    acceptedAnswers: [
      ['qualified-customer', 'qualified-total'],
      ['customer-id', 'total-amount'],
    ].flatMap(([customer, amount]) => [
      ...[[], ['as']].map((aliasPrefix): ClausePattern[] => [
        customerTotalsProjection(customer, amount), { kind: 'from', tokenIds: ['from'] },
        ...subqueryPattern(totalsQuery, ...aliasPrefix, 'totals'),
        ...customerTotalsTail(amount),
      ]),
      [
        { kind: 'with', tokenIds: ['with', 'totals', 'as'] },
        ...subqueryPattern(totalsQuery),
        customerTotalsProjection(customer, amount), { kind: 'from', tokenIds: ['from', 'totals'] },
        ...customerTotalsTail(amount),
      ] satisfies ClausePattern[],
    ]),
    hints: ['单笔订单不足 200 的客户，也可能因多笔订单累计超过门槛。', '内层先产生 total_amount，外层再筛选和排序。用 WITH 时在内层前命名，用 FROM 子查询时在内层后命名。'],
    explanations: {
      with: 'WITH 先定义一个名为 totals 的临时查询结果，主查询可直接读取。',
      subqueryStart: '从这里开始拼接独立的汇总查询。',
      select: '汇总查询按客户给出 SUM(amount)，外层只输出客户编号和总金额。',
      from: '先读取 orders，再从按客户汇总的 totals 取数据。',
      groupBy: '按 customer_id 分组后，每位客户只有一行汇总结果。',
      subqueryEnd: '结束汇总查询，回到外层。如果使用 FROM 子查询，在这里给它起别名。',
      where: '在外层过滤已经汇总的数据，恰好 200 不符合条件。',
      orderBy: '按 total_amount 降序显示消费最高的客户。',
    },
    externalPracticeUrl: practiceUrl,
  },
]

export const advancedSubqueriesChapter: CourseChapter = { id: 'subqueries-advanced', title: '子查询进阶', accent: '#10b981', questions }
