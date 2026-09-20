# server/modules/admin/admin_service.py — Platform-wide metrics and analytics
from typing import Any
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.pump_repository import pump_repository
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.settlement_repository import settlement_repository
from server.database.repositories.user_repository import user_repository


class AdminService:
    @staticmethod
    def get_metrics() -> dict[str, Any]:
        booking_stats = booking_repository.count_by_status()
        pump_stats = pump_repository.count_by_status()
        total_bookings = booking_repository.count()
        total_gmv = booking_repository.total_gmv()
        total_pumps = pump_repository.count()
        total_staff = staff_repository.count()
        total_settlements = settlement_repository.count()
        platform_revenue = settlement_repository.total_platform_revenue()
        user_counts = user_repository.count_by_role()

        return {
            "platform": {
                "totalBookings": total_bookings,
                "totalGMV": total_gmv,
                "platformRevenue": platform_revenue,
                "totalPumps": total_pumps,
                "totalStaff": total_staff,
                "totalSettlements": total_settlements,
                "totalUsers": sum(user_counts.values()),
            },
            "bookings": booking_stats,
            "pumps": pump_stats,
            "users": user_counts,
            "averageOrderValue": round(total_gmv / total_bookings) if total_bookings > 0 else 0,
        }

    @staticmethod
    def get_pending_pumps() -> list[dict[str, Any]]:
        return pump_repository.find_all("PENDING")

    @staticmethod
    def get_all_users() -> list[dict[str, Any]]:
        return [
            {
                "id": u["id"],
                "name": u["name"],
                "email": u["email"],
                "phone": u["phone"],
                "role": u["role"],
                "isActive": bool(u.get("isActive", 1)),
                "createdAt": u.get("createdAt"),
                "lastLoginAt": u.get("lastLoginAt")
            }
            for u in user_repository.find_all()
        ]


admin_service = AdminService()
