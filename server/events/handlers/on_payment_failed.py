# server/events/handlers/on_payment_failed.py — Broadcast payment failure & notify customer
from datetime import datetime
from server.events.event_bus import event_bus
from server.database.repositories.notification_repository import notification_repository
from server.websocket.channels import ws_broadcast
from server.utils.helpers import generate_id
from server.utils.logger import create_logger

log = create_logger("Event:PaymentFailed")


def handle_payment_failed(data: dict) -> None:
    booking_id = data.get("bookingId")
    order_id = data.get("orderId")
    reason = data.get("reason") or data.get("errorCode") or "PAYMENT_FAILED"
    description = data.get("errorDescription") or "Payment could not be completed"
    customer_id = data.get("customerId") or "user-customer-demo"

    # Create notification for customer
    try:
        notification_repository.create({
            "id": generate_id("notif"),
            "userId": customer_id,
            "title": "Payment Unsuccessful",
            "message": f"Payment attempt for booking #{booking_id} was unsuccessful ({description}). Please retry.",
            "timestamp": datetime.now().strftime("%d %b %Y, %I:%M %p"),
            "read": False,
            "type": "payment",
            "bookingId": booking_id,
        })
    except Exception as err:
        log.error(f"Failed to create payment failure notification: {err}")

    # WebSocket broadcasts
    try:
        payload = {
            "type": "PAYMENT_FAILED",
            "bookingId": booking_id,
            "orderId": order_id,
            "reason": reason,
            "description": description,
        }
        if booking_id:
            ws_broadcast(f"booking:{booking_id}", payload)
        if customer_id:
            ws_broadcast(f"user:{customer_id}", payload)

    except Exception as err:
        log.error(f"Failed to broadcast payment failed WebSocket event: {err}")

    log.warn(f"Handled payment.failed for booking {booking_id}: {reason}")


def register_payment_failed_handler() -> None:
    event_bus.on("payment.failed", handle_payment_failed)
