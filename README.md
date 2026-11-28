# Clavia JS for Next.js

`@clavia-auth/next` · not published yet

**Status: planned.** This repository will hold the Clavia SDK for Next.js App Router applications. Nothing is published yet: the SDKs are being designed in [clavia#224](https://github.com/clavia-auth/clavia/issues/224), and the design will live in clavia's `docs/design/sdks.md`.

## What it will do

- **A backend for frontend**: sign-in, the callback and sign-out as route handlers; tokens never reach the browser, only an opaque session handle in an `HttpOnly` cookie.
- **Server components and route handlers** read the session and call APIs with a fresh access token.
- **Refresh serialised across processes**, because server components render in parallel and Clavia's refresh tokens rotate with no grace period.
- **Back-channel logout** ends the application's sessions when Clavia ends the person's.
- **Step-up** (RFC 9470) when an API asks for a stronger sign-in.

Every SDK follows the standards only, configures itself from the issuer, and depends on nothing specific to Clavia, so it can be certified with the OpenID Foundation's relying-party tests.

## The Clavia SDKs

| Repository                                                          | Package               | For                                                          |
| ------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| [clavia-js-core](https://github.com/clavia-auth/clavia-js-core)     | `@clavia-auth/core`   | Any JavaScript or TypeScript backend; the base of the others |
| [clavia-js-next](https://github.com/clavia-auth/clavia-js-next)     | `@clavia-auth/next`   | Next.js App Router applications                              |
| [clavia-js-effect](https://github.com/clavia-auth/clavia-js-effect) | `@clavia-auth/effect` | Effect applications                                          |

[Clavia](https://github.com/clavia-auth/clavia) is an open-source OAuth 2.1 / OpenID Connect authorization server.

## Contributing

Work is planned on the [Clavia board](https://github.com/orgs/clavia-auth/projects/1). [CONTRIBUTING.md](CONTRIBUTING.md) explains how, and [SECURITY.md](SECURITY.md) how to report a vulnerability.

## Licence

BSD 3-Clause, see [LICENSE](LICENSE).
