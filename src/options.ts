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
 */
export type ClaviaNextOptions = Partial<ClaviaOptions>;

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

  return {
    ...options,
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
