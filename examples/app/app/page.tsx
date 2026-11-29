import { clavia } from "@/lib/clavia";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await clavia.session();
  if (session === null) {
    return (
      <main>
        <p>Signed out.</p>
        <p>
          <a href="/auth/sign-in?return_to=/">Sign in</a>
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
      <form method="post" action="/auth/sign-out">
        <button type="submit">Sign out</button>
      </form>
    </main>
  );
}
