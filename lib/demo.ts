// Whether this kunfin is the public demo (DEMO_MODE=1, demo.kunfin.app): made-up data loaded every night
// (lib/data/demo.ts), one-click demo logins on the sign-in page, and account changes, people, restore and file uploads
// switched off (refused in lib/data, locked on the screens). Server only: the browser gets it as useAppSettings().demo.
export const isDemo = (): boolean => process.env.DEMO_MODE === "1";
