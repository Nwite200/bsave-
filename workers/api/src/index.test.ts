import { describe, expect, it } from 'vitest'
import worker, { type Env } from './index'

const env = { ENVIRONMENT: 'test', SERVICE_VERSION: 'test' } as unknown as Env

describe('Budget S API skeleton', () => {
  it('reports health without touching financial data', async () => {
    const response = await worker.fetch(new Request('https://example.com/health'), env)
    expect(response.status).toBe(200)
    const body = await response.json() as { status: string; environment: string }
    expect(body.status).toBe('ok')
    expect(body.environment).toBe('test')
  })

  it('marks financial D1 as not approved', async () => {
    const response = await worker.fetch(new Request('https://example.com/api/migration/status'), env)
    const body = await response.json() as { database: { d1Approved: boolean; authSlice: boolean } }
    expect(body.database.d1Approved).toBe(false)
    expect(body.database.authSlice).toBe(true)
  })

  it('rejects unsupported methods and unknown paths', async () => {
    expect((await worker.fetch(new Request('https://example.com/health', { method: 'POST' }), env)).status).toBe(405)
    expect((await worker.fetch(new Request('https://example.com/api/loans'), env)).status).toBe(404)
  })
})
