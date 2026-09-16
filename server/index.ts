// server/index.ts — FuelSlot Express application bootstrap
import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';
import { config } from './config';
import { createLogger } from './utils/logger';

// Database
import { getDb } from './database/connection';
import { up as migration001 } from './database/migrations/001_initial_schema';
import { up as migration002 } from './database/migrations/002_users_auth';
import { up as migration003 } from './database/migrations/003_slots_table';
import { seedDatabase } from './database/seed';

// Middleware
import { requestLogger } from './middleware/requestLogger';
import { generalLimiter, authLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { sanitizeBody } from './middleware/validator';

// Routes
import authRoutes from './modules/auth/auth.routes';
import pumpRoutes from './modules/pumps/pump.routes';
import bookingRoutes from './modules/bookings/booking.routes';
import slotRoutes from './modules/slots/slot.routes';
import staffRoutes from './modules/staff/staff.routes';
import notificationRoutes from './modules/notifications/notification.routes';
import settlementRoutes from './modules/settlements/settlement.routes';
import adminRoutes from './modules/admin/admin.routes';

// Events
import { registerBookingCreatedHandler } from './events/handlers/onBookingCreated';
import { registerBookingCompletedHandler } from './events/handlers/onBookingCompleted';
import { registerSlotUpdatedHandler } from './events/handlers/onSlotUpdated';
import { registerPumpApprovedHandler } from './events/handlers/onPumpApproved';

// Background Jobs
import { registerJob, startAllJobs } from './jobs/jobQueue';
import { expireBookingsHandler } from './jobs/expireBookings.job';
import { dailySettlementHandler } from './jobs/dailySettlement.job';

// WebSocket
import { initWebSocketServer } from './websocket/wsServer';
import { getConnectedCount } from './websocket/channels';

const log = createLogger('Server');

// ─── Database Initialization ────────────────────────────────
const db = getDb();
migration001(db);
migration002(db);
migration003(db);

// Check if seed data is needed
const pumpCount = (db.prepare('SELECT COUNT(*) as count FROM pumps').get() as { count: number }).count;
if (pumpCount === 0) {
  seedDatabase(db);
}

// ─── Express Application ────────────────────────────────────
const app = express();
const httpServer = createServer(app);

// Global middleware
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(sanitizeBody);
app.use(requestLogger);
app.use(generalLimiter);

// ─── API Routes ─────────────────────────────────────────────
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/pumps', pumpRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/admin', adminRoutes);

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'FuelSlot Backend API',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    wsClients: getConnectedCount(),
    demoMode: config.DEMO_MODE,
  });
});

// Global error handler (must be last)
app.use(errorHandler);

// ─── Event Handlers ─────────────────────────────────────────
registerBookingCreatedHandler();
registerBookingCompletedHandler();
registerSlotUpdatedHandler();
registerPumpApprovedHandler();

// ─── Background Jobs ────────────────────────────────────────
registerJob('expireBookings', expireBookingsHandler, config.BOOKING_EXPIRY_INTERVAL_MS);
registerJob('dailySettlement', dailySettlementHandler, config.SETTLEMENT_INTERVAL_MS);
startAllJobs();

// ─── WebSocket ──────────────────────────────────────────────
initWebSocketServer(httpServer);

// ─── Start Server ───────────────────────────────────────────
httpServer.listen(config.PORT, () => {
  log.info(`FuelSlot Server v2.0.0 running on http://localhost:${config.PORT}`);
  log.info(`API endpoints ready at http://localhost:${config.PORT}/api/`);
  log.info(`WebSocket server ready at ws://localhost:${config.PORT}/ws`);
  log.info(`Demo mode: ${config.DEMO_MODE ? 'ENABLED' : 'DISABLED'}`);
  log.info(`Background jobs: expireBookings (${config.BOOKING_EXPIRY_INTERVAL_MS / 1000}s), dailySettlement (${config.SETTLEMENT_INTERVAL_MS / 1000}s)`);
});

export default app;
