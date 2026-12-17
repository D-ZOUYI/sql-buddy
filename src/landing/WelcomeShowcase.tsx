import { filteringChapter } from '../course/chapters/filtering'
import { referenceSolution } from '../course/reference-solution'

const question = filteringChapter.questions[0]
const clauses = referenceSolution(question).clauses
const minimumSalary = 8000
const resultCount = question.schema[0].sampleRows
  .filter(([, salary]) => Number(salary) > minimumSalary).length

export const welcomeExercise = { chapterId: filteringChapter.id, questionId: question.id }

export const WelcomeShowcase = () => <figure className="welcome-showcase" aria-label="筛选查询示例">
  <div className="showcase-stage">
    <div className="showcase-paper" aria-hidden="true" />
    <img className="showcase-art" src="/images/landing/sql-database.webp" alt="" width={704} height={704} />
    <div className="showcase-query">
      <p className="showcase-kicker">练习示例</p>
      <h2>{question.title}</h2>
      <p className="showcase-prompt">找出月薪超过 {minimumSalary} 的员工姓名。</p>
      <div className="showcase-code" role="group" aria-label="SQL 查询示例">
        {clauses.map(({ kind, sql }) => <code className="showcase-sql-line" key={kind}>
          {sql.split(' ').map((word, index) => <span key={index} data-keyword={index === 0}>{index > 0 && ' '}{word}</span>)}
        </code>)}
      </div>
    </div>
    <div className="showcase-result">
      <p><span className="showcase-check" aria-hidden="true">✓</span>查询结果 <span className="showcase-count">{resultCount} 行</span></p>
    </div>
  </div>
</figure>
