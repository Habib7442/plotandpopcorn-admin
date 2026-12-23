import "server-only";

/**
 * For page loads: returns the data, or throws so the panel's error boundary
 * shows a "Try again" screen. Keeps a failed query from looking like
 * "not found" or an empty list.
 */
export function must<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) {
    console.error(`[admin] couldn't load ${what}:`, result.error.message);
    throw new Error(`Couldn't load ${what}`);
  }
  return result.data;
}
