/// <reference types="vite/client" />

declare module 'node:fs' {
  export const readFileSync: (path: string, encoding: string) => string
}
