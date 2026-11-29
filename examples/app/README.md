# Example: a Next.js application signing people in with Clavia

A Next.js 16 App Router application on `@clavia-auth/next`, as built in this repository:

- `/`: who is signed in, from a server component, and a sign-out form; public.
- `/reports`: for signed-in people only: the proxy sends anyone else to sign in, and `requireSession()` checks.
- `/tokens`: twenty server components, rendered at once, each asking for the access token and showing a
  fingerprint of it (never the token): one refresh between them.
- `/api`: calls the API of `CLAVIA_EXAMPLE_API` with `clavia.fetch()`: the token attached, with a DPoP proof when
  `CLAVIA_DPOP=1`, and a step-up when the API asks for one.
- `/auth/*`: sign-in, the callback, sign-out and back-channel logout (`clavia.routes()`).

## Run it

A Clavia, a confidential client registered there with `http://localhost:3000/auth/callback` as a redirect URI and
`http://localhost:3000/` as a post-logout redirect URI, and a Redis. From the repository's root:

```bash
npm ci && npm run build && npx next build examples/app
CLAVIA_ISSUER=https://auth.example.com \
CLAVIA_CLIENT_ID=… CLAVIA_CLIENT_SECRET=… \
CLAVIA_APP_URL=http://localhost:3000 \
CLAVIA_SESSION_KEY=$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))') \
REDIS_URL=redis://127.0.0.1:6379 \
npx next start examples/app -p 3000
```

`CLAVIA_DPOP=1` turns DPoP on, for a client registered with `dpop_bound_access_tokens`.

`CLAVIA_EXAMPLE_CONNECT_TO`, `CLAVIA_EXAMPLE_CA`, `CLAVIA_EXAMPLE_CLOCK_OFFSET` and `CLAVIA_EXAMPLE_PROBES` (the
`/bearer` probe, which sends the session's token without a proof and shows only the status) are for the end-to-end
tests only (`test/e2e/README.md`): a real deployment sets none of them.
