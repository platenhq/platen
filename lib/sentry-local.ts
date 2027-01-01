const LOCAL_HOST = /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;

interface ReportedEvent {
  request?: { url?: string; headers?: Record<string, string> };
}

/**
 * Leaves out of Sentry what a production build reports while it runs on a developer's computer,
 * where it would look like an error on the live site.
 */
export function dropLocalEvent<T extends ReportedEvent>(event: T): T | null {
  const { url, headers } = event.request ?? {};
  return [url, headers?.host].some((address) => address && LOCAL_HOST.test(address)) ? null : event;
}
