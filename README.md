# Clavia JS for Next.js

`@clavia-auth/next` · not published yet

Sign people in with [Clavia](https://github.com/clavia-auth/clavia) from a Next.js App Router application, as a backend for frontend on [`@clavia-auth/core`](https://github.com/clavia-auth/clavia-js-core): the session lives on the server, the browser holds an opaque handle in an `HttpOnly` cookie, and no token ever reaches it. Next.js 16 and later, on Node.js.

```bash
npm install @clavia-auth/next @clavia-auth/core ioredis
```

## Sign-in in four files

```ts
// lib/clavia.ts
import { createClavia } from "@clavia-auth/next";
import { redisAttemptStore, redisReplayCache, redisSessionStore } from "@clavia-auth/core/redis";
import { Redis } from "ioredis";

const redis = new Redis(process.env.REDIS_URL!);
export const clavia = createClavia({
  sessions: redisSessionStore(redis),
  attempts: redisAttemptStore(redis),
  replayCache: redisReplayCache(redis), // back-channel logout tokens, each accepted once
  audience: "https://reports.example.com", // the one API the access token is for, if any
});
```

```ts
// app/auth/[action]/route.ts: sign-in, callback, sign-out, back-channel logout
import { clavia } from "@/lib/clavia";

export const { GET, POST } = clavia.routes();
```

```ts
// proxy.ts (optional): a browser without a session cookie is sent to sign in; a shortcut only
import { clavia } from "@/lib/clavia";

export const proxy = clavia.proxy({ public: [/^\/$/, /^\/pricing/] });
export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
```

```tsx
// a server component, a route handler, a server action
const session = await clavia.session(); // { person, scopes, data } | null, never a token
const { person } = await clavia.requireSession(); // or a redirect to sign in, and back
const token = await clavia.accessToken(); // string | null: call your API from the server
const idToken = await clavia.idToken(); // string | null: the sign-in's record, refreshes nothing
const answer = await clavia.fetch("https://reports.example.com/api/reports"); // the token attached, step-up handled
```

- **Configuration** comes from the environment unless given: `CLAVIA_ISSUER`, `CLAVIA_CLIENT_ID`, `CLAVIA_CLIENT_SECRET` or `CLAVIA_CLIENT_KEY`, `CLAVIA_APP_URL` (the application's origin) and `CLAVIA_SESSION_KEY` (32 random bytes, base64url; several, comma-separated, to rotate). Everything is read and checked at the first use, so `next build` needs none of it.
- **A key instead of a secret** (`private_key_jwt`): `clientKey`, or `CLAVIA_CLIENT_KEY` (a private JWK, as JSON), for a client registered with `private_key_jwt`; every call to Clavia is then authenticated by a short assertion signed with it. `@clavia-auth/core`'s `clientPublicKeys(key)` gives the set to publish at the client's `jwks_uri`.
- **Several issuers** (a multi-tenant application, each tenant on its own host): `issuerFor(request)` names the issuer, the application's origin and, if it differs, the client for the host of each request, or `null` (`404`, no session). `issuer` and `appUrl` are then each request's; routes, server components and `fetch()` follow the request's `Host`, and a session is served on the host it was made on alone.

  ```ts
  export const clavia = createClavia({
    clientId: "clavia-dashboard", // and CLAVIA_CLIENT_KEY
    basePath: "/dashboard",
    issuerFor: (request) => {
      const host = new URL(request.url).hostname; // management.{tenant}.example.com
      return /^management\.([a-z0-9-]+\.)?example\.com$/.test(host)
        ? { issuer: `https://${host.replace(/^management\./, "auth.")}`, appUrl: `https://${host}` }
        : null;
    },
  });
  ```

- **Register the client at Clavia** with `{CLAVIA_APP_URL}/auth/callback` as its redirect URI, `{CLAVIA_APP_URL}/` as a post-logout redirect URI (`signedOutPath`), and `{CLAVIA_APP_URL}/auth/backchannel-logout` as its back-channel logout URI.
- **Sessions** are kept in Redis in production (`@clavia-auth/core/redis`, shared by every process), with the sign-in attempts and the replay cache. Without them, `createClavia` keeps them in memory, for development only: that is refused when `NODE_ENV` is `production`.
- **Sessions ended at Clavia end here too**: when an operator, a deactivation or a directory ends a person's session at Clavia, it posts a logout token to the back-channel logout URI, server to server, and their sessions end in the application (Back-Channel Logout 1.0). The proxy never redirects that route.
- **An address the page already knows**: `requireSession({ loginHint })`, `clavia.fetch(input, init, { loginHint })` and `GET /auth/sign-in?login_hint=ada@example.com` open Clavia's sign-in page with its address field filled in (OpenID Connect Core §3.1.2.1), so somebody following an invitation does not type it again. A hint and nothing else: `@clavia-auth/core` passes on an address of at most 254 characters and drops anything else, the issuer decides what to do with it, and no sign-in is refused over one. A step-up carries none.
- **Step-up**: when an API answers that it needs a stronger sign-in (RFC 9470), `clavia.fetch()` sends the person to sign in again at the level the API names, and back to the page they were on, which the proxy tells it.
- **Refresh** happens on the server, under the session's lock, across processes: twenty server components rendering at once make one refresh. No cookie changes, so a server component, which cannot set one, can refresh.
- **The ID token**: `clavia.idToken()` returns the session's ID token, as the sign-in or the last refresh that brought one returned it, or `null` without a session. It refreshes nothing: past its `exp`, it still records the sign-in. It proves the sign-in to this application and is not a credential for an API (call one with `accessToken()` or `fetch()`): it is for showing a person their own sign-in, or for an `id_token_hint`. Server-side only, like the access token. A refresh whose ID token fails OpenID Connect Core §12.2's checks ends the session, and calls `onRefreshRefused(error)`, for the logs.
- **DPoP** (RFC 9449): with `dpop: true`, for a client registered at Clavia with `dpop_bound_access_tokens`, each session gets a key of its own, made at sign-in and kept with the session, and every token request, userinfo call and `clavia.fetch()` carries a proof made with it. The access token is bound to that key: stolen, it is of no use. A nonce the issuer or an API asks for is sent from then on.
- **Sign-out** is a `POST` from a form of your own pages: `<form method="post" action="/auth/sign-out"><button>Sign out</button></form>`. It ends the session at Clavia too.
- **Under a `basePath`** (`next.config`'s `basePath: "/dashboard"`, for an application served beside something else on its host): pass the same `basePath` to `createClavia`. Every path you give stays written as your pages write paths, without the prefix (`routes.base`, `signedOutPath`, `requireSession({ returnTo })`, the proxy's public paths), and the prefix is added where the browser leaves Next's routing: the routes, the address after sign-in and after sign-out. Register the client's URIs with it (`{CLAVIA_APP_URL}/dashboard/auth/callback`, `{CLAVIA_APP_URL}/dashboard`, `{CLAVIA_APP_URL}/dashboard/auth/backchannel-logout`), and write it into a plain link or form (`action="/dashboard/auth/sign-out"`), which Next does not prefix. A sign-in link without `return_to` comes back to the application's first page.

`examples/app` is a complete application, served under the `basePath` `/app`, tested against Clavia with a real browser.

## The Clavia SDKs

| Repository                                                          | Package                  | For                                                          |
| ------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------ |
| [clavia-js-core](https://github.com/clavia-auth/clavia-js-core)     | `@clavia-auth/core`      | Any JavaScript or TypeScript backend; the base of the others |
| [clavia-js-next](https://github.com/clavia-auth/clavia-js-next)     | `@clavia-auth/next`      | Next.js App Router applications                              |
| [clavia-js-effect](https://github.com/clavia-auth/clavia-js-effect) | `@clavia-auth/effect`    | Effect applications                                          |
| [clavia-php](https://github.com/clavia-auth/clavia-php)             | `clavia-auth/clavia-php` | PHP applications and APIs (PSR-7, PSR-15)                    |

[Clavia](https://github.com/clavia-auth/clavia) is an open-source OAuth 2.1 / OpenID Connect authorization server.

## Contributing

Work is planned on the [Clavia board](https://github.com/orgs/clavia-auth/projects/1). [CONTRIBUTING.md](CONTRIBUTING.md) explains how, and [SECURITY.md](SECURITY.md) how to report a vulnerability.

## Licence

BSD 3-Clause, see [LICENSE](LICENSE).
