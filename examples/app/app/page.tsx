import { BASE_PATH } from "@/base-path";
import { clavia } from "@/lib/clavia";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await clavia.session();
  if (session === null) {
    return (
      <main>
        <p>Signed out.</p>
        <p>
          {/* A plain link and form leave Next's routing: the basePath is written in. */}
          <a href={`${BASE_PATH}/auth/sign-in`}>Sign in</a>
        </p>
      </main>
    );
  }
  const { person } = session;

  return (
    <main>
      <p id="person">
        Signed in as <strong>{person.name ?? person.email ?? person.sub}</strong> ({person.sub}).
      </p>
      <form method="post" action={`${BASE_PATH}/auth/sign-out`}>
        <button type="submit">Sign out</button>
      </form>
    </main>
  );
}
