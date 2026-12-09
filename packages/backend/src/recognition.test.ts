import { describe, expect, it } from 'vitest'

import { LIMIT_MS, recognisingFetch, UNREAD_PASS_CODE } from './recognition'

const READ = 'https://db.example/rest/v1/trips?select=*'

const refusal = () =>
  new Response(
    JSON.stringify({ code: UNREAD_PASS_CODE, message: 'not read yet', details: null, hint: null }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  )
const rows = () => new Response('[{"id":"t1"}]', { status: 200 })

/**
 * A fake Data API answering from a script of responses, and a fake clock.
 * The last response repeats once the script runs out.
 */
function setup(script: (() => Response)[], token: string | null = 'pass') {
  let clock = 1_000_000
  let sent = 0
  const seen: { authorization: string | null; body: unknown }[] = []
  const fakeFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({
      authorization: new Headers(init?.headers).get('Authorization'),
      body: init?.body,
    })
    const make = script[Math.min(sent, script.length - 1)]!
    sent++
    return make()
  }) as typeof fetch

  const guarded = recognisingFetch({
    getToken: async () => token,
    fetch: fakeFetch,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms
    },
  })
  return {
    guarded,
    seen,
    sent: () => sent,
    get clock() {
      return clock
    },
  }
}

describe('recognisingFetch', () => {
  it('sends once when the database reads the pass', async () => {
    const t = setup([rows])
    const response = await t.guarded(READ)
    expect(response.status).toBe(200)
    expect(t.sent()).toBe(1)
  })

  it('sends a refused request again until the database reads the pass', async () => {
    const t = setup([refusal, refusal, rows])
    const response = await t.guarded(READ)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([{ id: 't1' }])
    expect(t.sent()).toBe(3)
  })

  it('sends a write again with the same body', async () => {
    const t = setup([refusal, rows])
    await t.guarded(READ, { method: 'POST', body: '{"name":"Japan"}' })
    expect(t.seen.map((each) => each.body)).toEqual(['{"name":"Japan"}', '{"name":"Japan"}'])
  })

  it('gives up after the limit and hands back the refusal', async () => {
    const t = setup([refusal])
    const started = t.clock
    const response = await t.guarded(READ)
    expect(response.status).toBe(503)
    expect(((await response.json()) as { code: string }).code).toBe(UNREAD_PASS_CODE)
    expect(t.clock - started).toBeLessThanOrEqual(LIMIT_MS)
    expect(t.sent()).toBeGreaterThan(5)
  })

  it('does not send any other failure again', async () => {
    const t = setup([
      () => new Response('{"code":"42501","message":"denied"}', { status: 403 }),
    ])
    const response = await t.guarded(READ)
    expect(response.status).toBe(403)
    expect(t.sent()).toBe(1)
  })

  it('does not send again on a failure without a readable body', async () => {
    const t = setup([() => new Response('Bad gateway', { status: 502 })])
    expect((await t.guarded(READ)).status).toBe(502)
    expect(t.sent()).toBe(1)
  })

  it('carries the pass', async () => {
    const t = setup([rows], 'the-pass')
    await t.guarded(READ)
    expect(t.seen[0]!.authorization).toBe('Bearer the-pass')
  })

  it('fails as before when nobody is signed in', async () => {
    const t = setup([rows], null)
    await expect(t.guarded(READ)).rejects.toThrow()
    expect(t.sent()).toBe(0)
  })
})
