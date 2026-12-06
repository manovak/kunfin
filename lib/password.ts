import { PASSWORD_MIN } from "./validate.ts";

// Common passwords and words people build them from; a password containing one is easy to guess whatever else it has.
const COMMON = ["password", "passwort", "lozinka", "qwerty", "123456", "111111", "abc123", "letmein", "welcome", "admin", "iloveyou", "kunfin"];

export type PasswordStrength = {
  level: 0 | 1 | 2 | 3 | 4; // 0 nothing typed; 1 weak, 2 fair, 3 good, 4 strong
  tooShort: boolean;
  common: boolean;
  hasName: boolean;
};

// How strong a new password looks, for the meter under New password (Settings → My account). Advice only: nothing is
// refused for it, the one rule is PASSWORD_MIN characters. Length counts most (8, 12, 16 characters), then how many
// kinds of characters it mixes (small and capital letters, numbers, anything else, a space included); a common
// password, or one with your own name or email in it, is easy to guess and counts less. own: the name and the email.
export function passwordStrength(password: string, own: string[] = []): PasswordStrength {
  if (!password) return { level: 0, tooShort: false, common: false, hasName: false };
  const length = [...password].length;
  const lower = password.toLowerCase();
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\p{N}/u, /[^\p{L}\p{N}]/u].filter((kind) => kind.test(password)).length;
  const varied = new Set(lower).size >= 4; // "aaaaaaaa1" mixes kinds but not characters
  const lengthPoints = length >= 16 ? 3 : length >= 12 ? 2 : length >= PASSWORD_MIN ? 1 : 0;
  const kindPoints = !varied ? 0 : kinds >= 3 ? 2 : kinds === 2 ? 1 : 0;
  const tooShort = length < PASSWORD_MIN;
  const common = COMMON.some((word) => lower.includes(word));
  const words = own.flatMap((text) => text.toLowerCase().split(/[\s@._+-]+/)).filter((word) => word.length >= 3);
  const hasName = words.some((word) => lower.includes(word));
  const points = lengthPoints + kindPoints;
  let level: PasswordStrength["level"] = points >= 4 ? 4 : points === 3 ? 3 : points === 2 ? 2 : 1;
  if (tooShort || common) level = 1;
  else if (hasName && level > 2) level = 2;
  return { level, tooShort, common, hasName };
}
