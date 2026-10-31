# server/jobs/outbox_processor.py — Background Outbox Dispatch Worker
import time
from typing import Any
from server.database.connection import get_db
from server.events.event_bus import event_bus
from server.infrastructure.outbox_service import outbox_service
from server.infrastructure.rabbitmq_client import rabbitmq_client
from server.utils.logger import create_logger

log = create_logger("OutboxProcessor")

EVENT_QUEUE_ROUTING = {
    "booking.created": "booking.events",
    "booking.confirmed": "booking.events",
    "booking.cancelled": "booking.events",
    "booking.completed": "booking.events",
    "payment.order_created": "payment.events",
    "payment.verified": "payment.events",
    "payment.failed": "payment.events",
    "payment.webhook": "payment.webhooks",
    "refund.requested": "refund.jobs",
    "refund.completed": "refund.jobs",
    "settlement.created": "settlement.jobs",
    "fuel.completed": "fuel.events",
    "fuel_price.updated": "fuel_price.sync",
    "notification.sms": "notification.sms",
    "notification.email": "notification.email",
}


from server.websocket.channels import ws_broadcast


def process_outbox_events() -> int:
    """Processes pending transactional outbox events with resilient broker fallback & WebSocket dispatch."""
    db = get_db()
    pending = outbox_service.get_pending_events(db, limit=50)
    if not pending:
        return 0

    processed_count = 0
    for evt in pending:
        event_id = evt["id"]
        event_type = evt["event_type"]
        payload = evt.get("payload") or {}
        queue_name = EVENT_QUEUE_ROUTING.get(event_type, "booking.events")

        try:
            # 1. If RabbitMQ is available, publish to enterprise message queue
            if rabbitmq_client.is_connected:
                published = rabbitmq_client.publish(queue_name, payload, message_id=event_id)
                if not published:
                    log.warn(f"Broker rejected outbox event {event_id}; falling back to internal channels")

            # 2. Real-time forecourt & booking WebSocket broadcast
            if isinstance(payload, dict):
                booking = payload.get("booking") or {}
                pump_id = payload.get("pumpId") or booking.get("pumpId")
                booking_id = payload.get("bookingId") or booking.get("id") or evt.get("aggregate_id")
                slot_bay = payload.get("slotBay") or booking.get("slotBay") or "Bay 1"

                ws_payload = {
                    "type": "OUTBOX_EVENT",
                    "eventId": event_id,
                    "eventType": event_type,
                    "data": payload,
                }

                if pump_id:
                    ws_broadcast(f"forecourt:{pump_id}", ws_payload)
                    ws_broadcast(f"queue:{pump_id}", ws_payload)

                    # Dispatch specific real-time forecourt bay transitions
                    if event_type == "fuel.completed":
                        ws_broadcast(f"forecourt:{pump_id}", {
                            "type": "FORECOURT_BAY_UPDATE",
                            "eventType": "fuel.completed",
                            "pumpId": pump_id,
                            "bay": slot_bay,
                            "status": "AVAILABLE",
                            "booking": booking,
                            "actual": payload.get("actual") or booking.get("actualAmount"),
                            "refundAmount": payload.get("refundAmount", 0)
                        })
                        ws_broadcast(f"queue:{pump_id}", {
                            "type": "QUEUE_UPDATED",
                            "pumpId": pump_id
                        })
                    elif event_type in ("booking.created", "booking.confirmed"):
                        ws_broadcast(f"forecourt:{pump_id}", {
                            "type": "FORECOURT_BAY_UPDATE",
                            "eventType": event_type,
                            "pumpId": pump_id,
                            "bay": slot_bay,
                            "status": "RESERVED",
                            "booking": booking
                        })
                        ws_broadcast(f"queue:{pump_id}", {
                            "type": "QUEUE_UPDATED",
                            "pumpId": pump_id
                        })

                if booking_id:
                    ws_broadcast(f"booking:{booking_id}", ws_payload)

                ws_broadcast("forecourt:all", ws_payload)

            # 3. External notifications dispatch (SMS / Push simulation)
            if event_type == "fuel.completed":
                customer_id = (payload.get("booking") or {}).get("customerId") or "user-customer-demo"
                log.info(f"Dispatched external fuel completion notification & receipt for booking {booking_id} to customer {customer_id}")
            elif event_type == "booking.created":
                customer_id = (payload.get("booking") or {}).get("customerId") or "user-customer-demo"
                log.info(f"Dispatched external booking confirmation & QR pass for booking {booking_id} to customer {customer_id}")

            # 4. Mark outbox event as dispatched
            outbox_service.mark_published(db, event_id)
            processed_count += 1
        except Exception as e:
            log.warn(f"Failed to process outbox event {event_id} ({event_type}): {e}")
            outbox_service.mark_failed(db, event_id, str(e))

    return processed_count
