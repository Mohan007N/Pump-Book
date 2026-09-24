# server/events/handlers/on_payment_verified.py — Broadcast payment verification & update forecourt queue
from datetime import datetime
from server.events.event_bus import event_bus
from server.database.repositories.notification_repository import notification_repository
from server.websocket.channels import ws_broadcast
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("Event:PaymentVerified")


def handle_payment_verified(data: dict) -> None:
    booking = data.get("booking", {})
    booking_id = data.get("bookingId") or booking.get("id")
    customer_id = data.get("customerId") or booking.get("customerId") or "user-customer-demo"
    pump_id = data.get("pumpId") or booking.get("pumpId")
    payment_id = data.get("paymentId")
    amount = data.get("amount") or booking.get("totalPaid")

    # 1. Create in-app notification for the customer
    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "userId": customer_id,
            "title": "Payment Confirmed!",
            "message": f"Payment of Rs.{amount} verified via Razorpay (ID: {payment_id}). Your express forecourt pass is now active.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "payment",
            "bookingId": booking_id,
        })
    except Exception as err:
        log.error(f"Failed to create payment notification: {err}")

    # 2. Real-time WebSocket broadcasts
    try:
        payload = {
            "type": "PAYMENT_VERIFIED",
            "bookingId": booking_id,
            "paymentId": payment_id,
            "amount": amount,
            "booking": booking,
        }

        # Specific booking channel
        ws_broadcast(f"booking:{booking_id}", payload)

        # Customer's private channel
        ws_broadcast(f"user:{customer_id}", payload)

        # Attendant queue channel
        if pump_id:
            ws_broadcast(f"queue:{pump_id}", {
                "type": "QUEUE_UPDATED",
                "pumpId": pump_id,
                "booking": {
                    "id": booking_id,
                    "customerName": booking.get("customerName"),
                    "vehicleNumber": booking.get("vehicleNumber"),
                    "timeSlot": booking.get("timeSlot"),
                    "status": "CONFIRMED",
                    "paymentStatus": "PAID",
                },
            })

        # Global administrative channels
        ws_broadcast("bookings:all", {
            "type": "BOOKING_UPDATED",
            "booking": booking,
        })
        ws_broadcast("payments:all", payload)

    except Exception as err:
        log.error(f"Failed to broadcast payment verified WebSocket event: {err}")

    log.info(f"Handled payment.verified for booking {booking_id} (Payment: {payment_id})")


def register_payment_verified_handler() -> None:
    event_bus.on("payment.verified", handle_payment_verified)
