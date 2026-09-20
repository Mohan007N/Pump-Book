# server/events/handlers/on_pump_approved.py
from datetime import datetime
from server.events.event_bus import event_bus
from server.database.repositories.notification_repository import notification_repository
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("Event:PumpApproved")


def handle_pump_approved(data: dict) -> None:
    pump = data.get("pump", {})
    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "title": "New Station Added",
            "message": f"{pump.get('name')} is now live on FuelSlot with express fuel slots.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "alert"
        })
    except Exception as err:
        log.error("Failed to create pump approval notification", {"error": str(err)})

    try:
        from server.websocket.channels import ws_broadcast
        ws_broadcast("pumps:all", {
            "type": "PUMP_APPROVED",
            "pump": pump
        })
    except Exception as err:
        log.error("Failed to broadcast pump approved event", {"error": str(err)})

    log.info("Handled pump.approved", {"pumpId": pump.get("id")})


def register_pump_approved_handler() -> None:
    event_bus.on("pump.approved", handle_pump_approved)
