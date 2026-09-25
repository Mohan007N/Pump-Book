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


def process_outbox_events() -> int:
    """Processes pending transactional outbox events."""
    # When RabbitMQ is offline, events remain pending in database as per spec
    if not rabbitmq_client.is_connected:
        return 0

    db = get_db()
    pending = outbox_service.get_pending_events(db, limit=50)
    if not pending:
        return 0

    processed_count = 0
    for evt in pending:
        event_id = evt["id"]
        event_type = evt["event_type"]
        payload = evt["payload"]
        queue_name = EVENT_QUEUE_ROUTING.get(event_type, "booking.events")

        try:
            published = rabbitmq_client.publish(queue_name, payload, message_id=event_id)
            if published:
                outbox_service.mark_published(db, event_id)
                processed_count += 1
            else:
                outbox_service.mark_failed(db, event_id, "Broker rejected message")
        except Exception as e:
            log.warn(f"Failed to process outbox event {event_id} ({event_type}): {e}")
            outbox_service.mark_failed(db, event_id, str(e))

    return processed_count
