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
    booking_id = booking.get("id")
    customer_id = booking.get("customerId") or "user-customer-demo"
    pump_id = booking.get("pumpId")

    # Create notification for the customer
    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "userId": customer_id,
            "title": "Slot Reserved!",
            "message": f"Your fuel slot at {booking.get('pumpName')} for {booking.get('timeSlot')} on {booking.get('date')} is confirmed.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "booking",
            "bookingId": booking_id
        })
    except Exception as err:
        log.error("Failed to create booking notification", {"error": str(err)})

    # Broadcast slot update, queue update, and booking events via WebSocket
    try:
        ws_broadcast(f"booking:{booking_id}", {
            "type": "BOOKING_CREATED",
            "booking": booking
        })

        ws_broadcast(f"user:{customer_id}", {
            "type": "BOOKING_CREATED",
            "booking": booking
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
            "booking": {
                "id": booking_id,
                "customerName": booking.get("customerName"),
                "timeSlot": booking.get("timeSlot"),
                "status": booking.get("bookingStatus")
            }
        })

        ws_broadcast(f"forecourt:{pump_id}", {
            "type": "FORECOURT_BAY_UPDATE",
            "pumpId": pump_id,
            "bay": booking.get("slotBay"),
            "booking": booking,
            "status": "RESERVED"
        })

        ws_broadcast(f"pump:{pump_id}", {
            "type": "BOOKING_CREATED",
            "booking": booking
        })

        ws_broadcast("bookings:all", {
            "type": "BOOKING_CREATED",
            "booking": booking
        })
    except Exception as err:
        log.error("Failed to broadcast WebSocket event", {"error": str(err)})

    log.info("Handled booking.created", {"bookingId": booking_id})


def register_booking_created_handler() -> None:
    event_bus.on("booking.created", handle_booking_created)
