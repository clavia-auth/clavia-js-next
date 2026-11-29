# Example: a Next.js application signing people in with Clavia

A Next.js 16 App Router application on `@clavia-auth/next`, as built in this repository. It is served under
`basePath` `/app` (`next.config.ts`, and `basePath` in `lib/clavia.ts`), as an application beside something else on
its host would be, so every address below starts with `/app`:

- `/app`: who is signed in, from a server component, and a sign-out form; public.
- `/app/reports`: for signed-in people only: the proxy sends anyone else to sign in, and `requireSession()` checks.
- `/app/tokens`: twenty server components, rendered at once, each asking for the access token and showing a
  fingerprint of it (never the token): one refresh between them.
- `/app/api`: calls the API of `CLAVIA_EXAMPLE_API` with `clavia.fetch()`: the token attached, with a DPoP proof when
  `CLAVIA_DPOP=1`, and a step-up when the API asks for one.
- `/app/auth/*`: sign-in, the callback, sign-out and back-channel logout (`clavia.routes()`).

## Run it

A Clavia, a confidential client registered there with, all under `/app`:

- `http://localhost:3000/app/auth/callback` as a redirect URI;
- `http://localhost:3000/app` as a post-logout redirect URI (the sign-out lands on `signedOutPath`, `/`, under the
  `basePath`);
- `http://localhost:3000/app/auth/backchannel-logout` as its back-channel logout URI, if Clavia can reach it;

and a Redis. From the repository's root:

```bash
npm ci && npm run build && npx next build examples/app
CLAVIA_ISSUER=https://auth.example.com \
CLAVIA_CLIENT_ID=… CLAVIA_CLIENT_SECRET=… \
CLAVIA_APP_URL=http://localhost:3000 \
CLAVIA_SESSION_KEY=$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))') \
REDIS_URL=redis://127.0.0.1:6379 \
npx next start examples/app -p 3000
```

Then open `http://localhost:3000/app/reports`: the proxy sends you to sign in at Clavia, and back to that page.
`CLAVIA_APP_URL` stays the origin alone (`http://localhost:3000`): the `basePath` is added by the package.

`CLAVIA_DPOP=1` turns DPoP on, for a client registered with `dpop_bound_access_tokens`.

`CLAVIA_EXAMPLE_CONNECT_TO`, `CLAVIA_EXAMPLE_CA`, `CLAVIA_EXAMPLE_CLOCK_OFFSET` and `CLAVIA_EXAMPLE_PROBES` (the
`/bearer` probe, which sends the session's token without a proof and shows only the status) are for the end-to-end
tests only (`test/e2e/README.md`): a real deployment sets none of them.
