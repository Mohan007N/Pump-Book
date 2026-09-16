import { Router, Request, Response } from 'express';
import { settlementRepository } from '../db';

const router = Router();

// GET /api/settlements - list all settlements
router.get('/', (_req: Request, res: Response) => {
  try {
    const settlements = settlementRepository.findAll();
    res.json(settlements);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
