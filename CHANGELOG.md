# Changelog

All notable changes to `@clavia-auth/next` are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) with a version of its own. Each release states the
`@clavia-auth/core` range it supports and the Clavia releases it is tested against.

## [Unreleased]

### Added

- `createClavia`: sign-in for a Next.js App Router application, as a backend for frontend on `@clavia-auth/core`
  (`^0.2.1`). Options left out come from `CLAVIA_ISSUER`, `CLAVIA_CLIENT_ID`, `CLAVIA_CLIENT_SECRET`,
  `CLAVIA_APP_URL` and `CLAVIA_SESSION_KEY`, read at the first use.
- `routes()`: the route handlers of sign-in, the callback and sign-out, for `app/auth/[action]/route.ts`.
- `session()`, `requireSession()` and `accessToken()`, in server components, route handlers and server actions,
  from Next.js's cookies. The access token is refreshed on the server, under the session's lock: server components
  rendering at once make one refresh.
- `proxy()`, for `proxy.ts`: a browser without a session cookie is sent to sign in, and back to the page it asked
  for.
