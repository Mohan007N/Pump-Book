// server/modules/auth/auth.controller.ts
import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';

export const authController = {
  register(req: Request, res: Response, next: NextFunction) {
    try {
      const result = authService.register(req.body);
      res.status(201).json(result);
    } catch (err) { next(err); }
  },

  login(req: Request, res: Response, next: NextFunction) {
    try {
      const result = authService.login(req.body);
      res.json(result);
    } catch (err) { next(err); }
  },

  refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = req.body;
      const result = authService.refresh(refreshToken);
      res.json(result);
    } catch (err) { next(err); }
  },

  me(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req as any).user?.userId;
      const profile = authService.getProfile(userId);
      res.json(profile);
    } catch (err) { next(err); }
  },

  // Demo login — auto-login as any demo role without password
  demoLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { role } = req.body;
      const demoEmails: Record<string, string> = {
        customer: 'customer@fuelslot.in',
        attendant: 'attendant@fuelslot.in',
        owner: 'owner@fuelslot.in',
        admin: 'admin@fuelslot.in',
      };
      const email = demoEmails[role] || demoEmails.customer;
      const result = authService.login({ email, password: 'Demo@123' });
      res.json(result);
    } catch (err) { next(err); }
  },
};
