# server/events/handlers/on_booking_created.py
from datetime import datetime
from server.events.event_bus import event_bus
from server.database.repositories.notification_repository import notification_repository
from server.websocket.channels import ws_broadcast
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("Event:BookingCreated")


def handle_booking_created(data: dict) -> None:
    booking = data.get("booking", {})

    # Create notification for the customer
    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "userId": booking.get("customerId"),
            "title": "Slot Reserved!",
            "message": f"Your fuel slot at {booking.get('pumpName')} for {booking.get('timeSlot')} on {booking.get('date')} is confirmed.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "booking",
            "bookingId": booking.get("id")
        })
    except Exception as err:
        log.error("Failed to create booking notification", {"error": str(err)})

    # Broadcast slot update and queue update via WebSocket
    try:
        pump_id = booking.get("pumpId")
        ws_broadcast(f"slots:{pump_id}", {
            "type": "SLOT_UPDATED",
            "pumpId": pump_id,
            "date": booking.get("date"),
            "timeSlot": booking.get("timeSlot")
        })

        ws_broadcast(f"queue:{pump_id}", {
            "type": "QUEUE_UPDATED",
            "pumpId": pump_id,
            "booking": {
                "id": booking.get("id"),
                "customerName": booking.get("customerName"),
                "timeSlot": booking.get("timeSlot"),
                "status": booking.get("bookingStatus")
            }
        })
    except Exception as err:
        log.error("Failed to broadcast WebSocket event", {"error": str(err)})

    log.info("Handled booking.created", {"bookingId": booking.get("id")})


def register_booking_created_handler() -> None:
    event_bus.on("booking.created", handle_booking_created)
