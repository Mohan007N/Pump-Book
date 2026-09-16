import express from 'express';
import cors from 'cors';
import { initDb } from './db';
import pumpsRouter from './routes/pumps';
import bookingsRouter from './routes/bookings';
import staffRouter from './routes/staff';
import settlementsRouter from './routes/settlements';
import notificationsRouter from './routes/notifications';

const app = express();
const PORT = process.env.PORT || 5000;

// Initialize database schema & seed data
initDb();

// Middleware
app.use(cors());
app.use(express.json());

// API Routes
app.use('/api/pumps', pumpsRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/staff', staffRouter);
app.use('/api/settlements', settlementsRouter);
app.use('/api/notifications', notificationsRouter);

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'FuelSlot Backend API',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  });
});

app.listen(PORT, () => {
  console.log(`[FuelSlot Server] Running on http://localhost:${PORT}`);
  console.log(`[FuelSlot Server] API Endpoints ready at http://localhost:${PORT}/api/`);
});

export default app;
