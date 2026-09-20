# server/events/handlers/on_booking_completed.py
from datetime import datetime
from server.events.event_bus import event_bus
from server.database.repositories.notification_repository import notification_repository
from server.websocket.channels import ws_broadcast
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("Event:BookingCompleted")


def handle_booking_completed(data: dict) -> None:
    booking = data.get("booking", {})
    refund_amount = data.get("refundAmount", 0)
    customer_id = booking.get("customerId") or "user-customer-demo"
    booking_id = booking.get("id")
    pump_id = booking.get("pumpId")

    try:
        if refund_amount > 0:
            msg = f"Refueled Rs. {booking.get('actualAmount')} of {booking.get('fuelType')}. Refund of Rs. {refund_amount} credited back to your account."
        else:
            msg = f"Refueled Rs. {booking.get('actualAmount')} of {booking.get('fuelType')}. Digital receipt generated."

        notification_repository.create({
            "id": generate_id("notif"),
            "userId": customer_id,
            "title": "Fueling Completed & Receipt Ready",
            "message": msg,
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "payment",
            "bookingId": booking_id
        })
    except Exception as err:
        log.error("Failed to create completion notification", {"error": str(err)})

    try:
        ws_broadcast(f"booking:{booking_id}", {
            "type": "BOOKING_COMPLETED",
            "bookingId": booking_id,
            "actualAmount": booking.get("actualAmount"),
            "refundAmount": refund_amount
        })

        ws_broadcast(f"user:{customer_id}", {
            "type": "BOOKING_COMPLETED",
            "bookingId": booking_id,
            "actualAmount": booking.get("actualAmount"),
            "refundAmount": refund_amount
        })

        ws_broadcast(f"queue:{pump_id}", {
            "type": "QUEUE_UPDATED",
            "pumpId": pump_id
        })

        ws_broadcast("bookings:all", {
            "type": "BOOKING_COMPLETED",
            "bookingId": booking_id
        })
    except Exception as err:
        log.error("Failed to broadcast completion event", {"error": str(err)})

    log.info("Handled booking.completed", {"bookingId": booking_id, "refundAmount": refund_amount})


def register_booking_completed_handler() -> None:
    event_bus.on("booking.completed", handle_booking_completed)
