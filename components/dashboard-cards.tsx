import Image from "next/image";
import Link from "next/link";
import { BuildingIcon } from "@/components/icons";
import { CostKinds, type KindView } from "@/components/cost-kinds";
import { YearChange } from "@/components/year-change";
import { photoCardClass, tagClass, textLinkClass, useTagClass } from "@/lib/ui";

// The Dashboard's home card (dashboard v2) and the pieces the rentals timeline shares with it. Amounts come formatted,
// in the viewer's currency (money-rows.tsx).

// place: "Solna, Sweden", under the street on the photo.
export type PhotoInfo = { id: string; street: string; place: string; alt: string; photo: boolean; x: number; y: number; zoom: number };
type ChangeLabels = { changeUp: string; changeDown: string };
type Flow = { income: string; costs: string };

// A card's photo: the property's photo where its owner placed it (lib/photo.ts), with a fade at the bottom under the
// name, else the property page's dark ground with a faint building. The card clips it to its corners.
function PhotoLayer({ photo }: { photo: PhotoInfo }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-shade">
      {photo.photo ? (
        <>
          <Image
            src={`/properties/${photo.id}/photo`}
            alt={photo.alt}
            fill
            unoptimized
            sizes="(min-width: 1280px) 30vw, 100vw"
            className={`photo-fit photo-x-${photo.x} photo-y-${photo.y} photo-zoom-${photo.zoom}`}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-shade/75 to-shade/0 to-60%" />
        </>
      ) : (
        <div aria-hidden="true" className="absolute inset-y-0 right-4 flex items-center text-on-photo/10 *:size-24">
          <BuildingIcon />
        </div>
      )}
    </div>
  );
}

// The street (a card title) and "City, Country" under it, white on the photo.
function PhotoName({ photo }: { photo: PhotoInfo }) {
  return (
    <span className="relative flex min-w-0 flex-col">
      <span className="truncate text-xl font-semibold">{photo.street}</span>
      <span className="truncate text-sm opacity-85">{photo.place}</span>
    </span>
  );
}

// "Rent in €13,000 · Costs €6,029": each amount after its word (muted), income in green and costs in red.
export function Flows({ flow, words, className = "" }: { flow: Flow; words: { income: string; expenses: string }; className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-2.5 tabular-nums ${className}`}>
      <span className="whitespace-nowrap">
        <span className="text-muted">{words.income}</span> <span className="font-semibold text-good">{flow.income}</span>
      </span>
      <span className="whitespace-nowrap">
        <span className="text-muted">{words.expenses}</span> <span className="font-semibold text-danger">{flow.costs}</span>
      </span>
    </p>
  );
}

export type HomeView = {
  photo: PhotoInfo;
  tag: string;
  costs: string;
  // "≈ €1,131 a month · about €13,570 for the whole year"
  pace: string;
  change: number | null;
  vs: string;
  viewAll: { href: string; label: string } | null;
  kinds: KindView[];
  barLabel: string;
};

// A home's card: its photo on the left (on top on a phone) with its use, street and city; beside it what it cost so far
// this year (cobalt, like every figure), the pace and on the right the change against the same months last year (costs up
// in red) with its "vs" on the pace's line, or "No comparison yet"; then one bar split by kind and a line per kind with its amount and share, all readable without
// hovering. full: the only home card, as tall as its row; with two homes each is compact, without the notes and pace.
export function HomeCard({ home, full, labels }: { home: HomeView; full: boolean; labels: ChangeLabels & { costsSoFar: string; noComparison: string } }) {
  return (
    <article aria-label={home.photo.street} className={`${photoCardClass} sm:flex-row`}>
      <div className="relative flex min-h-40 flex-col justify-end p-5 text-on-photo sm:min-h-0 sm:w-2/5 sm:shrink-0">
        <PhotoLayer photo={home.photo} />
        <span className={useTagClass(true)}>{home.tag}</span>
        <PhotoName photo={home.photo} />
      </div>
      <div className={`flex min-w-0 flex-1 flex-col p-5 ${full ? "gap-4" : "gap-3"}`}>
        {/* As on a property's page (MoneyHero): the change on the right, its "vs" on the pace's line; View all above it. */}
        <div className="flex items-stretch justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm text-muted">{labels.costsSoFar}</p>
            <p className="text-3xl font-bold text-brand tabular-nums">{home.costs}</p>
            {full && <p className="text-sm text-muted">{home.pace}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end justify-between gap-2 text-sm">
            {home.viewAll ? (
              <Link href={home.viewAll.href} className={textLinkClass}>
                {home.viewAll.label}
              </Link>
            ) : (
              <span />
            )}
            <div className="flex flex-col items-end gap-1">
              {home.change !== null ? <YearChange percent={home.change} labels={labels} chip /> : <span className={tagClass}>{labels.noComparison}</span>}
              {home.change !== null && <span className="text-muted">{home.vs}</span>}
            </div>
          </div>
        </div>
        <CostKinds kinds={home.kinds} barLabel={home.barLabel} notes={full} roomy={full} />
      </div>
    </article>
  );
}
