import {
  type AttemptStore,
  type ClaviaOptions,
  memoryAttemptStore,
  memoryReplayCache,
  memorySessionStore,
  type ReplayCache,
  type SessionStore,
} from "@clavia-auth/core";

/**
 * What `createClavia` takes: the core's options (clavia's `docs/design/sdks.md` §3), each optional here. The core
 * reads no environment; this package does, so an option left out comes from its `CLAVIA_*` variable (§2,
 * *Configuration*), and an option given wins over the environment.
 *
 * | Option         | Environment default                                   |
 * | -------------- | ----------------------------------------------------- |
 * | `issuer`       | `CLAVIA_ISSUER`                                       |
 * | `clientId`     | `CLAVIA_CLIENT_ID`                                    |
 * | `clientSecret` | `CLAVIA_CLIENT_SECRET`                                |
 * | `appUrl`       | `CLAVIA_APP_URL`                                      |
 * | `sessionKey`   | `CLAVIA_SESSION_KEY` (several keys, comma-separated)  |
 *
 * `sessions`, `attempts` and `replayCache` (where back-channel logout tokens are remembered, so each is accepted
 * once) default to in-memory stores, for development: they are refused when `NODE_ENV` is `production`, where the
 * stores of `@clavia-auth/core/redis` serve every process (`redisSessionStore`, `redisAttemptStore`,
 * `redisReplayCache`).
 *
 * `basePath` is the application's `basePath` from `next.config`, when it has one (`/dashboard`). Every path this
 * package takes stays written as the application's own pages see it, without the prefix (`routes.base` `/auth`,
 * `signedOutPath` `/`, `return_to`), as Next's links and `redirect()` are; the prefix is added wherever the browser
 * leaves Next's routing: the core's routes, the address after sign-in and after sign-out. Register the client's
 * redirect, post-logout and back-channel logout URIs with it (`{appUrl}/dashboard/auth/callback`).
 */
export type ClaviaNextOptions = Partial<ClaviaOptions> & {
  /** The application's `basePath` in `next.config` (`/dashboard`), or none. */
  readonly basePath?: string;
};

/** The `basePath` option, checked: a local path without a trailing slash (`/dashboard`), or `""` without one. */
export function basePathOf(options: ClaviaNextOptions): string {
  const basePath = options.basePath ?? "";
  if (basePath !== "" && !/^(\/[A-Za-z0-9._~!$&'()*+,;=:@%-]+)+$/.test(basePath)) {
    throw new TypeError(
      `basePath is next.config's basePath, a path such as /dashboard with no trailing slash: ${basePath} is not.`,
    );
  }

  return basePath;
}

/** `path`, a path of the application's pages, as the browser sees it under `basePath`. */
export function underBasePath(basePath: string, path: string): string {
  if (basePath === "") {
    return path;
  }

  return path === "/" ? basePath : path.startsWith("/?") ? `${basePath}${path.slice(1)}` : `${basePath}${path}`;
}

/** The environment variable each option falls back to. */
const VARIABLES = {
  issuer: "CLAVIA_ISSUER",
  clientId: "CLAVIA_CLIENT_ID",
  clientSecret: "CLAVIA_CLIENT_SECRET",
  appUrl: "CLAVIA_APP_URL",
  sessionKey: "CLAVIA_SESSION_KEY",
} as const;

/** The core's options: those given, then the environment's, then the in-memory stores outside production. */
export function coreOptions(options: ClaviaNextOptions, env: NodeJS.ProcessEnv = process.env): ClaviaOptions {
  const read = (name: keyof typeof VARIABLES): string => {
    const value = env[VARIABLES[name]];
    if (value === undefined || value === "") {
      throw new TypeError(`${name} is required: pass it to createClavia, or set ${VARIABLES[name]}.`);
    }

    return value;
  };
  const production = env.NODE_ENV === "production";
  const sessions: SessionStore = options.sessions ?? memorySessionStore({ production });
  const attempts: AttemptStore = options.attempts ?? memoryAttemptStore({ production });
  const replayCache: ReplayCache = options.replayCache ?? memoryReplayCache({ production });
  const basePath = basePathOf(options);
  // Every option but basePath, which is this package's own.
  const given: Partial<ClaviaOptions> = Object.fromEntries(
    Object.entries(options).filter(([name]) => name !== "basePath"),
  );

  return {
    ...given,
    // The core matches its routes and sends the browser on with paths as the browser sees them.
    ...(basePath === ""
      ? {}
      : {
          routes: {
            ...given.routes,
            base: underBasePath(basePath, (given.routes?.base ?? "/auth").replace(/\/+$/, "")),
          },
          signedOutPath: underBasePath(basePath, given.signedOutPath ?? "/"),
        }),
    issuer: options.issuer ?? read("issuer"),
    clientId: options.clientId ?? read("clientId"),
    clientSecret: options.clientSecret ?? read("clientSecret"),
    appUrl: options.appUrl ?? read("appUrl"),
    sessionKey:
      options.sessionKey ??
      read("sessionKey")
        .split(",")
        .map((key) => key.trim()),
    sessions,
    attempts,
    replayCache,
  };
}
