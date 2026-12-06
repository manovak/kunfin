"use client";

import { Fragment, useState } from "react";
import { usePathname } from "next/navigation";
import { NavLink } from "@/app/(app)/nav-link";
import { ChevronDownIcon } from "@/components/icons";
import { sideActiveClass, sideGroupClass, sideIdleClass, sideSubLinkClass } from "@/lib/ui";

// Help's topics in its menu (docs/ui.md, Help): each a folding header (sideGroupClass, as the sidebar's countries) with
// its how-tos under it. The topic you are reading starts open, the others folded; a click folds or opens one.
export function HelpTopics({ base, topics }: { base: string; topics: { id: string; title: string; articles: { id: string; title: string }[] }[] }) {
  const pathname = usePathname();
  const current = pathname.split("/help/")[1]?.split("/")[0];
  const [toggled, setToggled] = useState<string[]>([]);
  const toggle = (id: string) => setToggled((all) => (all.includes(id) ? all.filter((t) => t !== id) : [...all, id]));
  return (
    <div className="flex flex-col gap-1">
      {topics.map((topic) => {
        const open = (topic.id === current) !== toggled.includes(topic.id);
        return (
          <Fragment key={topic.id}>
            <button type="button" aria-expanded={open} onClick={() => toggle(topic.id)} className={sideGroupClass}>
              <span className="min-w-0 flex-1">{topic.title}</span>
              {/* As the countries' chevron: down while open, right once folded. */}
              <span className={`flex shrink-0 transition-transform *:size-4 ${open ? "" : "-rotate-90"}`}>
                <ChevronDownIcon />
              </span>
            </button>
            {open &&
              topic.articles.map((article) => (
                <NavLink key={article.id} href={`${base}/help/${topic.id}/${article.id}`} className={sideSubLinkClass} activeClassName={sideActiveClass} inactiveClassName={sideIdleClass}>
                  {article.title}
                </NavLink>
              ))}
          </Fragment>
        );
      })}
    </div>
  );
}
