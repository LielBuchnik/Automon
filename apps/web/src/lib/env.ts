import { loadEnv, type Env } from "@automon/config";

let env: Env | undefined;

export function getServerEnv(): Env {
  if (!env) {
    env = loadEnv();
  }
  return env;
}
