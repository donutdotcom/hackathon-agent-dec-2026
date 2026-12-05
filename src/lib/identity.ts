// Keiki identifies a contact by phone (E.164), email, or a prefixed id like "tg:123".
export type Identity = { kind: "phone" | "email" | "telegram" | "other"; value: string };

export function parseIdentity(raw: string): Identity {
  const v = raw.trim();
  if (v.startsWith("tg:")) return { kind: "telegram", value: v.slice(3) };
  if (v.includes("@")) return { kind: "email", value: v.toLowerCase() };
  const digits = v.replace(/[^\d+]/g, "");
  if (/^\+?\d{7,15}$/.test(digits)) return { kind: "phone", value: digits.startsWith("+") ? digits : `+${digits}` };
  return { kind: "other", value: v };
}
