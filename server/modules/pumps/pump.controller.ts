// server/modules/pumps/pump.controller.ts
import { Request, Response, NextFunction } from 'express';
import { pumpService } from './pump.service';

export const pumpController = {
  list(req: Request, res: Response, next: NextFunction) {
    try {
      const status = req.query.status as string | undefined;
      res.json(pumpService.listPumps(status));
    } catch (err) { next(err); }
  },

  getById(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(pumpService.getPumpById(req.params.id));
    } catch (err) { next(err); }
  },

  register(req: Request, res: Response, next: NextFunction) {
    try {
      const pump = pumpService.registerPump(req.body);
      res.status(201).json(pump);
    } catch (err) { next(err); }
  },

  updateStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const { status } = req.body;
      const pump = pumpService.updateStatus(req.params.id, status);
      res.json(pump);
    } catch (err) { next(err); }
  },

  search(req: Request, res: Response, next: NextFunction) {
    try {
      const filters = {
        brand: req.query.brand as string | undefined,
        fuelType: req.query.fuelType as string | undefined,
        isOpen: req.query.isOpen === 'true' ? true : req.query.isOpen === 'false' ? false : undefined,
        city: req.query.city as string | undefined,
      };
      res.json(pumpService.search(filters));
    } catch (err) { next(err); }
  },
};
