import { filteringChapter } from './chapters/filtering'
import { groupingChapter } from './chapters/grouping'
import { joinsChapter } from './chapters/joins'
import { subqueriesChapter } from './chapters/subqueries'
import { validateCourse } from './validate-course'
import type { CourseDefinition } from './types'

export const course: CourseDefinition = {
  version: 1,
  chapters: [filteringChapter, groupingChapter, joinsChapter, subqueriesChapter],
}

export { validateCourse }
export type { ClauseKind, ClausePattern, CourseChapter, CourseDefinition, SqlQuestion, SqlTokenDefinition, TokenKind } from './types'
