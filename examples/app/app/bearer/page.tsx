import { clavia, serverFetch } from "@/lib/clavia";

export const dynamic = "force-dynamic";

/**
 * A test-only probe (CLAVIA_EXAMPLE_PROBES=1), for the DPoP end-to-end test: it sends the session's access token to
 * the API (CLAVIA_EXAMPLE_API) as a plain `Bearer` token, without a proof, from the server, and shows the status the
 * API answered: never the token. A token bound to the session's key (RFC 9449) is refused that way, so a stolen
 * one is of no use. A real application never does this; `clavia.fetch()` is how it calls an API.
 */
export default async function Bearer() {
  const api = process.env.CLAVIA_EXAMPLE_API;
  if (process.env.CLAVIA_EXAMPLE_PROBES !== "1" || api === undefined || api === "") {
    return <p id="bearer">No probe here.</p>;
  }
  const token = await clavia.accessToken();
  if (token === null) {
    return <p id="bearer">No session.</p>;
  }
  const answer = await serverFetch(api, { headers: { Authorization: `Bearer ${token}` } });

  return <p id="bearer">The API answered {answer.status} to the token sent as Bearer.</p>;
}
