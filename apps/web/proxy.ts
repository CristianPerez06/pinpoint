import type { NextRequest } from 'next/server'

import { neonAuth } from '@/lib/backend/auth'

/**
 * Runs before every matched request.
 *
 * Neon's integration renews the session cookie here, where a response can still
 * set cookies — server components cannot, so without this a session would end at
 * an arbitrary moment instead of lasting while it is used. It also sends a
 * request without a session to sign-in before any page renders; the guards in
 * `lib/auth/guards.ts` check again, and say *which* account it is.
 *
 * Public: sign-in itself, creating an account, the three reset screens, and the
 * map's tile worker in `public/maplibre/`, which a signed-out screen never
 * draws but which must not answer with a redirect either. `/api/auth` is public
 * already.
 *
 * Next 16 renamed this convention from `middleware` to `proxy`; the old name
 * still works but warns at build time.
 */
export default async function proxy(request: NextRequest) {
  return neonAuth().middleware({
    loginUrl: '/login',
    publicRoutes: ['/signup', '/forgot-password', '/maplibre'],
  })(request)
}

export const config = {
  /** Everything except static assets. */
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
