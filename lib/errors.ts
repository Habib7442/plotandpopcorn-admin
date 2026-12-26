// Database errors that are meant for people start with a code and a colon
// (PRD 16): PUBLISH_BLOCKED:, LAST_ADMIN:, FORBIDDEN:, REDIRECT_CHAIN:. Show the text after the
// colon; anything else gets a generic message and is logged on the server.

const USER_FACING = ["PUBLISH_BLOCKED", "LAST_ADMIN", "FORBIDDEN", "REDIRECT_CHAIN", "BO_SOURCE", "BO_DATE", "OTT_SOURCE", "EDITION_LOCKED", "CHART_SOURCE", "ASSET_BEING_REMOVED"];

export function userMessage(error: unknown, fallback = "Something went wrong. Try again, or ask Habib to check the logs."): string {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error ?? "");

  for (const code of USER_FACING) {
    const prefix = `${code}:`;
    const at = message.indexOf(prefix);
    if (at !== -1) {
      const text = message.slice(at + prefix.length).trim();
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
  }

  console.error("[admin] unexpected error:", error);
  return fallback;
}
