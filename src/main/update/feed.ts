/**
 * RS_UPDATE_FEED: a stand-in for GitHub's API in tests. Taken only by the test identity or in CI, and only on this very
 * computer (127.0.0.1) – a variable left in the user's environment can never point the updates at a foreign server.
 */
export function updateFeed(kind: 'production' | 'development' | 'test', env: Record<string, string | undefined>): string | null {
  const text = env.RS_UPDATE_FEED?.trim().replace(/\/+$/, '')
  if (!text || (kind !== 'test' && env.CI !== 'true')) return null
  return /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(text) ? text : null
}
