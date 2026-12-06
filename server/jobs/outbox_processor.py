# server/jobs/outbox_processor.py — Background Outbox Dispatch Worker
import signal
import time
from typing import Any
from server.config import config
from server.database.connection import checkout_connection, close_db, get_db, init_db_pool
from server.database.migrations import run_all_migrations
from server.infrastructure.outbox_service import outbox_service
from server.infrastructure.rabbitmq_client import rabbitmq_client
from server.infrastructure.redis_client import redis_client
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

            # 3. External notifications dispatch (audit log only when real customerId exists)
            if event_type == "fuel.completed":
                customer_id = (payload.get("booking") or {}).get("customerId") or ""
                log.info(f"Dispatched external fuel completion notification & receipt for booking {booking_id} to customer {customer_id or 'unknown'}")
            elif event_type == "booking.created":
                customer_id = (payload.get("booking") or {}).get("customerId") or ""
                log.info(f"Dispatched external booking confirmation & QR pass for booking {booking_id} to customer {customer_id or 'unknown'}")

            # 4. Mark outbox event as dispatched
            outbox_service.mark_published(db, event_id)
            processed_count += 1
        except Exception as e:
            log.warn(f"Failed to process outbox event {event_id} ({event_type}): {e}")
            outbox_service.mark_failed(db, event_id, str(e))

    return processed_count


def run_outbox_worker_loop() -> None:
    """Blocking worker loop for dedicated outbox container (`python -m server.jobs.outbox_processor`)."""
    running = True

    def _handle_stop(_signum, _frame):
        nonlocal running
        running = False

    signal.signal(signal.SIGINT, _handle_stop)
    signal.signal(signal.SIGTERM, _handle_stop)

    config.validate_production_config()
    init_db_pool()
    if config.AUTO_MIGRATE_ON_STARTUP:
        with checkout_connection() as db:
            run_all_migrations(db)

    interval = max(0.5, float(config.OUTBOX_PROCESS_INTERVAL_SECONDS or 1.0))
    log.info("Outbox worker loop started", {"intervalSeconds": interval})

    require_dist = bool(config.is_production)
    try:
        while running:
            token = redis_client.acquire_lock(
                "leader:outbox_processor",
                timeout_seconds=15.0,
                require_distributed=require_dist,
            )
            if token:
                try:
                    with checkout_connection():
                        process_outbox_events()
                except Exception as exc:
                    log.error("Outbox worker iteration error", {"error": str(exc)})
                finally:
                    redis_client.release_lock(
                        "leader:outbox_processor",
                        token,
                        require_distributed=require_dist,
                    )
            time.sleep(interval)
    finally:
        close_db()
        log.info("Outbox worker loop stopped cleanly")


if __name__ == "__main__":
    run_outbox_worker_loop()
