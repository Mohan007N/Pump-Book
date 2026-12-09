# server/modules/admin/admin_service.py — Platform-wide metrics and governance operations
from typing import Any, Optional
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.payment_repository import payment_repository
from server.database.repositories.pump_repository import pump_repository
from server.database.repositories.refund_repository import refund_repository
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.settlement_repository import settlement_repository
from server.database.repositories.user_repository import user_repository
from server.utils.errors import ForbiddenError, NotFoundError, ValidationError


class AdminService:
    @staticmethod
    def get_metrics() -> dict[str, Any]:
        booking_stats = booking_repository.count_by_status()
        pump_stats = pump_repository.count_by_status()
        total_bookings = booking_repository.count()
        paid_bookings_count = booking_repository.paid_order_count()
        total_gmv = booking_repository.total_gmv()
        total_pumps = pump_repository.count()
        total_staff = staff_repository.count()
        total_settlements = settlement_repository.count()
        platform_revenue = settlement_repository.total_platform_revenue()
        user_counts = user_repository.count_by_role()
        payment_stats = payment_repository.count_by_status()
        refund_stats = refund_repository.count_by_status()

        return {
            "platform": {
                "totalBookings": total_bookings,
                "paidBookings": paid_bookings_count,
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
            "payments": payment_stats,
            "refunds": refund_stats,
            "averageOrderValue": round(total_gmv / paid_bookings_count) if paid_bookings_count > 0 else 0,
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
                "username": u.get("username"),
                "phone": u["phone"],
                "role": u["role"],
                "pumpId": u.get("pumpId"),
                "isActive": bool(u.get("isActive", 1)),
                "createdAt": u.get("createdAt"),
                "lastLoginAt": u.get("lastLoginAt"),
            }
            for u in user_repository.find_all()
        ]

    @staticmethod
    def set_user_active_status(
        user_id: str,
        is_active: bool,
        actor_user: dict[str, Any],
    ) -> dict[str, Any]:
        target = user_repository.find_by_id(user_id)
        if not target:
            raise NotFoundError("User", user_id)

        actor_id = actor_user.get("userId") or actor_user.get("id")
        if str(target["id"]) == str(actor_id) and not is_active:
            raise ValidationError("Cannot deactivate your own active administrator account.")

        target_role = (target.get("role") or "").strip().lower()
        if target_role == "super_admin" and not is_active:
            raise ForbiddenError("Cannot deactivate a super_admin account through this endpoint.")

        updated = user_repository.update(user_id, {"isActive": 1 if is_active else 0})
        if not updated:
            raise NotFoundError("User", user_id)

        return {
            "id": updated["id"],
            "name": updated["name"],
            "email": updated["email"],
            "username": updated.get("username"),
            "phone": updated["phone"],
            "role": updated["role"],
            "pumpId": updated.get("pumpId"),
            "isActive": bool(updated.get("isActive", 1)),
            "createdAt": updated.get("createdAt"),
            "lastLoginAt": updated.get("lastLoginAt"),
        }

    @staticmethod
    def get_all_staff(pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        pumps_by_id = {p["id"]: p.get("name") for p in pump_repository.find_all()}
        staff_list = staff_repository.find_all(pump_id)
        sanitized: list[dict[str, Any]] = []
        for s in staff_list:
            sanitized.append({
                "id": s["id"],
                "name": s.get("name"),
                "phone": s.get("phone"),
                "email": s.get("email"),
                "pumpId": s.get("pumpId"),
                "pumpName": pumps_by_id.get(s.get("pumpId"), s.get("pumpId")),
                "role": s.get("role") or "attendant",
                "shift": s.get("shift"),
                "assignedDispenser": s.get("assignedDispenser"),
                "ratings": float(s.get("ratings") or 0),
                "status": s.get("status") or "ACTIVE",
                "userId": s.get("userId"),
            })
        return sanitized

    @staticmethod
    def list_payments(limit: int = 200) -> list[dict[str, Any]]:
        return payment_repository.list_all(limit=limit)

    @staticmethod
    def list_refunds(limit: int = 200) -> list[dict[str, Any]]:
        return refund_repository.list_all(limit=limit)


admin_service = AdminService()
