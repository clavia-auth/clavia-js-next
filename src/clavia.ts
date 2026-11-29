import "server-only";

import { type Clavia as CoreClavia, createClavia as createCoreClavia, type CurrentSession } from "@clavia-auth/core";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { type NextRequest, NextResponse } from "next/server";

import { type ClaviaNextOptions, coreOptions } from "./options.js";

/** The request header `proxy()` passes the requested path in, for `requireSession()` to return to. */
export const RETURN_TO_HEADER = "x-clavia-return-to";

/** The route handlers `routes()` gives, for `app/auth/[action]/route.ts`. */
export interface ClaviaRoutes {
  readonly GET: (request: Request) => Promise<Response>;
  readonly POST: (request: Request) => Promise<Response>;
}

/** What `proxy()` takes. */
export interface ProxyOptions {
  /**
   * The paths a browser reaches without a session: a pattern matched against the path, or a path matched
   * exactly. The routes of `routes()` are always public.
   */
  readonly public?: readonly (RegExp | string)[];
}

/** What `requireSession()` takes. */
export interface RequireSessionOptions {
  /**
   * Where to come back to once signed in: a local path. By default, the path `proxy()` saw for this request, or
   * `/` without a proxy.
   */
  readonly returnTo?: string;
}

/** Clavia for a Next.js App Router application. */
export interface NextClavia {
  /**
   * The route handlers of sign-in, the callback and sign-out, for `app/auth/[action]/route.ts` (or the folder of
   * `routes.base`): `GET {base}/sign-in`, `GET {base}/callback`, `POST {base}/sign-out`.
   *
   * @example
   * ```ts
   * // app/auth/[action]/route.ts
   * import { clavia } from "@/lib/clavia";
   *
   * export const { GET, POST } = clavia.routes();
   * ```
   */
  routes(): ClaviaRoutes;

  /**
   * The person signed in, their scopes and the application's data, or `null`. Never a token. In a server
   * component, a route handler or a server action.
   *
   * @example
   * ```tsx
   * const session = await clavia.session();
   * return session === null ? <a href="/auth/sign-in">Sign in</a> : <p>Hello, {session.person.name}</p>;
   * ```
   */
  session(): Promise<CurrentSession | null>;

  /**
   * The session, or a redirect to sign in that comes back here: what a page only signed-in people see starts
   * with.
   *
   * @example
   * ```tsx
   * export default async function Reports() {
   *   const { person } = await clavia.requireSession();
   *   return <h1>Reports for {person.name}</h1>;
   * }
   * ```
   */
  requireSession(options?: RequireSessionOptions): Promise<CurrentSession>;

  /**
   * The session's access token, refreshed first when it expires within a minute, or `null` when there is no
   * session or the issuer refused the refresh (the person signs in again). Server-side only, and never to be sent
   * to the browser.
   *
   * Server components render in parallel: the refresh happens under the session's lock, across processes, so
   * they make one refresh between them. No cookie changes, so a server component, which cannot set one, can
   * refresh.
   *
   * @example
   * ```ts
   * const token = await clavia.accessToken();
   * const reports = await fetch("https://reports.example.com/api", { headers: { Authorization: `Bearer ${token}` } });
   * ```
   */
  accessToken(): Promise<string | null>;

  /**
   * A `proxy.ts` that sends a browser without a session cookie to sign in, and back to the page it asked for.
   * A shortcut only: it reads no session, so a page still checks with `session()` or `requireSession()`. Only
   * `GET` and `HEAD` are redirected; anything else goes on, for its route to refuse.
   *
   * @example
   * ```ts
   * // proxy.ts
   * import { clavia } from "@/lib/clavia";
   *
   * export const proxy = clavia.proxy({ public: [/^\/$/, /^\/pricing/] });
   * export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
   * ```
   */
  proxy(options?: ProxyOptions): (request: NextRequest) => NextResponse;

  /** The `@clavia-auth/core` client underneath, for a request this package does not cover. */
  readonly core: CoreClavia;
}

/**
 * Clavia for a Next.js App Router application (clavia's `docs/design/sdks.md` §6): a backend for frontend on
 * `@clavia-auth/core`. Sessions are kept on the server, the browser holds an opaque handle in an `HttpOnly`
 * cookie, and no token ever reaches it.
 *
 * Options left out come from the environment (`CLAVIA_ISSUER`, `CLAVIA_CLIENT_ID`, `CLAVIA_CLIENT_SECRET`,
 * `CLAVIA_APP_URL`, `CLAVIA_SESSION_KEY`). They are read, and checked, at the first use, not when the module
 * loads, so `next build` needs none of them.
 *
 * @example
 * ```ts
 * // lib/clavia.ts
 * import { createClavia } from "@clavia-auth/next";
 * import { redisAttemptStore, redisSessionStore } from "@clavia-auth/core/redis";
 * import { Redis } from "ioredis";
 *
 * const redis = new Redis(process.env.REDIS_URL!);
 * export const clavia = createClavia({
 *   sessions: redisSessionStore(redis),
 *   attempts: redisAttemptStore(redis),
 *   audience: "https://reports.example.com",
 * });
 * ```
 */
export function createClavia(options: ClaviaNextOptions = {}): NextClavia {
  let made: CoreClavia | null = null;
  let base = "/auth";
  const core = (): CoreClavia => {
    if (made === null) {
      const settled = coreOptions(options);
      made = createCoreClavia(settled);
      base = (settled.routes?.base ?? "/auth").replace(/\/+$/, "");
    }

    return made;
  };

  /** The request a server component stands for, as the core reads it: its cookies alone. */
  const current = async (): Promise<Request> => {
    const jar = await cookies();
    const cookie = jar
      .getAll()
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");

    // The core reads the session cookie and nothing else; the URL is never looked at.
    return new Request("http://localhost/", cookie === "" ? {} : { headers: { Cookie: cookie } });
  };

  const session = async (): Promise<CurrentSession | null> => core().session(await current());

  return {
    routes: () => ({
      GET: (request) => core().handle(request),
      POST: (request) => core().handle(request),
    }),
    session,
    async requireSession(required = {}) {
      const found = await session();
      if (found !== null) {
        return found;
      }
      const returnTo = required.returnTo ?? (await headers()).get(RETURN_TO_HEADER) ?? "/";
      const signIn = `${base}/sign-in`;

      return redirect(isLocalPath(returnTo) ? `${signIn}?return_to=${encodeURIComponent(returnTo)}` : signIn);
    },
    accessToken: async () => core().accessToken(await current()),
    proxy(proxied = {}) {
      const patterns = proxied.public ?? [];

      return (request) => {
        const clavia = core();
        const url = request.nextUrl;
        const path = url.pathname;
        const returnTo = path + url.search;
        if (path === base || path.startsWith(`${base}/`) || isPublic(path, patterns)) {
          return NextResponse.next();
        }
        if (clavia.hasSessionCookie(request) || (request.method !== "GET" && request.method !== "HEAD")) {
          const forwarded = new Headers(request.headers);
          forwarded.set(RETURN_TO_HEADER, returnTo);

          return NextResponse.next({ request: { headers: forwarded } });
        }
        const signIn = new URL(`${base}/sign-in`, url.href);
        if (isLocalPath(returnTo)) {
          signIn.searchParams.set("return_to", returnTo);
        }

        return NextResponse.redirect(signIn, 303);
      };
    },
    get core() {
      return core();
    },
  };
}

function isPublic(path: string, patterns: readonly (RegExp | string)[]): boolean {
  return patterns.some((pattern) => (typeof pattern === "string" ? pattern === path : pattern.test(path)));
}

/**
 * A path inside the application, as `return_to` must be (§2, *Return path*): `/`, then not `/` or `\`, and no
 * control character. The core checks it again, and refuses anything else.
 */
function isLocalPath(value: string): boolean {
  // eslint-disable-next-line no-control-regex -- the control characters are what is refused
  return /^\/(?![/\\])[^\u0000-\u001f\u007f]*$/.test(value);
}
