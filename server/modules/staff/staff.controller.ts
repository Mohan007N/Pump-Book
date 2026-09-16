// server/modules/staff/staff.controller.ts
import { Request, Response, NextFunction } from 'express';
import { staffService } from './staff.service';

export const staffController = {
  list(req: Request, res: Response, next: NextFunction) {
    try {
      const pumpId = req.query.pumpId as string | undefined;
      res.json(staffService.listStaff(pumpId));
    } catch (err) { next(err); }
  },

  add(req: Request, res: Response, next: NextFunction) {
    try {
      res.status(201).json(staffService.addStaff(req.body));
    } catch (err) { next(err); }
  },

  remove(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(staffService.removeStaff(req.params.id));
    } catch (err) { next(err); }
  },
};
