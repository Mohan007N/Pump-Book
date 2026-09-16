// server/modules/slots/slot.controller.ts
import { Request, Response, NextFunction } from 'express';
import { slotService } from './slot.service';

export const slotController = {
  getAvailable(req: Request, res: Response, next: NextFunction) {
    try {
      const { pumpId } = req.params;
      const date = req.query.date as string || new Date().toISOString().split('T')[0];
      res.json(slotService.getAvailableSlots(pumpId, date));
    } catch (err) { next(err); }
  },

  lock(req: Request, res: Response, next: NextFunction) {
    try {
      const { pumpId, date, timeWindow } = req.body;
      res.json(slotService.lockSlot(pumpId, date, timeWindow));
    } catch (err) { next(err); }
  },
};
