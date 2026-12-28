// Shared styles of the "Ledger" look. Colors come from the tokens in app/globals.css.
export const cardClass = "flex flex-col gap-4 rounded-3xl bg-surface p-5 shadow-card";
// The rent header at the top of Lease & rent (later Housing): a card tinted cobalt from its top left, the rent on the left
// and the year's months on the right; stacked on a phone and up to lg. A container, for figureClass.
export const heroCardClass = "@container flex flex-col gap-6 rounded-3xl bg-linear-to-br from-brand-soft to-surface to-60% p-5 shadow-card md:p-6 lg:flex-row lg:gap-8";
// A card's header: its title on the left, its own action top right (a 44 px button, or the 44 px year selector), at the
// same height and place in every card (docs/ui.md, Cards); a long title takes a second line, the action stays.
export const cardHeaderClass = "flex min-h-10 items-center justify-between gap-3";
// The line that opens a collapsed list (Ended (2) at the foot of Bills' fixed costs and of Insurance): 44 px, bold,
// with a › that turns down when it is open (its <details> is the group).
export const disclosureClass =
  "press flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold select-none [&::-webkit-details-marker]:hidden";
// A page's own title (h1): 24 px on a phone, 30 px from md. The property name over its photo is the one exception.
export const pageTitleClass = "text-2xl font-semibold tracking-tight md:text-3xl";
// A card's or header's main figure (docs/ui.md, Figures; 12.12.2026): 36 px bold, 30 px where its container is
// narrower than 288 px (a 320 px phone); cobalt, red for a loss (the owner's pick after seeing black on the demo,
// 12.12.2026). Its card (or the part it sits in) is the @container.
export const figureClass = (loss = false) => `text-3xl leading-tight font-bold tracking-tight tabular-nums @2xs:text-4xl ${loss ? "text-danger" : "text-brand"}`;
// A card's heading, in sentence case. Small tracked capitals are kept for capsLabelClass only.
export const sectionTitleClass = "text-xl font-semibold";
// Tracked capitals, kept for the sidebar's PROPERTIES heading (and, in cobalt, the tab row's OWNER / TENANT).
export const capsLabelClass = "text-xs font-bold uppercase tracking-wider text-muted";
// The OWNER / TENANT labels in the property's tab row: cobalt, so they don't read as one more (grey) tab.
export const tabGroupClass = "cursor-default pr-2 text-xs font-bold tracking-wider text-brand uppercase select-none";
export const labelClass = "flex flex-col gap-1.5 text-sm font-medium";
export const inputClass =
  "min-h-11 rounded-xl border border-control bg-surface-2 px-3.5 text-base text-ink outline-brand disabled:text-muted";
// Two button sizes in the whole app (docs/ui.md): 40 px for a page's, card's or dialog's own buttons (these two,
// dangerButtonClass, the year selector), 36 px to see with a 40 px area to tap for an action on one item or row. Each
// centres its label (inline-flex), so a link styled as a button (Open, Review) sits as a <button> does.
export const buttonClass =
  "press inline-flex min-h-10 items-center justify-center self-start rounded-full bg-primary px-5 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60";
// "Skip to content", first in each signed-in layout: hidden until tabbed to, then the primary button top left.
// (not-sr-only takes the padding away, so it is given back.)
export const skipLinkClass = `${buttonClass} sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:items-center focus:px-5`;
export const secondaryButtonClass =
  "press inline-flex min-h-10 items-center justify-center self-start rounded-full border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60";
// The buttons at the foot of a window or a question (Cancel and Save, Cancel and Remove): on a phone two equal halves side
// by side, from sm on the right in a row. A third (a window's Remove, Center) takes a full row under them on a phone.
export const buttonRowClass = "grid grid-cols-2 gap-2 *:w-full sm:flex sm:justify-end sm:*:w-auto";
// A step of the setup wizard: Back in the bottom left corner, Next (or the step's own button) in the right.
export const wizardButtonRowClass = `${buttonRowClass} sm:*:first:mr-auto`;
// That third one (or more: Move, Archive, Delete): on a phone one row under them, each growing to fill it and wrapping only
// when they don't fit, so the footer stays two rows; from sm first and pushed left.
export const buttonRowStartClass = "col-span-2 order-last flex flex-wrap gap-2 *:grow sm:order-none sm:mr-auto sm:*:grow-0";
// The smaller button for an action on one item: Edit, Remove on a row, a box or an item's card (also "Add documents"
// next to its heading): 36 px to see, 40 px to tap (the ::before around it). buttonClass and secondaryButtonClass stay
// for a page's, card's or dialog's own buttons.
export const smallButtonClass =
  "press relative inline-flex min-h-9 items-center justify-center self-start rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60 before:absolute before:-inset-0.5";
// smallButtonClass's look as a label inside a row that is itself the button (an amount, a rent or a provider in an Edit's
// history): it shows the row opens, and the whole row is the tap area.
export const rowEditClass = "inline-flex min-h-9 shrink-0 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink";
// smallButtonClass in red, for Delete among other small buttons (a property in Settings → Properties).
export const smallDangerButtonClass =
  "press relative inline-flex min-h-9 items-center justify-center self-start rounded-full bg-danger-soft px-4 text-sm font-semibold text-on-danger-soft hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 before:absolute before:-inset-0.5";
// A row that needs you (Coming up): on a soft background, blue, red once late (set with it). Inside a card with px-1 its
// box keeps 8 px from the card's edge, so their corners are concentric (24 = 16 + 8), and its text lines up with the
// card's px-5 rows at 24 px.
export const highlightRowClass = "mx-1 rounded-2xl px-4 py-3";
// A line that needs you (Coming up, Needs attention), by attentionTone: soft red once late, soft blue when due within 7
// days, white with a hairline after that.
export const attentionRowClass = { late: "bg-danger-soft", soon: "bg-brand-soft", plain: "bg-surface ring-1 ring-rule ring-inset" } as const;
// A row action on a compact line (Needs attention and Coming up's Review and Done): 36 px to see, 40 px to tap (the
// ::before around it), and at least 80 px wide, so Review and Done line up in a list.
export const chipButtonClass =
  "press relative inline-flex min-h-9 min-w-20 items-center justify-center rounded-full border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-2 before:absolute before:-inset-0.5";
// The × that removes a file from a tile or chip: 32 px to see, 40 px to tap.
export const xButtonClass =
  "relative flex size-8 shrink-0 items-center justify-center rounded-full font-semibold text-muted hover:bg-line hover:text-ink before:absolute before:-inset-1";
// A round 40 px control holding one symbol (‹ ›, an icon). roundButtonClass is the shape
// (the year switch's arrows inside their pill, the settings link); iconButtonClass also fills it (calendar arrows).
export const roundButtonClass = "press flex size-10 shrink-0 items-center justify-center rounded-full text-lg font-semibold";
export const iconButtonClass = `${roundButtonClass} bg-surface-2 text-ink hover:opacity-80 disabled:opacity-40`;
export const dangerButtonClass =
  "press inline-flex min-h-10 items-center justify-center self-start rounded-full bg-danger-soft px-5 font-semibold text-on-danger-soft hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";
// A small setting beside a page's title (the Dashboard's "Show amounts in"): a grey pill, 40 px, with its label and a
// bare drop-down (SelectBox, the label's one element) in ink, its chevron 16 px from the pill's edge as the label is.
export const pillSelectClass =
  "inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-surface-2 pr-0.5 pl-4 text-sm text-muted *:h-9 *:cursor-pointer *:rounded-full *:px-1 *:font-semibold *:text-ink";
// A month of rent (RentMonthTiles: Housing's Rent paid, Lease & rent's Rent received): a 56 px tile with the month alone,
// its colour the state (screen readers hear it): green paid, red not paid after its due day, blue due this month, white
// a later month, faint otherwise (lib/rent-payments.ts).
export const monthTileClass = (state: "paid" | "late" | "due" | "upcoming" | "none") =>
  `flex min-h-14 w-full items-center justify-center rounded-2xl px-1 text-center text-sm font-semibold capitalize ${
    {
      paid: "bg-good-soft text-on-good-soft",
      late: "bg-danger-soft text-on-danger-soft",
      due: "bg-brand-soft text-on-brand-soft",
      upcoming: "bg-surface text-muted ring-1 ring-line ring-inset",
      none: "bg-canvas text-muted ring-1 ring-rule ring-inset",
    }[state]
  }`;
// The company drop-down's button (CompanyMenu, Settings → Properties): the company as the sidebar's top left shows it
// (its 36 px tile and name), then a 16 px grey chevron as SelectBox's; 40 px tall, a grey pill only on hover. No label.
export const companyMenuButtonClass =
  "press company-menu-anchor inline-flex h-10 max-w-full min-w-0 items-center gap-2.5 rounded-full pr-3 pl-0.5 text-sm font-semibold text-ink hover:bg-surface-2";
// One item of a menu (the cost summary's + Add: components/add-menu.tsx): a full-width row, 40 px to tap.
// Every search on a page (SearchField, components/search-field.tsx): a white pill with Dashboard's fine border and shadow
// (sideActiveClass', shadow-card), the magnifier inside on the left; searchKeyClass, the key that jumps to it ("/") on the
// right, on a computer only (Help's search).
export const searchFieldClass = "relative flex items-center";
export const searchInputClass = "min-h-11 w-full rounded-full bg-surface pr-10 pl-11 text-base text-ink shadow-card outline-brand";
export const searchIconClass = "pointer-events-none absolute left-3.5 text-muted";
// A key to press, as a small outlined key ("/" beside the menu's Search); searchKeyClass places it in a search field.
// Hidden when keyboard shortcuts are off (Settings → My account → Accessibility).
export const keyHintClass = "rounded-md border font-sans border-control bg-surface px-1.5 text-xs font-semibold text-muted shortcuts-off:hidden!";
export const searchKeyClass = `pointer-events-none absolute right-3 hidden md:block ${keyHintClass}`;
// The app's search window (app/(app)/app-search.tsx): near the top on a computer, so its list grows downwards; on a phone
// a sheet from the top (the keyboard takes the bottom).
export const searchWindowClass =
  "mx-auto mt-16 mb-auto w-full max-w-xl rounded-3xl bg-surface p-0 text-ink shadow-card backdrop:bg-shade/50 max-sm:mt-0 max-sm:max-w-none max-sm:rounded-t-none";
// The list of matches under a search field (Help), over what follows: each a menuItemClass row, the one picked with the
// arrow keys optionActiveClass. Its rows never shrink (*:shrink-0): in a list that scrolls, a row with a minimum height
// (menuItemClass) would otherwise be squeezed to it and a two-line one would spill over the next.
export const dropdownClass = "absolute top-full right-0 left-0 z-30 mt-1 flex max-h-96 flex-col gap-0.5 overflow-y-auto rounded-2xl bg-surface p-1.5 shadow-card *:shrink-0";
export const optionActiveClass = "bg-surface-2";
export const menuItemClass = "flex min-h-10 w-full items-center rounded-xl px-3 text-left font-medium hover:bg-surface-2";
// One day in a day picker (DayPicker: the rent's due day): a numbered square, as the choice cards, 40 px to tap.
export const dayChoiceClass =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-control font-medium tabular-nums has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:text-on-brand-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand";
// A radio option card; the checked one is highlighted without any JavaScript.
export const choiceClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-control px-3.5 font-medium has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:text-on-brand-soft";
// choiceClass with an icon where the dot was: the radio inside stays (sr-only, so keys and screen readers work), and
// the picked card is cobalt-soft. Put iconChoiceIconClass on the icon (muted; on-brand-soft once picked). py-2: a long
// label wraps to two lines inside its card (two cards always side by side, on a phone too).
export const iconChoiceClass = `${choiceClass} group py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand`;
export const iconChoiceIconClass = "shrink-0 text-muted group-has-[:checked]:text-on-brand-soft";
// A muted second line under an icon choice card's name (the Add property wizard's starting cards); on-brand-soft once picked.
export const iconChoiceHintClass = "block text-sm font-normal text-muted group-has-[:checked]:text-on-brand-soft";
// The same card as a compact tile on a phone, so ten fit without scrolling (the wizard's starting cards, two across):
// the icon over the name, the muted line kept for screen readers only (iconTileHintClass); from sm as iconChoiceClass.
export const iconTileChoiceClass = `${iconChoiceClass} max-sm:flex-col max-sm:justify-center max-sm:gap-1.5 max-sm:px-2 max-sm:text-center max-sm:text-sm`;
export const iconTileHintClass = `${iconChoiceHintClass} max-sm:sr-only`;
// A dialog in steps: a row of segments right under its title, one per step; progressSegmentClass(true) for the done ones.
export const progressClass = "flex gap-1";
export const progressSegmentClass = (done: boolean) => `h-1 flex-1 rounded-full ${done ? "bg-brand" : "bg-line"}`;
// Each step's question at the top of its body (under the dialog's title, which stays the same), a muted hint under it.
export const stepTitleClass = "text-lg font-semibold";
// Short fields side by side with none left alone on a row (a property's details): a grid of 12, each field in
// fieldSpanClass(i, n). On a phone two a row, an odd count's last across the row; from md one row of up to four, five
// as 3 + 2, six as 3 + 3.
export const fieldGridClass = "grid grid-cols-12 gap-4";
export const fieldSpanClass = (i: number, n: number) =>
  `${n % 2 === 1 && n > 1 && i === n - 1 ? "col-span-12" : "col-span-6"} ${n === 5 ? (i < 3 ? "md:col-span-4" : "md:col-span-6") : n === 4 ? "md:col-span-3" : n >= 3 ? "md:col-span-4" : "md:col-span-6"}`;
// The small dialog that asks before something is lost (Remove's question, Discard your changes?): centred on a
// computer, a sheet from the bottom on a phone.
export const confirmDialogClass =
  "m-auto w-full max-w-md rounded-3xl bg-surface p-5 text-left text-base font-normal text-ink shadow-card backdrop:bg-shade/50 max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none md:p-6";
// A grey row inside a card: an item in a list, a label with its value, a note. One padding everywhere.
export const rowClass = "rounded-2xl bg-surface-2 px-4 py-2.5";
// A count to set (the Add property wizard's extras: − 2 +): a rowClass box whose first line (countLineClass) has the
// kind's icon and name left, − n + right; what depends on the count opens inside the box, under that line, its fields
// white (bg-surface), so they stand out on the grey as they do on a card. The − and +
// are countButtonClass: smallButtonClass's look as 36 px rounds (40 px to tap), each with MinusIcon or PlusIcon; at its
// limit aria-disabled (not disabled, which would drop the focus of the one just pressed).
export const countRowClass = `${rowClass} flex flex-col gap-3 [&_input]:bg-surface`;
export const countLineClass = "flex items-center justify-between gap-3 font-medium";
export const countButtonClass =
  "press relative flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-surface-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 before:absolute before:-inset-0.5";
// A grey tile with one figure and its label, in a grid of tiles (the Overview's numbers and return).
export const tileClass = "rounded-2xl bg-surface-2 p-3";
// A service's icon at the top of its card (Settings → Integrations): a 40 px grey square, the icon in cobalt.
export const iconTileClass = "flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-brand";
// A small grey label next to a name or heading: Co-tenant, Cancelled, Read-only.
// A link inside text or under a card ("How is this calculated?", "See what it cost"): cobalt and underlined, with a
// 40 px tall tap area around the 20 px line.
export const textLinkClass = "relative font-medium text-brand underline underline-offset-4 hover:text-ink before:absolute before:-inset-x-1 before:-inset-y-2.5";
export const tagClass = "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-xs font-semibold text-muted";
// A property's chips beside its street (its status, and a tag like "LGH 1203"): one size for both, 28 px, and as tall
// as the street's line on the photo from md (onPhoto: 36 px). Each adds its own colours.
export const propertyChipClass = (onPhoto: boolean) =>
  `inline-flex h-7 shrink-0 items-center rounded-full px-3 text-xs font-semibold ${onPhoto ? "md:h-9 md:px-4 md:text-sm" : ""}`;
// The same label on a grey row (rowClass), where the grey one wouldn't show.
export const rowTagClass = "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-semibold text-muted";
// A chart's tooltip and the soft highlight behind a bar (docs/ui.md, Charts), shown while the bar's or month's group
// is hovered, reached with the arrow keys (components/chart-keys.tsx), or tapped (focused) on a touch screen; a mouse goes
// by hover alone, so a click leaves no second tooltip.
// Not shown, it takes no room (hidden, not invisible): one near the edge made a 320 px phone's page scroll sideways.
export const chartTipClass =
  "pointer-events-none absolute bottom-full z-20 mb-3 hidden w-max flex-col gap-1 rounded-xl bg-surface px-3 py-2 text-xs text-ink shadow-card ring-1 ring-rule group-hover:flex group-focus-visible:flex pointer-coarse:group-focus:flex";
export const chartHighlightClass = "pointer-events-none absolute -z-10 rounded-xl bg-surface-2 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:group-focus:opacity-100";
// The soft band over a month of the line chart: see-through, so the line and its fade show through it.
export const chartBandClass = "pointer-events-none absolute rounded-xl bg-brand/10 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:group-focus:opacity-100";
// A card whose header is a property's photo (the Dashboard's home and rental cards): no padding, the photo to its edges.
export const photoCardClass = "flex min-w-0 flex-col overflow-hidden rounded-3xl bg-surface shadow-card";
// A property's use on its photo (the Dashboard's cards), top left: a small soft chip, blue for a rental, green for a home.
export const useTagClass = (home: boolean) =>
  `absolute top-3 left-3 inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold ${home ? "bg-home-soft text-on-home-soft" : "bg-brand-soft text-on-brand-soft"}`;
// A property's use as a tag in a table row (Settings → Properties), toned as the sidebar's dot: blue for a rental,
// green for a home, grey otherwise.
export const propertyUseTagClass = (status: "rented" | "home" | "empty") =>
  `inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold ${status === "rented" ? "bg-brand-soft text-on-brand-soft" : status === "home" ? "bg-home-soft text-on-home-soft" : "bg-surface-2 text-muted"}`;
// One choice of a filter above a list (the Properties page's uses): a 40 px pill, the picked one filled like a button.
export const filterChipClass = (picked: boolean) =>
  `press inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold ${picked ? "bg-primary text-on-primary" : "bg-surface-2 text-ink hover:bg-line"}`;
export const errorTextClass = "text-sm font-medium text-danger";
// A 6-digit code (two-step sign-in, docs/ui.md "Codes"): one field drawn as six boxes (components/code-field.tsx).
// A box with one of its three looks (never two, or their borders compete): codeBoxIdleClass, codeBoxActiveClass where
// the next digit goes while it has focus, codeBoxErrorClass after a wrong code.
export const codeBoxClass = "flex h-14 items-center justify-center rounded-xl font-mono text-2xl text-ink";
export const codeBoxIdleClass = "border border-control bg-surface-2";
export const codeBoxActiveClass = "border-2 border-brand bg-surface";
export const codeBoxErrorClass = "border-2 border-danger bg-surface-2";
export const okTextClass = "text-sm font-medium text-brand";
// A link in a side menu (the app's sidebar, the Settings menu): a 44 px pill on the page's ground; the current one is
// a white pill with a shadow.
export const sideLinkClass = "press flex min-h-11 items-center gap-3 rounded-full px-3.5";
export const sideActiveClass = "bg-surface font-semibold text-ink shadow-card";
export const sideIdleClass = "text-muted hover:text-ink";
// A link one level down in a side menu (Help's how-tos under their topic): 40 px, 14 px text; sideActiveClass or
// sideIdleClass with it, as sideLinkClass.
export const sideSubLinkClass = "press flex min-h-10 items-center rounded-full px-3.5 text-sm";
// A country's header in the sidebar's property list (properties in 2+ countries): tracked capitals as PROPERTIES', its
// count on the right; the whole 40 px row folds the country, a chevron appearing beside the count on hover (always once folded).
export const sideGroupClass =
  "group press flex min-h-10 w-full items-center gap-2 rounded-2xl px-3.5 text-left text-xs font-bold tracking-wider text-muted uppercase hover:bg-surface hover:text-ink";
// One row of a list of links on a phone (Settings): the icon, the label and a › on the right, 56 px to tap.
// A link in a list inside a card (Help home's topic cards, a how-to's Related): 40 px, 14 px text, a grey hover, as
// listLinkClass but for lists of several short lines.
export const compactLinkClass = "press flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-surface-2";
export const listLinkClass = "press flex min-h-14 items-center gap-3 rounded-2xl px-3 font-medium hover:bg-surface-2";
// A small status beside a card's title (Settings → Integrations): green once connected, blue when coming soon, red
// once something has run out (an invite link).
export const statusTagClass = (status: "connected" | "soon" | "ended") =>
  `inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold ${status === "connected" ? "bg-good-soft text-on-good-soft" : status === "soon" ? "bg-brand-soft text-on-brand-soft" : "bg-danger-soft text-on-danger-soft"}`;
// A step's number in a how-to (Help): a 28 px dark circle beside the step's text.
export const stepNumberClass = "flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-primary";
// Previous and Next under a how-to: a white tile each, the direction small and muted over the how-to's title.
export const pagerLinkClass = "press flex min-w-0 flex-1 flex-col gap-0.5 rounded-2xl bg-surface px-4 py-3 shadow-card hover:bg-surface-2";
// A card that invites an action, on soft blue instead of white (Help's "Something not working? Have an idea?"): its
// title (sectionTitleClass), a line and its buttons.
export const calloutCardClass = "flex flex-col gap-4 rounded-3xl bg-brand-soft p-5 text-on-brand-soft";
// A short note at the top of a page, on soft blue: a bold first line, then the text (Settings' "Coming soon").
export const noteClass = "flex flex-col gap-0.5 rounded-2xl bg-brand-soft px-4 py-3 text-sm wrap-anywhere text-on-brand-soft";
// The demo's line at the top of every page (DEMO_MODE=1, app/layout.tsx).
// From md it is one line, 40 px (--top-bar in globals.css), and stays at the top; the sidebars sit below it (below-bar).
export const demoBannerClass =
  "flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-brand-soft px-4 py-2 text-center text-sm text-on-brand-soft md:sticky md:top-0 md:z-30 md:h-10 md:flex-nowrap md:py-0";
// The same note in red, for a warning before something happens (changing the password signs you out everywhere).
export const warningClass = "flex flex-col gap-0.5 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-on-danger-soft";
// A check's outcome on its own line (Check a backup): green when all is well, soft blue when it works with a gap, red
// when it can't be used.
export const resultClass = (tone: "good" | "note" | "bad") =>
  `rounded-2xl px-4 py-3 text-sm font-semibold ${tone === "good" ? "bg-good-soft text-on-good-soft" : tone === "note" ? "bg-brand-soft text-on-brand-soft" : "bg-danger-soft text-on-danger-soft"}`;
// A few choices side by side in a grey pill, the picked one white (My account's language and appearance, which save at
// once): a radio group, each option a label around a hidden radio, 40 px to tap.
export const segmentedClass = "inline-flex max-w-full flex-wrap gap-1 rounded-full bg-surface-2 p-1";
export const segmentClass =
  "press flex min-h-10 cursor-pointer items-center rounded-full px-4 text-sm font-semibold text-muted has-[:checked]:bg-surface has-[:checked]:text-ink has-[:checked]:shadow-card has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand";
// The same switch on a grey row (an extra's Own | Rent), where the grey pill wouldn't show: a white pill with a hairline,
// the picked one filled like a button.
export const rowSegmentedClass = "inline-flex max-w-full flex-wrap gap-1 rounded-full bg-surface p-1 ring-1 ring-line ring-inset";
export const rowSegmentClass =
  "press flex min-h-10 cursor-pointer items-center rounded-full px-4 text-sm font-semibold text-muted has-[:checked]:bg-primary has-[:checked]:text-on-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand";
// The same pill as tabs between pages (Settings → Suppliers: Your suppliers | Directory): links, the current one white.
export const tabLinkClass = (current: boolean) =>
  `press flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ${current ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink"}`;
// A country in a grid of countries (Settings → Suppliers → Directory): a grey 56 px tile, its code, name and counts, ›.
export const countryTileClass = "press flex min-h-14 items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 hover:bg-line";
// A country's code as a small dark badge (HR) on its tile and its page.
export const countryCodeClass = "inline-flex h-6 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-on-primary";
// A row of a country's supplier list: a card of lines on a phone, a table row of 12 columns from sm (name 4, kind 2,
// region 2, website 2, action 2 wide), lines split by a hairline.
export const directoryRowClass = "flex flex-col gap-1 border-t border-rule py-3 first:border-t-0 sm:grid sm:grid-cols-12 sm:items-center sm:gap-3";
// A line with a small icon in front (a contractor's website, address, phone and email): the icon 16 px and faint.
export const iconLineClass = "flex min-w-0 items-center gap-2";
export const lineIconClass = "shrink-0 text-faint";
// One item of a list edited inside a dialog (a contractor's contact): an outlined box, its fields inside.
export const subCardClass = "flex flex-col gap-3 rounded-2xl border border-line p-3.5";
// A field that picks several from a list (a contractor's trades): it shows the picked ones as tags, and opens a list
// of tick boxes under it (checkboxClass).
export const multiSelectClass = `${inputClass} flex w-full cursor-pointer items-center justify-between gap-2 py-1.5 text-left`;
export const checkboxClass = "size-4 shrink-0 accent-brand";
// One line of a settings list (My account): what it is on the left (settingLabelClass, 192 px; above on a phone), its
// value, and its action on the right; lines split by a hairline.
export const settingRowClass = "flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-rule py-3 first:border-t-0";
export const settingLabelClass = "w-full text-sm text-muted sm:w-48 sm:shrink-0";
// The same line in a narrow window (a person's Edit in Members): the label always above, so the value has the width
// and its action goes under it when there is no room beside it.
export const settingLabelAboveClass = "w-full text-sm text-muted";
// A role picker (Settings → Members' grid, Invite): a grey pill like pillSelectClass, 40 px, one width, the text on the
// left and SelectBox's chevron at the right; no access a pale dashed outline.
export const roleSelectClass = (role: string) =>
  `min-h-10 w-36 cursor-pointer rounded-full border pl-4 text-left text-sm outline-brand ${role ? "border-transparent bg-surface-2 font-semibold text-ink" : "border-dashed border-control bg-surface text-muted"}`;
// A person's role as a tag (Members, the roles window, Waiting to join): Administrator dark, the others grey as tagClass.
export const roleTagClass = (role: string) =>
  `inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold ${role === "admin" ? "bg-primary text-on-primary" : "bg-surface-2 text-muted"}`;
// A company's tile (CompanyTile): its logo on white, or its initials on its colour, by the order companies were made.
export const COMPANY_COLORS = ["bg-company-1", "bg-company-2", "bg-company-3", "bg-company-4", "bg-company-5"] as const;
// The sidebar's two cards that open a menu: the company at the top (CompanySwitch), your name at the bottom (YouMenu).
// White on the page's ground with the current link's shadow, 56 px, the chevrons on the right; a grey hover.
export const sideCardClass =
  "press flex min-h-14 w-full min-w-0 items-center gap-3 rounded-2xl bg-surface py-2 pr-3 pl-2 text-left text-ink shadow-card hover:bg-surface-2";
// The same company on a phone (the top of Dashboard and Properties): its tile and name in a 44 px pill.
export const phoneCardClass =
  "press flex min-h-11 max-w-full min-w-0 items-center gap-2 self-start rounded-2xl bg-surface py-1 pr-3 pl-1 text-left font-semibold text-ink shadow-card";
// The menus those cards open (the browser's popover, side-menus in globals.css): a white list of menuItemClass rows.
export const sideMenuClass = "rounded-2xl border border-line bg-surface p-1 text-ink shadow-card";
// A hairline between a menu's groups (the companies, then Manage companies).
export const menuRuleClass = "mx-2 my-1 border-t border-line";
// A red count of what is late or due within 7 days in another company (the company menu), "9+" above nine.
export const countBadgeClass =
  "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-danger px-1.5 text-xs leading-none font-bold text-on-primary";
// The same news as a dot on the company card's tile, when another company has a count.
export const countDotClass = "absolute -top-1 -right-1 size-2.5 rounded-full bg-danger ring-2 ring-surface";
// Your initials in a 36 px circle (your name's card in the sidebar and the phone's You menu).
export const avatarClass = "flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-on-brand-soft";
// A dashed area to drop files on (Add documents, a logo or a property photo): blue while something is dragged over it.
export const dropAreaClass = (over: boolean) => `rounded-2xl border-2 border-dashed ${over ? "border-brand bg-brand-soft" : "border-line"}`;
// An on/off switch: a checkbox drawn as a 40 × 24 track with a knob (Settings → Notifications). Put it in a <label> with
// its text, so the whole row is the tap area.
export const switchClass =
  "relative h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-control outline-brand transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-surface after:transition-transform checked:bg-brand checked:after:translate-x-4 disabled:cursor-not-allowed disabled:opacity-60";
