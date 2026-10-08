import { DIFFICULTY_LABELS } from '../course/difficulty'
import type { QuestionDifficulty } from '../course'

export const DifficultyBadge = ({ difficulty, id }: { readonly difficulty: QuestionDifficulty; readonly id?: string }) =>
  <span id={id} className="difficulty-badge" data-difficulty={difficulty}><span className="visually-hidden">难度：</span>{DIFFICULTY_LABELS[difficulty]}</span>
