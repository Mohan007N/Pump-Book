// server/modules/settlements/settlement.controller.ts
import { Request, Response, NextFunction } from 'express';
import { settlementService } from './settlement.service';

export const settlementController = {
  list(req: Request, res: Response, next: NextFunction) {
    try {
      const pumpId = req.query.pumpId as string | undefined;
      res.json(settlementService.listSettlements(pumpId));
    } catch (err) { next(err); }
  },
};
