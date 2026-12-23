export interface GitHubAppConfig {
  clientId: string;
  slug: string;
}

export function githubAppConfig(env: NodeJS.ProcessEnv = process.env): GitHubAppConfig | null {
  const clientId = env.BREWBOT_GITHUB_CLIENT_ID?.trim();
  const slug = env.BREWBOT_GITHUB_APP_SLUG?.trim();
  if (!clientId || !slug) return null;
  if (!/^[A-Za-z0-9.]+$/u.test(clientId) || !/^[a-z0-9-]+$/u.test(slug)) return null;
  return { clientId, slug };
}
