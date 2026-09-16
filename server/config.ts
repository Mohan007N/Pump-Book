// server/config.ts — Centralized environment configuration
import { randomBytes } from 'node:crypto';

export const config = {
  // Server
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',

  // Database
  DB_PATH: process.env.DB_PATH || 'server/fuelslot.db',

  // JWT Authentication
  JWT_SECRET: process.env.JWT_SECRET || randomBytes(32).toString('hex'),
  JWT_ACCESS_EXPIRY: '24h',
  JWT_REFRESH_EXPIRY: '7d',

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: 60_000,       // 1 minute
  RATE_LIMIT_MAX_GENERAL: 100,        // 100 req/min general
  RATE_LIMIT_MAX_AUTH: 10,            // 10 req/min auth endpoints
  RATE_LIMIT_MAX_BOOKING: 30,         // 30 req/min booking creation

  // Background Jobs
  BOOKING_EXPIRY_INTERVAL_MS: 5 * 60_000,   // Check every 5 minutes
  SETTLEMENT_INTERVAL_MS: 60 * 60_000,       // Check every hour

  // WebSocket
  WS_HEARTBEAT_INTERVAL_MS: 30_000,   // Ping every 30s

  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',

  // Demo Mode — pre-seeded users, no login required for showcase
  DEMO_MODE: process.env.DEMO_MODE !== 'false',  // true by default
} as const;
