import { clavia } from "@/lib/clavia";

export const dynamic = "force-dynamic";

/** Whether this browser's session still opens: what the end-to-end test asks after a back-channel logout. */
export async function GET(): Promise<Response> {
  return Response.json({ signedIn: (await clavia.session()) !== null }, { headers: { "Cache-Control": "no-store" } });
}
