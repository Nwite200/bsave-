export interface Env {
  DB: D1Database
}

export default {
  async fetch(): Promise<Response> {
    return new Response(JSON.stringify({ status: 'prototype-only', financialApi: false }), {
      headers: { 'content-type': 'application/json' },
    })
  },
}
