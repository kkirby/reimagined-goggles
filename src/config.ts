import { resolve } from 'node:path';

export interface Config {
  port: number;
  host: string;
  dbPath: string;
  maxFileSize: number; // bytes
  rateLimitMax: number; // requests per window
  rateLimitWindow: number; // milliseconds
}

export function loadConfig(): Config {
  return {
    port: intEnv('PORT', 3000),
    host: strEnv('HOST', '0.0.0.0'),
    dbPath: strEnv('DB_PATH', resolve('data', 'notary.db')),
    maxFileSize: intEnv('MAX_FILE_SIZE', 100 * 1024 * 1024), // 100MB
    rateLimitMax: intEnv('RATE_LIMIT_MAX', 100),
    rateLimitWindow: intEnv('RATE_LIMIT_WINDOW', 60_000), // 1 minute
  };
}

function strEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function intEnv(key: string, fallback: number): number {
  const val = process.env[key];
  if (val === undefined) return fallback;
  const parsed = parseInt(val, 10);
  if (isNaN(parsed)) return fallback;
  return parsed;
}
