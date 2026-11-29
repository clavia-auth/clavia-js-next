/**
 * `@clavia-auth/next`: sign people in with Clavia from a Next.js App Router application, as a backend for frontend
 * on `@clavia-auth/core`. Server-side only.
 *
 * @example
 * ```ts
 * // lib/clavia.ts
 * import { createClavia } from "@clavia-auth/next";
 *
 * export const clavia = createClavia();
 *
 * // app/auth/[action]/route.ts
 * export const { GET, POST } = clavia.routes();
 *
 * // a server component
 * const session = await clavia.session();
 * ```
 *
 * @module
 */

export {
  type ClaviaRoutes,
  createClavia,
  type NextClavia,
  type ProxyOptions,
  RETURN_TO_HEADER,
  type RequireSessionOptions,
} from "./clavia.js";
export type { ClaviaNextOptions } from "./options.js";
export {
  type CurrentSession,
  isSignInRefused,
  isStepUpRequired,
  SignInRefused,
  type SignInRefusal,
  StepUpRequired,
} from "@clavia-auth/core";
