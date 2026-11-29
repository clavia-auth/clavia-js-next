import { clavia } from "@/lib/clavia";

// A browser without a session cookie is sent to sign in, but on the home page.
export const proxy = clavia.proxy({ public: ["/"] });

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
