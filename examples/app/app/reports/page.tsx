import { clavia } from "@/lib/clavia";

export const dynamic = "force-dynamic";

// A page only signed-in people see: the proxy sends anyone else to sign in, and requireSession() checks for real.
export default async function Reports() {
  const { person } = await clavia.requireSession();

  return <h1 id="reports">Reports for {person.name ?? person.sub}</h1>;
}
