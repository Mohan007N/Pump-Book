// server/modules/settlements/settlement.service.ts
import { settlementRepository } from '../../database/repositories/settlement.repository';

export const settlementService = {
  listSettlements(pumpId?: string) {
    return settlementRepository.findAll(pumpId);
  },
};
