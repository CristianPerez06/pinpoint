import { neonAuth } from '@/lib/backend/auth'

/**
 * The sign-in service, proxied through this site.
 *
 * The browser asks here for the Data API's pass (`/api/auth/token`), and the
 * service's cookies come back on this site's address, where they are
 * first-party. Server actions do not come through here; they call the service
 * directly from the server.
 */
export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return neonAuth().handler().GET(request, context)
}

export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return neonAuth().handler().POST(request, context)
}
