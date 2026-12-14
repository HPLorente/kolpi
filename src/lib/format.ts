export function getQrPayload(memberCode: string): string {
  return `kolpi:member:${memberCode}`;
}

export function formatDate(timestamp?: number): string {
  if (!timestamp) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(timestamp));
}

export function formatDateTime(timestamp?: number): string {
  if (!timestamp) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === "object" && "data" in err) {
    const data = (err as { data?: unknown }).data;
    if (typeof data === "string" && data.trim()) {
      return data;
    }
  }
  if (err instanceof Error && err.message) {
    const cleaned = err.message
      .replace(/^\[CONVEX [^\]]+\]\s*/i, "")
      .replace(/^Uncaught (ConvexError|Error):\s*/i, "")
      .replace(/\s+at handler.*$/is, "")
      .trim();
    if (cleaned.toLowerCase().includes("invalidsecret") || cleaned.toLowerCase().includes("invalid account")) {
      return "Invalid username/email or password.";
    }
    if (cleaned) return cleaned;
  }
  return fallback;
}
