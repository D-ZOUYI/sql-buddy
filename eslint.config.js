import typescriptParser from '@typescript-eslint/parser'

export default [
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: typescriptParser },
    rules: { 'no-debugger': 'error' },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/progress/**', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            regex: '(?:^|/)progress/growth/(?:ledger|rewards|shop|streak)(?:\\.[cm]?[jt]s)?$',
            message: 'Use the progress provider for reward and ledger changes.',
          },
          {
            regex: '(?:^|/)progress/quests/daily-quests(?:\\.[cm]?[jt]s)?$',
            importNames: ['claimDailyQuests'],
            message: 'Claim rewards through the progress provider transaction.',
          },
          {
            regex: '(?:^|/)progress/rules(?:\\.[cm]?[jt]s)?$',
            importNames: ['submitProgress', 'recordSubmission', 'recordHint', 'finishChallenge', 'completeChallenge'],
            message: 'Record submissions through the progress provider transaction.',
          },
        ],
      }],
    },
  },
]
