import { formatRoute } from '../app/hash-route'
import { ShowcaseLight } from './ShowcaseLight'
import { WelcomeShowcase, welcomeExercise } from './WelcomeShowcase'

const learningHref = `/${formatRoute({ kind: 'learn' })}`
const exerciseHref = `/${formatRoute({ kind: 'exercise', ...welcomeExercise })}`

const topics = [
  { keyword: 'WHERE', title: '筛选与排序' },
  { keyword: 'GROUP BY', title: '分组与汇总' },
  { keyword: 'JOIN', title: '多表关联' },
  { keyword: 'OVER()', title: '窗口函数' },
] as const

export const LandingPage = () => <>
  <header className="wrap masthead">
    <a className="brand" href="#top">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
      SQL搭子
    </a>
    <nav aria-label="网站导航">
      <a className="button nav-enter" href={learningHref}>进入学习路径 <span aria-hidden="true">→</span></a>
    </nav>
  </header>
  <main id="top">
    <section className="hero" aria-labelledby="hero-title">
      <ShowcaseLight />
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <p className="hero-topic">交互式 SQL 练习</p>
          <h1 id="hero-title"><span>学 SQL，</span><span>从点一下开始。</span></h1>
          <p className="hero-description">从一条筛选语句学起，跟着题目理解 SQL 的每个子句。</p>
          <a className="button button-primary" href={exerciseHref}>去网站练 SQL <span aria-hidden="true">→</span></a>
        </div>
        <WelcomeShowcase />
      </div>
    </section>
    <section className="course-section wrap" aria-labelledby="course-title">
      <h2 id="course-title">从筛选练到窗口函数</h2>
      <ol className="chapter-list">
        {topics.map(({ keyword, title }) => <li key={keyword}><code>{keyword}</code><h3>{title}</h3></li>)}
      </ol>
    </section>
  </main>
</>
