# FuelSlot Forecourt Reservation Engine — Failure Handling & Reliability Guide

## 1. Reliability Philosophy: Design for Chaos

In forecourt operations, system unavailability directly stalls physical vehicle queues, leading to forecourt congestion and revenue loss. The FuelSlot architecture is built upon the principle of **graceful degradation**:

1. **No Single Point of Failure**: External provider outages (payment gateways, SMS dispatchers, price aggregators) must never take down core slot reservation or QR validation capabilities.
2. **Deterministic Fallbacks**: Every networked dependency (Redis, RabbitMQ, PostgreSQL) has an autonomous fallback mode to keep critical booking operations functional.
3. **Zero Loss of Financial Transactions**: Outbox buffering and double-entry ledgers ensure every rupee and transaction state change is eventually persisted and settled.

---

## 2. Distributed Circuit Breaker Pattern

External third-party APIs (Razorpay, SMS gateways, Google Maps, IOCL price feeds) are notorious for transient network jitter and sudden outage spikes. Calling hung external endpoints exhausts application thread pools in seconds.

FuelSlot embeds an isolated **Circuit Breaker** state machine (`server/utils/circuit_breaker.py`):

```mermaid
stateDiagram-v2
    [*] --> CLOSED: Initial Healthy State

    CLOSED --> OPEN: Failure Threshold Exceeded\n(e.g., 5 consecutive errors)
    note right of CLOSED
        All calls routed to external provider.
        Failures increment error counter.
    end note

    OPEN --> HALF_OPEN: Cooldown Timer Elapsed\n(e.g., 30s recovery period)
    note right of OPEN
        Fast Fail: Immediate CircuitBreakerOpenError.
        No HTTP network calls attempted.
        Fallback logic executed instantly.
    end note

    HALF_OPEN --> CLOSED: Probe Call Succeeds
    HALF_OPEN --> OPEN: Probe Call Fails
    note right of HALF_OPEN
        Single canary request allowed through.
        Tests provider recovery.
    end note
```

### Pre-Configured Provider Circuit Breakers
| Provider Name | Failure Threshold | Cooldown | Fallback Behavior |
| :--- | :--- | :--- | :--- |
| **`razorpay`** | 5 failures | 30s | Return safe pending status; queue payment verification retry |
| **`sms_service`** | 3 failures | 60s | Buffer notification in RabbitMQ `notification.sms` queue |
| **`email_service`** | 5 failures | 60s | Log and buffer in Outbox; non-blocking to customer |
| **`maps_geocoding`**| 4 failures | 45s | Fallback to cached coordinates or Euclidean distance calculation |
| **`fuel_price_feed`**| 3 failures | 120s| Serve cached price with `verified=False` warning flag |

---

## 3. Transactional Outbox Pattern & Zero Message Loss

Traditional distributed architectures suffer from the **dual-write hazard**: updating a database and publishing to a message broker cannot be executed atomically across two different network endpoints without heavy 2PC protocols.

FuelSlot eliminates this hazard using the **Transactional Outbox Pattern**:

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Driver App
    participant API as FastAPI Node
    participant DB as PostgreSQL (ACID)
    participant OutboxWorker as Outbox Background Processor
    participant RabbitMQ as RabbitMQ Broker

    Customer->>API: POST /api/bookings (Create Reservation)
    
    rect rgb(240, 248, 255)
        Note over API,DB: Single Relational DB Transaction
        API->>DB: INSERT INTO bookings (status: AWAITING_PAYMENT)
        API->>DB: INSERT INTO outbox_events (event_type: 'booking.created', status: 'PENDING')
        DB-->>API: Commit Transaction OK
    end
    API-->>Customer: HTTP 201 Created (Booking Confirmed in DB)

    loop Every 2 Seconds (Outbox Poller)
        OutboxWorker->>DB: SELECT * FROM outbox_events WHERE status = 'PENDING' ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED
        DB-->>OutboxWorker: Return Pending Events
        
        alt RabbitMQ Broker Healthy
            OutboxWorker->>RabbitMQ: BasicPublish (Exchange: fuelslot.events, Persistent Mode)
            RabbitMQ-->>OutboxWorker: Ack Received
            OutboxWorker->>DB: UPDATE outbox_events SET status = 'PUBLISHED', published_at = NOW()
        else RabbitMQ Offline / Partitioned
            Note over OutboxWorker: Skip publishing; records remain safely 'PENDING' in DB
            OutboxWorker->>DB: Release DB Lock (No data lost)
        end
    end
```

---

## 4. RabbitMQ Retries & Dead Letter Queue (DLQ) Architecture

When asynchronous consumer workers fail to process a task (e.g., transient network drop to banking backend during settlement), FuelSlot applies exponential backoff retries before isolating the message into a Dead Letter Queue:

```mermaid
graph TD
    InboundMsg["Message from fuelslot.events"] --> Consumer["Worker Consumer Process"]
    Consumer --> ProcessTask{"Task Processing\nSucceeded?"}
    
    ProcessTask -->|Yes| Ack["Channel BasicAck\n(Message Consumed)"]
    ProcessTask -->|No / Transient Error| CheckRetry{"Retry Count < 3?"}
    
    CheckRetry -->|Yes| DelayQueue["Publish to Retry Delay Queue\n(x-message-ttl: 5s, 30s, 120s)"]
    DelayQueue -.->|TTL Expires| Requeue["Re-route to Original Queue"]
    Requeue --> Consumer
    
    CheckRetry -->|No (Exhausted)| RouteDLQ["Publish to fuelslot.dlx\n(Dead Letter Exchange)"]
    RouteDLQ --> DeadQueue["Store in *.dlq (e.g. payment.events.dlq)"]
    DeadQueue --> AlertOps["🚨 Prometheus DLQ Metric Alert\nOps Manual Intervention / Replay"]
```

---

## 5. Graceful Infrastructure Fallbacks

FuelSlot implements explicit fallback strategies for all critical infrastructure tiers:

### A. Redis Down Fallback
- **Distributed Lock**: Reverts to in-process `threading.Lock` per pod.
- **Sliding-Window Limiter**: Automatically fails open to an in-memory dictionary-based sliding window.
- **Cache**: Falls back to in-memory dictionary cache with TTL; missing items query PostgreSQL directly.
- **WebSocket Pub/Sub**: Operates in single-pod local broadcast mode; no server crash.
- **Reconnect Policy**: Exponential reconnect backoff with 30s cooldown and 0.2s socket timeout to prevent HTTP thread starvation.

### B. RabbitMQ Down Fallback
- **Event Dispatching**: Outbox events accumulate safely in the relational database `outbox_events` table.
- **Recovery**: As soon as RabbitMQ rejoins the cluster, the `OutboxProcessor` drains pending events chronologically without message loss.

### C. Database Connection Partition Fallback
- **PostgreSQL Unavailable**: In local testing/dev environments, the connection layer switches to SQLite with Write-Ahead Logging (`WAL`) mode enabled (`journal_mode=WAL`, `synchronous=NORMAL`).
- **Readiness Probes**: Kubernetes `/api/health/ready` immediately marks the pod unready (stopping traffic ingress), while `/api/health/live` remains alive to avoid endless pod restart thrashing.

---

## 6. Financial Integrity & Double-Entry Ledger Protection

```mermaid
graph LR
    subgraph PaymentFlow["Payment Completion Event"]
        Event["Booking Completed Event\nAmount: ₹850.00 (85000 paise)"]
    end

    subgraph LedgerTransaction["Atomic Double-Entry Balancing"]
        Debit["Debit: Forecourt Attendant Account\nAmount: ₹850.00"]
        CreditPump["Credit: Pump Owner Payable\nAmount: ₹833.00 (98%)"]
        CreditPlatform["Credit: Platform Commission\nAmount: ₹17.00 (2%)"]
    end

    Event --> Debit
    Debit --- CreditPump
    CreditPump --- CreditPlatform
    CreditPlatform --> AuditCheck["Audit Assertion:\nDebit Total == Credit Total\n(85000 == 83300 + 1700)"]
```

- **Paise Precision**: All monetary calculations are performed in integer paise ($1 \text{ INR} = 100 \text{ paise}$), preventing IEEE-754 floating-point rounding discrepancies.
- **Cryptographic Webhook Validation**: Razorpay webhook payloads are verified with `hmac.new(secret, body, sha256)` before any state change is initiated.
- **Idempotent Settlement**: Duplicate settlement runs will detect existing transactions via unique composite constraints `(booking_id, entry_type)`.
