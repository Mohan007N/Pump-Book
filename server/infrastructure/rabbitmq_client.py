# server/infrastructure/rabbitmq_client.py — Resilient RabbitMQ Message Broker Client
import json
import threading
import time
import uuid
from typing import Any, Callable, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("RabbitMQ")

# Standard Queues as requested by Architecture Master Spec
QUEUES = [
    "booking.events",
    "payment.events",
    "payment.webhooks",
    "notification.email",
    "notification.sms",
    "refund.jobs",
    "settlement.jobs",
    "fuel.events",
    "analytics.events",
    "fuel_price.sync",
]

DLX_NAME = "fuelslot.dlx"
DEFAULT_EXCHANGE = "fuelslot.events"


class RabbitMQClient:
    def __init__(self):
        self._connection = None
        self._channel = None
        self._is_connected = False
        self._last_attempt = 0.0
        self._lock = threading.Lock()
        self._consumers: list[threading.Thread] = []
        self._init_connection()

    def _init_connection(self) -> None:
        if not config.RABBITMQ_ENABLED:
            return
        now = time.time()
        if now - self._last_attempt < 30.0:
            return
        self._last_attempt = now

        try:
            import pika
            parameters = pika.URLParameters(config.RABBITMQ_URL)
            parameters.socket_timeout = 0.3
            parameters.connection_attempts = 1
            parameters.retry_delay = 1

            self._connection = pika.BlockingConnection(parameters)
            self._channel = self._connection.channel()
            self._declare_topology()
            self._is_connected = True
            log.info(f"Connected to RabbitMQ at {config.RABBITMQ_URL}")
        except Exception as e:
            self._is_connected = False
            self._connection = None
            self._channel = None
            log.info(f"RabbitMQ unavailable at {config.RABBITMQ_URL} ({type(e).__name__}); operating in resilient outbox mode")

    def _declare_topology(self) -> None:
        """Declares durable topic exchanges, queues, and dead-letter exchanges (DLQ)."""
        import pika
        if not self._channel:
            return

        # 1. Dead Letter Exchange & Queues
        self._channel.exchange_declare(exchange=DLX_NAME, exchange_type="topic", durable=True)

        # 2. Main Topic Exchange
        self._channel.exchange_declare(exchange=DEFAULT_EXCHANGE, exchange_type="topic", durable=True)

        # 3. Declare each queue with dead-letter exchange configuration
        for q in QUEUES:
            dlq_name = f"{q}.dlq"
            # Declare DLQ
            self._channel.queue_declare(queue=dlq_name, durable=True)
            self._channel.queue_bind(exchange=DLX_NAME, queue=dlq_name, routing_key=dlq_name)

            # Declare Main Queue pointing to DLX
            args = {
                "x-dead-letter-exchange": DLX_NAME,
                "x-dead-letter-routing-key": dlq_name,
            }
            self._channel.queue_declare(queue=q, durable=True, arguments=args)
            self._channel.queue_bind(exchange=DEFAULT_EXCHANGE, queue=q, routing_key=q)

    @property
    def is_connected(self) -> bool:
        if not self._connection or not config.RABBITMQ_ENABLED:
            return False
        return self._connection.is_open

    def check_health(self) -> tuple[bool, float, str]:
        """Readiness check returning (status, latency_ms, message)."""
        if not config.RABBITMQ_ENABLED:
            return True, 0.0, "disabled (outbox fallback)"
        if not self.is_connected:
            return False, 0.0, "offline (outbox queue active)"
        return True, 1.0, "connected"

    def publish(self, queue: str, payload: dict[str, Any], message_id: Optional[str] = None) -> bool:
        """Publishes a durable, persistent message to the specified queue."""
        if not self.is_connected or not self._channel:
            return False

        with self._lock:
            try:
                import pika
                body = json.dumps(payload)
                msg_id = message_id or str(uuid.uuid4())
                properties = pika.BasicProperties(
                    delivery_mode=2,  # Make message persistent on disk
                    content_type="application/json",
                    message_id=msg_id,
                    timestamp=int(time.time()),
                )
                self._channel.basic_publish(
                    exchange=DEFAULT_EXCHANGE,
                    routing_key=queue,
                    body=body,
                    properties=properties,
                    mandatory=True,
                )
                log.debug(f"Published message {msg_id} to queue {queue}")
                return True
            except Exception as e:
                log.warn(f"Failed to publish to RabbitMQ queue {queue}: {e}")
                self._is_connected = False
                return False

    def start_consumer(self, queue: str, callback: Callable[[dict[str, Any]], bool]) -> None:
        """Starts a durable consumer in a dedicated background worker thread."""
        if not config.RABBITMQ_ENABLED:
            return

        def _worker():
            while True:
                try:
                    import pika
                    parameters = pika.URLParameters(config.RABBITMQ_URL)
                    parameters.socket_timeout = 10.0
                    conn = pika.BlockingConnection(parameters)
                    ch = conn.channel()
                    ch.basic_qos(prefetch_count=10)

                    def _on_msg(channel, method, properties, body):
                        try:
                            data = json.loads(body.decode("utf-8"))
                            success = callback(data)
                            if success:
                                channel.basic_ack(delivery_tag=method.delivery_tag)
                            else:
                                channel.basic_nack(delivery_tag=method.delivery_tag, requeue=False)
                        except Exception as ex:
                            log.error(f"Consumer error in queue {queue}: {ex}")
                            channel.basic_nack(delivery_tag=method.delivery_tag, requeue=False)

                    ch.basic_consume(queue=queue, on_message_callback=_on_msg)
                    log.info(f"Started durable RabbitMQ consumer on queue: {queue}")
                    ch.start_consuming()
                except Exception as e:
                    log.debug(f"Consumer for {queue} waiting to reconnect: {e}")
                    time.sleep(5.0)

        t = threading.Thread(target=_worker, daemon=True, name=f"rabbitmq-consumer-{queue}")
        t.start()
        self._consumers.append(t)


rabbitmq_client = RabbitMQClient()
