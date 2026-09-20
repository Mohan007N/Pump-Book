# server/events/handlers/on_slot_updated.py
from server.events.event_bus import event_bus
from server.websocket.channels import ws_broadcast
from server.utils.logger import create_logger

log = create_logger("Event:SlotUpdated")


def handle_slot_updated(data: dict) -> None:
    pump_id = data.get("pumpId")
    try:
        ws_broadcast(f"slots:{pump_id}", {
            "type": "SLOT_UPDATED",
            "pumpId": pump_id,
            "date": data.get("date"),
            "timeWindow": data.get("timeWindow")
        })
    except Exception as err:
        log.error("Failed to broadcast slot update", {"error": str(err)})


def register_slot_updated_handler() -> None:
    event_bus.on("slot.updated", handle_slot_updated)
