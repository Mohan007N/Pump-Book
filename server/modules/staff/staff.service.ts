// server/modules/staff/staff.service.ts
import { staffRepository } from '../../database/repositories/staff.repository';
import { NotFoundError, ValidationError } from '../../utils/errors';
import { generateId } from '../../utils/helpers';

export const staffService = {
  listStaff(pumpId?: string) {
    return staffRepository.findAll(pumpId);
  },

  addStaff(data: any) {
    if (!data.name) throw new ValidationError('Staff name is required');
    const staff = {
      id: generateId('staff'),
      name: data.name,
      phone: data.phone || '+91 98400 00000',
      role: data.role || 'Senior Attendant',
      assignedDispenser: data.assignedDispenser || 'Bay 1 (Express)',
      shift: data.shift || 'Morning (06:00 AM – 02:00 PM)',
      status: data.status || 'ACTIVE',
      ratings: data.ratings || 4.8,
      pumpId: data.pumpId || null,
    };
    return staffRepository.create(staff);
  },

  removeStaff(id: string) {
    const success = staffRepository.delete(id);
    if (!success) throw new NotFoundError('Staff member', id);
    return { message: 'Staff member removed successfully' };
  },
};
