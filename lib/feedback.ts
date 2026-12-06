// Send feedback (Help & feedback; docs/ui.md): a problem or an idea, sent as an email from the person's own mail app
// to kunfin's maker (FEEDBACK_EMAIL). What goes with it: the title and text as typed, and the page it came from, the
// version, the language, the device and the sender's first name only (the owner's choices, 14.11.2026). Nothing is
// stored in kunfin.

export const FEEDBACK_KINDS = ["problem", "idea"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type Feedback = { kind: FeedbackKind; title: string; text: string; page: string | null };
export type FeedbackError = "required" | "tooLong";
export type FeedbackErrors = Partial<Record<"kind" | "title" | "text", FeedbackError>>;

export const TITLE_MAX = 120;
export const TEXT_MAX = 5000;

// A page of the app it came from: a path on this site ("/properties/…/bills"), nothing else.
const isAppPath = (value: string) => /^\/(?![/\\])[^\s\\]{0,199}$/.test(value);

// The window's fields, checked before the mail app opens: a kind, a title and a text, each required and not too long.
export function parseFeedback(get: (name: string) => unknown): { ok: true; value: Feedback } | { ok: false; errors: FeedbackErrors } {
  const text = (name: string) => {
    const value = get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const kind = FEEDBACK_KINDS.find((k) => k === get("kind"));
  const title = text("title");
  const body = text("text");
  const page = text("page");
  const errors: FeedbackErrors = {};
  if (!kind) errors.kind = "required";
  if (!title) errors.title = "required";
  else if (title.length > TITLE_MAX) errors.title = "tooLong";
  if (!body) errors.text = "required";
  else if (body.length > TEXT_MAX) errors.text = "tooLong";
  if (!kind || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { kind, title, text: body, page: isAppPath(page) ? page : null } };
}

// "Safari · iPhone" from lib/devices.ts deviceName, none when neither is known.
export const deviceLabel = (device: { browser: string | null; system: string | null }) => [device.browser, device.system].filter(Boolean).join(" · ") || null;

// "Ana" from "Ana Horvat": only the first name goes with feedback.
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

// Where feedback goes, from every copy of kunfin: an email to kunfin's maker, written in the person's own mail app
// (feedbackMail): nothing is sent by the server and nothing needs setting up.
export const FEEDBACK_EMAIL = "support@kunfin.app";

// That email as a mailto: link: the subject "[kunfin] Problem: <title>", then the text and what came with it.
// shortcut: very long texts may be cut by some mail apps (mailto links are best under ~2000 characters); fine for a note.
export function feedbackMail(feedback: Feedback, sentWith: string[], to = FEEDBACK_EMAIL): string {
  const subject = `[kunfin] ${feedback.kind === "problem" ? "Problem" : "Idea"}: ${feedback.title}`;
  const body = [feedback.text, "", "---", ...(feedback.page ? [feedback.page] : []), ...sentWith].join("\n");
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
