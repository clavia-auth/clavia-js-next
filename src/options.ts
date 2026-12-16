import {
  type AttemptStore,
  type ClaviaOptions,
  type ClaviaPerIssuerOptions,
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
 * | `clientKey`    | `CLAVIA_CLIENT_KEY` (a private JWK, as JSON)          |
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
 *
 * `issuerFor` serves several issuers from one application, the issuer of each request chosen from its host
 * (`@clavia-auth/core`'s `createClaviaPerIssuer`): `issuer` and `appUrl` are then neither given nor read, and
 * `clientId` is the one every issuer knows the application by, unless `issuerFor` names another.
 */
export type ClaviaNextOptions = Partial<ClaviaOptions> & {
  /** The application's `basePath` in `next.config` (`/dashboard`), or none. */
  readonly basePath?: string;
  /**
   * The issuer a request is for, from its host, or `null` when the application serves none there (its routes then
   * answer `404`, and there is no session). The request's URL names the host the browser asked for, `https` unless
   * it is a loopback name; decide from the host, against the hosts this application serves, never trusting one it
   * has not checked.
   *
   * @example
   * ```ts
   * // management.{tenant}.example.com signs in with auth.{tenant}.example.com
   * issuerFor: (request) => {
   *   const host = new URL(request.url).hostname;
   *   return /^management\.([a-z0-9-]+\.)?example\.com$/.test(host)
   *     ? { issuer: `https://${host.replace(/^management\./, "auth.")}`, appUrl: `https://${host}` }
   *     : null;
   * },
   * ```
   */
  readonly issuerFor?: ClaviaPerIssuerOptions["issuerFor"];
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
  clientKey: "CLAVIA_CLIENT_KEY",
  appUrl: "CLAVIA_APP_URL",
  sessionKey: "CLAVIA_SESSION_KEY",
} as const;

/** The core's options: those given, then the environment's, then the in-memory stores outside production. */
export function coreOptions(options: ClaviaNextOptions, env: NodeJS.ProcessEnv = process.env): ClaviaOptions {
  const issuer = options.issuer ?? readVariable(env, "issuer");
  const clientId = options.clientId ?? readVariable(env, "clientId");
  const appUrl = options.appUrl ?? readVariable(env, "appUrl");

  return { ...sharedOptions(options, env), issuer, clientId, appUrl };
}

/**
 * The core's options for several issuers (`issuerFor`): as {@link coreOptions}, but the issuer and the application's
 * origin are each request's, and `clientId` may be too.
 */
export function perIssuerOptions(
  options: ClaviaNextOptions & Pick<ClaviaPerIssuerOptions, "issuerFor">,
  env: NodeJS.ProcessEnv = process.env,
): ClaviaPerIssuerOptions {
  if (options.issuer !== undefined || options.appUrl !== undefined) {
    throw new TypeError("issuer and appUrl are each request's with issuerFor: give them from issuerFor alone.");
  }
  // Neither an issuer nor an origin is among them: both were refused above.
  const { clientId, ...shared } = sharedOptions(options, env);
  const id = clientId ?? (env[VARIABLES.clientId] === "" ? undefined : env[VARIABLES.clientId]);

  return { ...shared, ...(id === undefined ? {} : { clientId: id }), issuerFor: options.issuerFor };
}

/** The value of an option's variable, or a `TypeError` naming the option and the variable. */
function readVariable(env: NodeJS.ProcessEnv, name: keyof typeof VARIABLES): string {
  const value = env[VARIABLES[name]];
  if (value === undefined || value === "") {
    throw new TypeError(`${name} is required: pass it to createClavia, or set ${VARIABLES[name]}.`);
  }

  return value;
}

/**
 * The client's credential, when none was given: `CLAVIA_CLIENT_KEY` (a private JWK, as JSON, for `private_key_jwt`),
 * else `CLAVIA_CLIENT_SECRET`. A key that is not JSON is a `TypeError` that never repeats it.
 */
function credentialOf(options: ClaviaNextOptions, env: NodeJS.ProcessEnv): Partial<ClaviaOptions> {
  if (options.clientKey !== undefined || options.clientSecret !== undefined) {
    return {};
  }
  const key = env[VARIABLES.clientKey];
  if (key !== undefined && key !== "") {
    try {
      return { clientKey: JSON.parse(key) as JsonWebKey };
    } catch {
      throw new TypeError(`${VARIABLES.clientKey} is a private JWK, as JSON: it does not read as JSON.`);
    }
  }
  const secret = env[VARIABLES.clientSecret];
  if (secret !== undefined && secret !== "") {
    return { clientSecret: secret };
  }
  throw new TypeError(
    `clientSecret or clientKey is required: pass one to createClavia, or set ${VARIABLES.clientSecret} or ${VARIABLES.clientKey}.`,
  );
}

/** Every option but the issuer, the client and the application's origin: given, else the environment's. */
function sharedOptions(
  options: ClaviaNextOptions,
  env: NodeJS.ProcessEnv,
): Partial<ClaviaOptions> & Omit<ClaviaOptions, "issuer" | "clientId" | "appUrl"> {
  const production = env.NODE_ENV === "production";
  const sessions: SessionStore = options.sessions ?? memorySessionStore({ production });
  const attempts: AttemptStore = options.attempts ?? memoryAttemptStore({ production });
  const replayCache: ReplayCache = options.replayCache ?? memoryReplayCache({ production });
  const basePath = basePathOf(options);
  // Every option but basePath, which is this package's own.
  const given: Partial<ClaviaOptions> = Object.fromEntries(
    Object.entries(options).filter(([name]) => name !== "basePath" && name !== "issuerFor"),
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
    ...credentialOf(options, env),
    sessionKey:
      options.sessionKey ??
      readVariable(env, "sessionKey")
        .split(",")
        .map((key) => key.trim()),
    sessions,
    attempts,
    replayCache,
  };
}
