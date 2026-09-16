import { Router, Request, Response } from 'express';
import { staffRepository } from '../db';

const router = Router();

// GET /api/staff - list all attendants
router.get('/', (_req: Request, res: Response) => {
  try {
    const staff = staffRepository.findAll();
    res.json(staff);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/staff - add attendant
router.post('/', (req: Request, res: Response) => {
  try {
    const { name, phone, role, assignedDispenser, shift, status, ratings } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }
    const newStaff = staffRepository.create({
      id: `staff-${Date.now()}`,
      name,
      phone: phone || '+91 98400 00000',
      role: role || 'Senior Attendant',
      assignedDispenser: assignedDispenser || 'Bay 1 (Express)',
      shift: shift || 'Morning (06:00 AM – 02:00 PM)',
      status: status || 'ACTIVE',
      ratings: ratings || 4.8,
    });
    res.status(201).json(newStaff);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/staff/:id - remove attendant
router.delete('/:id', (req: Request, res: Response) => {
  try {
    const success = staffRepository.delete(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Staff member not found' });
    }
    res.json({ message: 'Staff member removed successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
