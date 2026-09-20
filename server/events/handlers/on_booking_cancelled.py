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
    booking_id = booking.get("id")
    customer_id = booking.get("customerId") or "user-customer-demo"
    pump_id = booking.get("pumpId")

    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "userId": customer_id,
            "title": "Booking Cancelled",
            "message": f"Your booking {booking_id} has been cancelled. Full refund of Rs. {booking.get('totalPaid')} initiated.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "alert",
            "bookingId": booking_id
        })
    except Exception as err:
        log.error("Failed to create cancellation notification", {"error": str(err)})

    try:
        ws_broadcast(f"booking:{booking_id}", {
            "type": "BOOKING_CANCELLED",
            "bookingId": booking_id,
            "status": "CANCELLED"
        })

        ws_broadcast(f"user:{customer_id}", {
            "type": "BOOKING_CANCELLED",
            "bookingId": booking_id,
            "status": "CANCELLED"
        })

        ws_broadcast(f"slots:{pump_id}", {
            "type": "SLOT_UPDATED",
            "pumpId": pump_id,
            "date": booking.get("date"),
            "timeSlot": booking.get("timeSlot")
        })

        ws_broadcast(f"queue:{pump_id}", {
            "type": "QUEUE_UPDATED",
            "pumpId": pump_id,
            "bookingId": booking_id,
            "status": "CANCELLED"
        })

        ws_broadcast("bookings:all", {
            "type": "BOOKING_CANCELLED",
            "bookingId": booking_id
        })
    except Exception as err:
        log.error("Failed to broadcast cancellation event", {"error": str(err)})

    log.info("Handled booking.cancelled", {"bookingId": booking_id})


def register_booking_cancelled_handler() -> None:
    event_bus.on("booking.cancelled", handle_booking_cancelled)
    event_bus.on("booking.expired", handle_booking_cancelled)
