// server/utils/logger.ts — Structured console logger with levels and correlation IDs
import { config } from '../config';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: '\x1b[36m',  // cyan
  info: '\x1b[32m',   // green
  warn: '\x1b[33m',   // yellow
  error: '\x1b[31m',  // red
};

const RESET = '\x1b[0m';
const DIM = '\x1b[2m';

const currentLevel = LEVEL_PRIORITY[config.LOG_LEVEL as LogLevel] ?? 1;

function formatTimestamp(): string {
  return new Date().toISOString();
}

function formatMessage(level: LogLevel, module: string, message: string, meta?: Record<string, unknown>): string {
  const timestamp = formatTimestamp();
  const color = LEVEL_COLORS[level];
  const metaStr = meta ? ` ${DIM}${JSON.stringify(meta)}${RESET}` : '';
  return `${DIM}${timestamp}${RESET} ${color}[${level.toUpperCase()}]${RESET} ${DIM}[${module}]${RESET} ${message}${metaStr}`;
}

export function createLogger(module: string) {
  return {
    debug(message: string, meta?: Record<string, unknown>) {
      if (currentLevel <= LEVEL_PRIORITY.debug) {
        console.log(formatMessage('debug', module, message, meta));
      }
    },
    info(message: string, meta?: Record<string, unknown>) {
      if (currentLevel <= LEVEL_PRIORITY.info) {
        console.log(formatMessage('info', module, message, meta));
      }
    },
    warn(message: string, meta?: Record<string, unknown>) {
      if (currentLevel <= LEVEL_PRIORITY.warn) {
        console.warn(formatMessage('warn', module, message, meta));
      }
    },
    error(message: string, meta?: Record<string, unknown>) {
      if (currentLevel <= LEVEL_PRIORITY.error) {
        console.error(formatMessage('error', module, message, meta));
      }
    },
  };
}

export const logger = createLogger('App');
