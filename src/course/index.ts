import { filteringChapter } from './chapters/filtering'
import { groupingChapter } from './chapters/grouping'
import { joinsChapter } from './chapters/joins'
import { subqueriesChapter } from './chapters/subqueries'
import { validateCourse } from './validate-course'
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
  chapters: [filteringChapter, groupingChapter, joinsChapter, subqueriesChapter],
})

export { validateCourse }
export type { ClauseKind, ClausePattern, CourseChapter, CourseDefinition, SqlQuestion, SqlTokenDefinition, TokenKind } from './types'
