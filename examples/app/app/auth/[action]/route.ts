import { clavia } from "@/lib/clavia";

// Sign-in, the callback and sign-out: GET /auth/sign-in, GET /auth/callback, POST /auth/sign-out.
export const { GET, POST } = clavia.routes();
