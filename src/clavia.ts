import "server-only";

import {
  type Clavia as CoreClavia,
  createClavia as createCoreClavia,
  createClaviaPerIssuer,
  type CurrentSession,
  isStepUpRequired,
} from "@clavia-auth/core";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { type NextRequest, NextResponse } from "next/server";

import { basePathOf, type ClaviaNextOptions, coreOptions, perIssuerOptions, underBasePath } from "./options.js";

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
  /**
   * The address the person will sign in with, so Clavia's page opens with its field filled in (`login_hint`,
   * OpenID Connect Core §3.1.2.1). A hint and nothing else: `@clavia-auth/core` passes on an address of at most
   * 254 characters and drops anything else, the issuer decides what to do with it, and no sign-in is ever
   * refused over one. A step-up carries none: the person is already signed in.
   */
  readonly loginHint?: string;
}

/** Clavia for a Next.js App Router application. */
export interface NextClavia {
  /**
   * The route handlers of sign-in, the callback, sign-out and back-channel logout, for `app/auth/[action]/route.ts`
   * (or the folder of `routes.base`): `GET {base}/sign-in`, `GET {base}/callback`, `POST {base}/sign-out` and
   * `POST {base}/backchannel-logout`.
   *
   * Register `{appUrl}{base}/backchannel-logout` as the client's back-channel logout URI at Clavia: when a person's
   * session ends there (an operator, a deactivation, a directory), Clavia posts a signed logout token to it, server
   * to server, and every session of that person's Clavia session ends here too (Back-Channel Logout 1.0). The token
   * is checked by `@clavia-auth/core`, and accepted once (`replayCache`).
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
   * A page that knows which address the person will use says so with `loginHint`, and Clavia's page opens with
   * its field filled in (OpenID Connect Core §3.1.2.1).
   *
   * @example
   * ```tsx
   * export default async function Reports() {
   *   const { person } = await clavia.requireSession();
   *   return <h1>Reports for {person.name}</h1>;
   * }
   * ```
   *
   * @example
   * ```tsx
   * // An invitation names the address it was mailed to: the person signs in without typing it again.
   * export default async function Invitation({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
   *   const { email } = await searchParams;
   *   await clavia.requireSession({ loginHint: email });
   *   redirect("/reports");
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
   * The session's ID token, compact, as Clavia returned it at sign-in or at the last refresh that brought one, or
   * `null` without a session. It reads the session as `session()` does and refreshes nothing: an ID token past its
   * `exp` is still returned, since it still records the sign-in (OpenID Connect Core §2). Server-side only, like
   * `accessToken()`: this module imports `server-only`, so a client component cannot import it.
   *
   * An ID token proves the sign-in to this application (its `aud` is the client) and is not a credential for an
   * API: call an API with `accessToken()` or `fetch()`. It is for showing a person their own sign-in, or for an
   * `id_token_hint` (OpenID Connect Core §3.1.2.1).
   *
   * A refresh that returns an ID token is held to OpenID Connect Core §12.2 by `@clavia-auth/core`: one that passes
   * replaces the session's, one that fails ends the session (`onRefreshRefused` is told), and a refresh that returns
   * none keeps the one the session has.
   *
   * @example
   * ```tsx
   * import { decodeJwt } from "jose";
   *
   * export default async function MySession() {
   *   const idToken = await clavia.idToken();
   *   if (idToken === null) {
   *     redirect("/auth/sign-in");
   *   }
   *   // Who signed in, and when: claims the core has already checked. Never render the token itself.
   *   const { sub, auth_time } = decodeJwt(idToken);
   *   return <p>{sub} signed in at {new Date(Number(auth_time) * 1000).toLocaleString()}</p>;
   * }
   * ```
   */
  idToken(): Promise<string | null>;

  /**
   * Calls an API with the session's access token: `fetch(input, init)`, with `Authorization` added, the token
   * refreshed first when due, and a DPoP proof when `dpop` is on. Server-side only; the token never reaches the
   * browser, and no redirect is followed.
   *
   * Resolves with the API's answer, a refusal included. Without a session, it sends the person to sign in, as
   * `requireSession()` does. When the API asks for a stronger sign-in (RFC 9470), it sends the person to sign in
   * again at the level the API names, and back to the page they were on: Clavia asks for one more factor, then the
   * call is made again by the page. "The page they were on" is the path `proxy()` saw, `returnTo` when given, or
   * `/`.
   *
   * @example
   * ```tsx
   * export default async function Reports() {
   *   const answer = await clavia.fetch("https://reports.example.com/api/reports");
   *   const reports: Report[] = await answer.json();
   *   return <ReportList reports={reports} />;
   * }
   * ```
   */
  fetch(input: string | URL | Request, init?: RequestInit, options?: RequireSessionOptions): Promise<Response>;

  /**
   * A `proxy.ts` that sends a browser without a session cookie to sign in, and back to the page it asked for.
   * A shortcut only: it reads no session, so a page still checks with `session()` or `requireSession()`. Only
   * `GET` and `HEAD` are redirected; anything else goes on, for its route to refuse. The routes of `routes()` are
   * never redirected, back-channel logout included: Clavia posts to it without a cookie.
   *
   * For a request it lets through, it tells the page which path was asked for, so `requireSession()` and
   * `fetch()` send the person back there after signing in, or after a step-up.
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
 * Under `next.config`'s `basePath`, pass the same `basePath` (`/dashboard`): paths given stay written without it.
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
  // The routes' base and the basePath, as the application's pages write paths (without the basePath).
  let base = "/auth";
  let basePath = "";
  const { issuerFor } = options;
  const core = (): CoreClavia => {
    if (made === null) {
      basePath = basePathOf(options);
      made =
        issuerFor === undefined
          ? createCoreClavia(coreOptions(options))
          : createClaviaPerIssuer(perIssuerOptions({ ...options, issuerFor }));
      base = (options.routes?.base ?? "/auth").replace(/\/+$/, "");
    }

    return made;
  };

  /**
   * The request a route handler was given, as the core reads it: under the basePath. Next hands a route handler its
   * URL without the basePath, while the core's routes, and the addresses it sends the browser to, carry it. A sign-in
   * with no `return_to` comes back to the application's first page, not to the root of the host.
   */
  const routed = async (request: Request): Promise<Request> => {
    if (basePath === "" && issuerFor === undefined) {
      return request;
    }
    const url = new URL(request.url);
    if (issuerFor !== undefined) {
      atHost(url, request.headers.get("host"));
    }
    if (basePath !== "" && url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`)) {
      url.pathname = `${basePath}${url.pathname}`;
    }
    if (basePath !== "" && url.pathname === `${basePath}${base}/sign-in` && !url.searchParams.has("return_to")) {
      url.searchParams.set("return_to", basePath);
    }
    if (url.href === request.url) {
      return request;
    }
    const body = request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer();

    return new Request(url, { method: request.method, headers: request.headers, body, signal: request.signal });
  };

  /**
   * The request a server component stands for, as the core reads it: its cookies, and, with several issuers, the
   * host it came on, which chooses the issuer.
   */
  const current = async (): Promise<Request> => {
    const jar = await cookies();
    const cookie = jar
      .getAll()
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    // With one issuer, the core reads the session cookie and nothing else; the URL is never looked at.
    const url = new URL("http://localhost/");
    if (issuerFor !== undefined) {
      atHost(url, (await headers()).get("host"));
    }

    return new Request(url, cookie === "" ? {} : { headers: { Cookie: cookie } });
  };

  const session = async (): Promise<CurrentSession | null> => core().session(await current());

  /**
   * Where to come back to after signing in, as the browser sees it (under the basePath): the path given, the path
   * the proxy saw, or `/`, each written as the application's pages write paths.
   */
  const comeBackTo = async (given: string | undefined): Promise<string | null> => {
    const returnTo = given ?? (await headers()).get(RETURN_TO_HEADER) ?? "/";

    return isLocalPath(returnTo) ? underBasePath(basePath, returnTo) : null;
  };

  // Next's redirect() adds the basePath to the path it is given, so the sign-in route goes without it; the
  // `return_to` the core reads carries it.
  const signIn = async (options: RequireSessionOptions): Promise<never> => {
    const returnTo = await comeBackTo(options.returnTo);
    const asked = [
      ...(returnTo === null ? [] : [`return_to=${encodeURIComponent(returnTo)}`]),
      // Passed on as it was given: the core keeps a usable hint and drops the rest (§5.1).
      ...(options.loginHint === undefined ? [] : [`login_hint=${encodeURIComponent(options.loginHint)}`]),
    ];
    const path = `${base}/sign-in`;

    return redirect(asked.length === 0 ? path : `${path}?${asked.join("&")}`);
  };

  return {
    routes: () => ({
      GET: async (request) => core().handle(await routed(request)),
      POST: async (request) => core().handle(await routed(request)),
    }),
    session,
    async requireSession(required = {}) {
      const found = await session();

      return found ?? signIn(required);
    },
    accessToken: async () => core().accessToken(await current()),
    idToken: async () => core().idToken(await current()),
    async fetch(input, init, options = {}) {
      let answer: Response | null;
      try {
        answer = await core().fetch(await current(), input, init);
      } catch (error) {
        if (!isStepUpRequired(error)) {
          throw error;
        }
        const returnTo = await comeBackTo(options.returnTo);

        // Back to the page after the step-up; without a local path to return to, to the first page.
        return redirect(error.signInPath(returnTo ?? underBasePath(basePath, "/"), base));
      }

      return answer ?? signIn(options);
    },
    proxy(proxied = {}) {
      const patterns = proxied.public ?? [];

      return (request) => {
        const clavia = core();
        const url = request.nextUrl;
        // Without the basePath, as Next gives it to a proxy.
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
        // An absolute URL, to which Next adds nothing: the basePath is written in.
        const signIn = new URL(`${basePath}${base}/sign-in`, url.href);
        if (isLocalPath(returnTo)) {
          signIn.searchParams.set("return_to", underBasePath(basePath, returnTo));
        }

        return NextResponse.redirect(signIn, 303);
      };
    },
    get core() {
      return core();
    },
  };
}

/**
 * `url` moved to the host the browser asked for (the request's `Host`), so `issuerFor` chooses by it: `https`, but
 * `http` for a loopback name in development. A `Host` that is no host leaves `url` as it is, and `issuerFor` decides.
 */
function atHost(url: URL, host: string | null): void {
  if (host === null || host === "" || !URL.canParse(`http://${host}/`)) {
    return;
  }
  const at = new URL(`http://${host}/`);
  if (at.pathname !== "/" || at.username !== "" || at.password !== "" || at.search !== "" || at.hash !== "") {
    return;
  }
  url.protocol = ["localhost", "127.0.0.1", "[::1]"].includes(at.hostname) ? "http:" : "https:";
  // The host and its port, apart: setting `host` without a port keeps the URL's own (the URL Standard), so a route
  // handler's `http://…:3000` would keep `:3000` behind a proxy that sends `Host: management.example.com`.
  url.hostname = at.hostname;
  url.port = at.port;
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
