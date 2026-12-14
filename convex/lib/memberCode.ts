import type { GenericDatabaseReader } from "convex/server";

// Unambiguous uppercase alphabet (excludes 0, O, 1, I, L)
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;
const PREFIX = "PB";

function randomSegment(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

/**
 * Generates a unique human-readable membership ID (e.g. "PB-7K3M9Q")
 * verified against the users.by_memberCode index.
 */
export async function generateUniqueMemberCode(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: GenericDatabaseReader<any>,
): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = `${PREFIX}-${randomSegment()}`;
    const existing = await db
      .query("users")
      .withIndex("by_memberCode", (q) => q.eq("memberCode", candidate))
      .unique();
    if (!existing) {
      return candidate;
    }
  }
  throw new Error("Could not generate a unique member ID. Please try again.");
}

export function normalizeUsername(raw: string): {
  username: string;
  usernameLower: string;
} {
  const username = raw.trim();
  if (!/^[a-zA-Z0-9._-]{3,24}$/.test(username)) {
    throw new Error(
      "Username must be 3-24 characters and use only letters, numbers, '.', '_', or '-'.",
    );
  }
  return { username, usernameLower: username.toLowerCase() };
}

export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }
  return email;
}
