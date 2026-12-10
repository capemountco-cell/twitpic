import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/twitpic/AppShell";
import { Explore } from "@/components/twitpic/SeoPage";
import { weekLabel } from "@/lib/twitpic/article";
import { canonical, fetchWeeks } from "@/lib/twitpic/seo";
import { weekStart } from "../../../backend/twitpic-api/parse.ts";

const HEADING = "The 10 most viral videos on X, week by week";
const BLURB =
  "Every week, the ten videos that spread fastest on X, and what made each one take off, from the numbers.";

/** /articles: the weekly top-10 articles, newest first. */
export const Route = createFileRoute("/articles/")({
  loader: async () => {
    const current = weekStart(new Date());
    let weeks: string[] = [];
    try {
      weeks = await fetchWeeks();
    } catch {
      // The current week is listed anyway.
    }
    return { weeks: [current, ...weeks.filter((w) => w !== current)], current };
  },
  head: () => ({
    meta: [
      { title: `${HEADING} — xvideo` },
      { name: "description", content: BLURB },
      { property: "og:title", content: `${HEADING} — xvideo` },
      { property: "og:description", content: BLURB },
    ],
    links: [canonical("/articles")],
  }),
  component: ArticlesPage,
});

function ArticlesPage() {
  const { weeks, current } = Route.useLoaderData();
  return (
    <AppShell>
      <main className="mx-auto max-w-3xl px-4 pb-32 pt-6">
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight md:text-[34px]">
          {HEADING}
        </h1>
        <p className="mt-2 text-[15px] leading-6 text-muted-foreground">{BLURB}</p>
        <ol className="mt-6 divide-y divide-line/60 rounded-2xl border border-line/60">
          {weeks.map((w) => (
            <li key={w}>
              <Link
                to="/articles/$week"
                params={{ week: w }}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-surface"
              >
                <span className="text-[16px] font-semibold">
                  The 10 most viral videos on X: {weekLabel(w)}
                </span>
                {w === current && (
                  <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-0.5 text-[12px] font-bold text-primary">
                    This week
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ol>
        <Explore />
      </main>
    </AppShell>
  );
}
