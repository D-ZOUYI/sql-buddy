import { formatRoute } from '../app/hash-route'
import { filteringChapter } from '../course/chapters/filtering'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { TokenWall } from './TokenWall'
import { TokenWallShader } from './TokenWallShader'

const learningHref = `/${formatRoute({ kind: 'learn' })}`
const welcomeExercise = {
  chapterId: filteringChapter.id,
  questionId: filteringChapter.questions[0].id,
}
const exerciseHref = `/${formatRoute({ kind: 'exercise', ...welcomeExercise })}`

const features = [
  {
    title: '点选拼 SQL，不背语法',
    body: '点选令牌拼成查询，每一步都看得懂。',
  },
  {
    title: '错了有反馈，还会复习',
    body: '逐个子句指出问题，错题自动安排复习。',
  },
  {
    title: '成长看得见',
    body: '经验值、连续学习和每日任务。',
  },
] as const

const ArrowRight = () => <svg
  className="button-arrow"
  viewBox="0 0 16 16"
  width="16"
  height="16"
  aria-hidden="true"
  focusable="false"
>
  <path d="M2.5 8h10M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
</svg>

export const LandingPage = () => <>
  <header className="wrap masthead">
    <a className="brand" href="#top">
      <DatabaseBuddy />
      SQL搭子
    </a>
    <nav aria-label="网站导航">
      <a className="button button-primary" href={learningHref}>进入学习 <ArrowRight /></a>
    </nav>
  </header>
  <main id="top">
    <section className="hero" aria-labelledby="hero-title">
      <TokenWallShader />
      <div className="wrap hero-inner">
        <h1 id="hero-title"><span>学 SQL</span>{' '}<span>点着拼就会</span></h1>
        <div className="hero-actions">
          <a className="button button-primary" href={exerciseHref}>开始练 SQL <ArrowRight /></a>
          <a className="button button-secondary" href="#topics">看看练什么</a>
        </div>
      </div>
      <div className="wrap hero-stage"><TokenWall /></div>
    </section>
    <section id="topics" className="features wrap" aria-labelledby="features-title">
      <h2 id="features-title">练 SQL，其实可以很简单</h2>
      <ol className="feature-list" role="list">
        {features.map(({ title, body }, index) => (
          <li className={`feature-card feature-card--${index % 2 === 0 ? 'blue' : 'purple'}`} key={title}>
            <h3>{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ol>
    </section>
    <section className="cta-band wrap" aria-labelledby="cta-title">
      <div className="cta-band__inner">
        <h2 id="cta-title">从第一条查询开始。</h2>
        <a className="button button-dark" href={learningHref}>开始练习 <ArrowRight /></a>
      </div>
    </section>
  </main>
  <footer className="wrap footer">
    <p>SQL搭子 · 交互式 SQL 练习</p>
  </footer>
</>
