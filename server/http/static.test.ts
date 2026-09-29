import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createStaticHandler } from './static'
import { setRequestRawUrl } from './request-context'

describe('production static handler', () => {
  it('serves the root document and assets with accurate MIME and HEAD headers', async () => {
    const root = await mkdtemp(join(tmpdir(), 'sql-buddy-static-'))
    await writeFile(join(root, 'index.html'), '<main>hello</main>', 'utf8')
    await writeFile(join(root, 'app.js'), 'console.log(1)', 'utf8')
    const handler = createStaticHandler(root)

    const html = await handler(new Request('http://test/'))
    expect(html.status).toBe(200)
    expect(html.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(html.headers.get('content-length')).toBe(String(Buffer.byteLength('<main>hello</main>')))
    await expect(html.text()).resolves.toBe('<main>hello</main>')

    const head = await handler(new Request('http://test/app.js', { method: 'HEAD' }))
    expect(head.status).toBe(200)
    expect(head.headers.get('content-type')).toBe('application/javascript; charset=utf-8')
    expect(head.headers.get('content-length')).toBe(String(Buffer.byteLength('console.log(1)')))
    await expect(head.text()).resolves.toBe('')

    const missingHead = await handler(new Request('http://test/missing.js', { method: 'HEAD' }))
    expect(missingHead.status).toBe(404)
    await expect(missingHead.text()).resolves.toBe('')
  })

  it('uses charset-aware MIME types for common text assets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'sql-buddy-static-'))
    await writeFile(join(root, 'notes.txt'), 'notes', 'utf8')
    await writeFile(join(root, 'feed.xml'), '<feed />', 'utf8')
    await writeFile(join(root, 'manifest.webmanifest'), '{}', 'utf8')
    const handler = createStaticHandler(root)

    await expect((await handler(new Request('http://test/notes.txt'))).headers.get('content-type'))
      .toBe('text/plain; charset=utf-8')
    await expect((await handler(new Request('http://test/feed.xml'))).headers.get('content-type'))
      .toBe('application/xml; charset=utf-8')
    await expect((await handler(new Request('http://test/manifest.webmanifest'))).headers.get('content-type'))
      .toBe('application/manifest+json; charset=utf-8')
  })

  it('rejects literal and encoded backslashes even when they would resolve inside root', async () => {
    const root = await mkdtemp(join(tmpdir(), 'sql-buddy-static-'))
    await mkdir(join(root, 'foo'))
    await writeFile(join(root, 'foo', 'bar.txt'), 'safe', 'utf8')
    const handler = createStaticHandler(root)

    const literal = new Request('http://test/foo\\bar.txt')
    setRequestRawUrl(literal, 'http://test/foo\\bar.txt')
    expect((await handler(literal)).status).toBe(404)

    const encoded = new Request('http://test/foo%5Cbar.txt')
    setRequestRawUrl(encoded, 'http://test/foo%5Cbar.txt')
    expect((await handler(encoded)).status).toBe(404)
  })

  it.each([
    '/%2e%2e/index.html',
    '/..%2findex.html',
    '/%2e%2e%5cindex.html',
    '/%252e%252e/index.html',
    '/%00index.html',
    '/%E0%A4%A/index.html',
  ])('rejects traversal or malformed path %s without leaking paths', async (path) => {
    const root = await mkdtemp(join(tmpdir(), 'sql-buddy-static-'))
    await writeFile(join(root, 'index.html'), 'safe', 'utf8')
    const handler = createStaticHandler(root)
    const request = new Request(`http://test${path}`)
    setRequestRawUrl(request, `http://test${path}`)
    const response = await handler(request)
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain(root)
  })

  it('rejects symlink escapes, directories, unknown files, and unsupported methods', async () => {
    const root = await mkdtemp(join(tmpdir(), 'sql-buddy-static-'))
    const outside = await mkdtemp(join(tmpdir(), 'sql-buddy-outside-'))
    await writeFile(join(root, 'index.html'), 'safe', 'utf8')
    await mkdir(join(root, 'assets'))
    await writeFile(join(outside, 'secret.txt'), 'secret', 'utf8')
    try {
      await symlink(join(outside, 'secret.txt'), join(root, 'escape.txt'))
    } catch {
      // Symlink tests are skipped on hosts where the process cannot create them.
    }
    const handler = createStaticHandler(root)
    expect((await handler(new Request('http://test/assets/'))).status).toBe(404)
    expect((await handler(new Request('http://test/missing.css'))).status).toBe(404)
    expect((await handler(new Request('http://test/', { method: 'POST' }))).status).toBe(404)
    expect((await handler(new Request('http://test/escape.txt'))).status).toBe(404)
  })
})
