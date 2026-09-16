// server/modules/admin/admin.controller.ts
import { Request, Response, NextFunction } from 'express';
import { adminService } from './admin.service';

export const adminController = {
  getMetrics(_req: Request, res: Response, next: NextFunction) {
    try {
      res.json(adminService.getMetrics());
    } catch (err) { next(err); }
  },

  getPendingPumps(_req: Request, res: Response, next: NextFunction) {
    try {
      res.json(adminService.getPendingPumps());
    } catch (err) { next(err); }
  },

  getUsers(_req: Request, res: Response, next: NextFunction) {
    try {
      res.json(adminService.getAllUsers());
    } catch (err) { next(err); }
  },
};
