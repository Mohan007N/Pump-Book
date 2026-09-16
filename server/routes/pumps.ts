import { Router, Request, Response } from 'express';
import { pumpRepository } from '../db';

const router = Router();

// GET /api/pumps - list all pumps, optional ?status=APPROVED
router.get('/', (req: Request, res: Response) => {
  try {
    const status = req.query.status as string | undefined;
    const pumps = pumpRepository.findAll(status);
    res.json(pumps);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pumps/:id - get pump details
router.get('/:id', (req: Request, res: Response) => {
  try {
    const pump = pumpRepository.findById(req.params.id);
    if (!pump) {
      return res.status(404).json({ error: 'Pump station not found' });
    }
    res.json(pump);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pumps - register new pump station
router.post('/', (req: Request, res: Response) => {
  try {
    const newPump = pumpRepository.create(req.body);
    res.status(201).json(newPump);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pumps/:id/status - approve or reject station
router.patch('/:id/status', (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    if (status !== 'APPROVED' && status !== 'REJECTED') {
      return res.status(400).json({ error: 'Status must be APPROVED or REJECTED' });
    }
    const success = pumpRepository.updateStatus(req.params.id, status);
    if (!success) {
      return res.status(404).json({ error: 'Pump station not found' });
    }
    const updated = pumpRepository.findById(req.params.id);
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
