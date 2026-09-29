export type ApiApp = (request: Request) => Promise<Response>

const jsonResponse = (body: unknown, status: number): Response => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
  },
})

export const createApiApp = (): ApiApp => async (request) => {
  const url = new URL(request.url)

  if (request.method === 'GET' && url.pathname === '/api/health') {
    return jsonResponse({ ok: true, service: 'sql-buddy-api' }, 200)
  }

  return jsonResponse({
    error: {
      code: 'not_found',
      message: '接口不存在',
    },
  }, 404)
}
