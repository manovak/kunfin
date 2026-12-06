// The Dashboard's "Get started with kunfin" card (app/(app)/getting-started.tsx): steps that tick themselves from what
// the company has. Backup only for administrators, the only ones who can make one.
export const START_STEPS = ["property", "lease", "cost", "member", "backup"] as const;
export type StartStep = (typeof START_STEPS)[number];

// The card's steps, each done or not; null when it doesn't show: hidden (Hide), or every step done.
export function startCard(done: Record<StartStep, boolean>, admin: boolean, hidden: boolean): { step: StartStep; done: boolean }[] | null {
  if (hidden) return null;
  const steps = START_STEPS.filter((step) => admin || step !== "backup").map((step) => ({ step, done: done[step] }));
  return steps.every((s) => s.done) ? null : steps;
}

// "Only on first": the company you made first among those you own (an administrator: every active one).
export const firstCompany = <C extends { id: string; created_at: string }>(owned: C[]): C | undefined =>
  owned.reduce<C | undefined>((first, c) => (!first || c.created_at < first.created_at ? c : first), undefined);
