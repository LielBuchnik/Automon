"use client";

import { createBrowserAuthClient } from "@automon/auth/client";

export const authClient = createBrowserAuthClient(
  process.env.NEXT_PUBLIC_BETTER_AUTH_URL ?? "http://localhost:3000",
);
