// server/modules/pumps/pump.service.ts
import { pumpRepository } from '../../database/repositories/pump.repository';
import { NotFoundError } from '../../utils/errors';

export const pumpService = {
  listPumps(status?: string) {
    return pumpRepository.findAll(status);
  },

  getPumpById(id: string) {
    const pump = pumpRepository.findById(id);
    if (!pump) throw new NotFoundError('Pump station', id);
    return pump;
  },

  registerPump(data: any) {
    return pumpRepository.create({ ...data, approvalStatus: 'PENDING' });
  },

  updateStatus(id: string, status: 'APPROVED' | 'REJECTED') {
    const success = pumpRepository.updateStatus(id, status);
    if (!success) throw new NotFoundError('Pump station', id);
    return pumpRepository.findById(id);
  },

  search(filters: { brand?: string; fuelType?: string; isOpen?: boolean; city?: string }) {
    return pumpRepository.search(filters);
  },
};
