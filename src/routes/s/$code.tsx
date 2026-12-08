import { createFileRoute, redirect } from "@tanstack/react-router";
import { decodeCode } from "@/lib/twitpic/shortlink";

/** Tiny share links: /s/<code> opens the video page. */
export const Route = createFileRoute("/s/$code")({
  beforeLoad: ({ params }) => {
    const id = decodeCode(params.code);
    if (!id) throw redirect({ to: "/" });
    throw redirect({ to: "/v/$id", params: { id }, statusCode: 301 });
  },
});
