// server/modules/admin/admin.service.ts — Platform-wide metrics and analytics
import { bookingRepository } from '../../database/repositories/booking.repository';
import { pumpRepository } from '../../database/repositories/pump.repository';
import { staffRepository } from '../../database/repositories/staff.repository';
import { settlementRepository } from '../../database/repositories/settlement.repository';
import { userRepository } from '../../database/repositories/user.repository';

export const adminService = {
  getMetrics() {
    const bookingStats = bookingRepository.countByStatus();
    const pumpStats = pumpRepository.countByStatus();
    const totalBookings = bookingRepository.count();
    const totalGMV = bookingRepository.totalGMV();
    const totalPumps = pumpRepository.count();
    const totalStaff = staffRepository.count();
    const totalSettlements = settlementRepository.count();
    const platformRevenue = settlementRepository.totalPlatformRevenue();
    const userCounts = userRepository.countByRole();

    return {
      platform: {
        totalBookings,
        totalGMV,
        platformRevenue,
        totalPumps,
        totalStaff,
        totalSettlements,
        totalUsers: Object.values(userCounts).reduce((a, b) => a + b, 0),
      },
      bookings: bookingStats,
      pumps: pumpStats,
      users: userCounts,
      averageOrderValue: totalBookings > 0 ? Math.round(totalGMV / totalBookings) : 0,
    };
  },

  getPendingPumps() {
    return pumpRepository.findAll('PENDING');
  },

  getAllUsers() {
    return userRepository.findAll().map(u => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      isActive: Boolean(u.isActive),
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
    }));
  },
};
