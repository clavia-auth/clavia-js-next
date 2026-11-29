import { clavia } from "@/lib/clavia";

export const dynamic = "force-dynamic";

/**
 * A page calling the API the session's token is for (CLAVIA_EXAMPLE_API), with clavia.fetch(): when the API asks
 * for a stronger sign-in, fetch() sends the browser through a step-up and back here.
 */
export default async function Api() {
  const api = process.env.CLAVIA_EXAMPLE_API;
  if (api === undefined || api === "") {
    return <p id="api">No API is configured (CLAVIA_EXAMPLE_API).</p>;
  }
  const answer = await clavia.fetch(api);

  return <p id="api">The API answered {answer.status}.</p>;
}
