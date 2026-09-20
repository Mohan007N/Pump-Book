# server/modules/slots/slot_service.py
from typing import Any
from server.database.repositories.slot_repository import slot_repository


class SlotService:
    @staticmethod
    def get_available_slots(pump_id: str, date: str) -> list[dict[str, Any]]:
        return slot_repository.get_for_pump_date(pump_id, date)

    @staticmethod
    def lock_slot(pump_id: str, date: str, time_window: str) -> dict[str, Any]:
        slot = slot_repository.find_slot(pump_id, date, time_window)
        if not slot:
            slot_repository.generate_slots(pump_id, date)
            new_slot = slot_repository.find_slot(pump_id, date, time_window)
            if not new_slot:
                return {"locked": False, "reason": "Invalid time window"}
            locked = slot_repository.lock_slot(pump_id, date, time_window, new_slot["version"])
            return {"locked": locked, "slot": new_slot}

        if slot["bookedCount"] >= slot["capacity"]:
            return {"locked": False, "reason": "Slot is fully booked"}

        locked = slot_repository.lock_slot(pump_id, date, time_window, slot["version"])
        return {"locked": locked, "slot": slot}


slot_service = SlotService()
