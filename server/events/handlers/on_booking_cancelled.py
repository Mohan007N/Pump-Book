# server/events/handlers/on_booking_cancelled.py
from datetime import datetime
from server.events.event_bus import event_bus
from server.database.repositories.notification_repository import notification_repository
from server.websocket.channels import ws_broadcast
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("Event:BookingCancelled")


def handle_booking_cancelled(data: dict) -> None:
    booking = data.get("booking", {})

    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "userId": booking.get("customerId"),
            "title": "Booking Cancelled",
            "message": f"Your booking {booking.get('id')} has been cancelled. Full refund of ₹{booking.get('totalPaid')} initiated.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "alert",
            "bookingId": booking.get("id")
        })
    except Exception as err:
        log.error("Failed to create cancellation notification", {"error": str(err)})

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
            "bookingId": booking.get("id"),
            "status": "CANCELLED"
        })
    except Exception as err:
        log.error("Failed to broadcast cancellation event", {"error": str(err)})

    log.info("Handled booking.cancelled", {"bookingId": booking.get("id")})


def register_booking_cancelled_handler() -> None:
    event_bus.on("booking.cancelled", handle_booking_cancelled)
    event_bus.on("booking.expired", handle_booking_cancelled)
