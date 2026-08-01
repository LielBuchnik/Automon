import pino, { type Logger, type LoggerOptions } from "pino";

export type CreateLoggerOptions = {
  name: string;
  level?: string;
  pretty?: boolean;
};

export function createLogger(options: CreateLoggerOptions): Logger {
  const loggerOptions: LoggerOptions = {
    name: options.name,
    level: options.level ?? "info",
    redact: {
      paths: [
        "req.headers.authorization",
        "headers.authorization",
        "authorization",
        "password",
        "secret",
        "token",
        "apiKey",
        "fullKey",
        "*.password",
        "*.secret",
        "*.token",
        "*.apiKey",
        "*.fullKey",
        "payload",
        "*.payload",
      ],
      remove: true,
    },
  };

  if (options.pretty) {
    return pino({
      ...loggerOptions,
      transport: {
        target: "pino/file",
        options: { destination: 1 },
      },
    });
  }

  return pino(loggerOptions);
}

export type { Logger };
