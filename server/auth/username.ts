export interface NormalizedUsername {
  readonly display: string
  readonly key: string
}

const allowedUsername = /^[\p{Script=Han}A-Za-z0-9]+$/u

export const normalizeUsername = (input: string): NormalizedUsername => {
  if (typeof input !== 'string') throw new Error('invalid_username')

  const display = input.normalize('NFKC')
  const codePointCount = Array.from(display).length
  if (codePointCount < 2 || codePointCount > 20 || !allowedUsername.test(display)) {
    throw new Error('invalid_username')
  }

  return {
    display,
    key: display.replace(/[A-Z]/g, (letter) => letter.toLowerCase()),
  }
}
