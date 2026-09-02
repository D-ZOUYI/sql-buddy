import type { CourseChapter, SqlQuestion, SqlTokenDefinition } from '../course'
import { validateCourse } from '../course/validate-course'

export interface ChapterChallenge {
  readonly baseQuestion: SqlQuestion
  readonly question: SqlQuestion
}

export interface InvalidChapterChallenge {
  readonly baseQuestion: null
  readonly question: null
  readonly errors: readonly string[]
}

const seedHash = (seed: string | number): number => {
  const text = String(seed)
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const seededRandom = (seed: number): (() => number) => {
  let value = seed >>> 0
  return () => {
    value += 0x6D2B79F5
    let mixed = value
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A reproducible Fisher-Yates shuffle for a single challenge attempt. */
export const shuffleWithSeed = <Item,>(items: readonly Item[], seed: string | number): Item[] => {
  const shuffled = [...items]
  const random = seededRandom(seedHash(seed))
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]]
  }
  return shuffled
}

const foreignDistractor = (source: SqlQuestion, token: SqlTokenDefinition): SqlTokenDefinition => ({
  ...token,
  id: `challenge-${source.id}-${token.id}`,
  distractor: true,
})

/** IDs are deliberately excluded: learners cannot distinguish otherwise identical options. */
export const tokenOptionSignature = (token: SqlTokenDefinition): string => JSON.stringify([
  token.label,
  token.kind,
  token.startsClause ?? null,
  (token.slots ?? []).map((slot) => [slot.id, [...slot.accepts].sort()]),
])

/** The last lesson question is the challenge base; earlier distractors raise the difficulty. */
export const deriveChapterChallenge = (chapter: CourseChapter): ChapterChallenge | InvalidChapterChallenge => {
  const baseQuestion = chapter.questions.at(-1)
  if (!baseQuestion) return { baseQuestion: null, question: null, errors: [`Challenge needs a base question in chapter "${chapter.id}".`] }

  const seenIds = new Set(baseQuestion.tokens.map((token) => token.id))
  const seenOptions = new Set(baseQuestion.tokens.map(tokenOptionSignature))
  const additionalDistractors: SqlTokenDefinition[] = []
  for (const source of chapter.questions.slice(0, -1)) {
    for (const sourceToken of source.tokens.filter((token) => token.distractor)) {
      const signature = tokenOptionSignature(sourceToken)
      if (seenOptions.has(signature)) continue

      const token = foreignDistractor(source, sourceToken)
      const baseId = token.id
      let suffix = 2
      while (seenIds.has(token.id)) {
        token.id = `${baseId}-${suffix}`
        suffix += 1
      }
      seenOptions.add(signature)
      seenIds.add(token.id)
      additionalDistractors.push(token)
    }
  }
  const question: SqlQuestion = {
    ...baseQuestion,
    id: `challenge-${chapter.id}-${baseQuestion.id}`,
    title: `章节挑战：${baseQuestion.title}`,
    tokens: [...baseQuestion.tokens, ...additionalDistractors],
  }
  const errors = validateCourse({ version: 1, chapters: [{ ...chapter, questions: [question] }] })
  if (errors.length > 0) return { baseQuestion: null, question: null, errors: errors.map((error) => `chapter "${chapter.id}", challenge base "${baseQuestion.id}": ${error}`) }
  return { baseQuestion, question }
}
