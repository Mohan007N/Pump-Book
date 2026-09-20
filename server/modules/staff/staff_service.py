# server/modules/staff/staff_service.py
from typing import Any, Optional
from server.database.repositories.staff_repository import staff_repository
from server.utils.errors import NotFoundError, ValidationError
from server.utils.helpers import generate_id


class StaffService:
    @staticmethod
    def list_staff(pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        return staff_repository.find_all(pump_id)

    @staticmethod
    def add_staff(data: dict[str, Any]) -> dict[str, Any]:
        if not data.get("name"):
            raise ValidationError("Staff name is required")

        staff = {
            "id": generate_id("staff"),
            "name": data["name"],
            "phone": data.get("phone", "+91 98400 00000"),
            "role": data.get("role", "Senior Attendant"),
            "assignedDispenser": data.get("assignedDispenser", "Bay 1 (Express)"),
            "shift": data.get("shift", "Morning (06:00 AM – 02:00 PM)"),
            "status": data.get("status", "ACTIVE"),
            "ratings": float(data.get("ratings", 4.5)),
            "pumpId": data.get("pumpId")
        }
        created = staff_repository.create(staff)
        return created or staff

    @staticmethod
    def remove_staff(staff_id: str) -> dict[str, str]:
        success = staff_repository.delete(staff_id)
        if not success:
            raise NotFoundError("Staff member", staff_id)
        return {"message": "Staff member removed successfully"}


staff_service = StaffService()
