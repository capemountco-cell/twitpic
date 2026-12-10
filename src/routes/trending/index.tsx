import { createFileRoute, redirect } from "@tanstack/react-router";

/** /trending on its own opens today's ranking. */
export const Route = createFileRoute("/trending/")({
  beforeLoad: () => {
    throw redirect({ to: "/trending/$period", params: { period: "today" }, statusCode: 301 });
  },
});
