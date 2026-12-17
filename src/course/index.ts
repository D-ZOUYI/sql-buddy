import { filteringChapter } from './chapters/filtering'
import { groupingChapter } from './chapters/grouping'
import { joinsChapter } from './chapters/joins'
import { subqueriesChapter } from './chapters/subqueries'
import { advancedFilteringChapter } from './chapters/advanced/filtering'
import { advancedGroupingChapter } from './chapters/advanced/grouping'
import { advancedJoinsChapter } from './chapters/advanced/joins'
import { advancedSubqueriesChapter } from './chapters/advanced/subqueries'
import { expressionsChapter } from './chapters/advanced/expressions'
import { reportingChapter } from './chapters/advanced/reporting'
import { windowsChapter } from './chapters/advanced/windows'
import { validateCourse } from './validate-course'
import { orderChapterByDifficulty } from './difficulty'
import type { CourseDefinition } from './types'

const deepFreeze = <Value>(value: Value): Value => {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const nestedValue of Object.values(value)) {
      deepFreeze(nestedValue)
    }
  }
  return value
}

export const course: CourseDefinition = deepFreeze({
  version: 1,
  chapters: [
    filteringChapter, groupingChapter, joinsChapter, subqueriesChapter,
    advancedFilteringChapter, advancedGroupingChapter, advancedJoinsChapter, advancedSubqueriesChapter,
    expressionsChapter, reportingChapter, windowsChapter,
  ].map(orderChapterByDifficulty),
})

export { validateCourse }
export type { ClauseKind, ClausePattern, CourseChapter, CourseDefinition, QuestionDifficulty, SqlQuestion, SqlTokenDefinition, TokenKind } from './types'
