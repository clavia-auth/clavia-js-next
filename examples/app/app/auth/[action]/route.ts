import { clavia } from "@/lib/clavia";

// Sign-in, the callback, sign-out and back-channel logout: GET /auth/sign-in, GET /auth/callback,
// POST /auth/sign-out, POST /auth/backchannel-logout.
export const { GET, POST } = clavia.routes();
