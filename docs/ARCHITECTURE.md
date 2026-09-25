# FuelSlot Forecourt Reservation Engine — System Architecture

## 1. Executive Architecture Overview

FuelSlot is an enterprise-grade, high-concurrency forecourt slot reservation and automated fueling management engine. Designed as a **resilient modular monolith with an asynchronous, event-driven worker topology**, FuelSlot achieves ultra-low latency forecourt coordination while guaranteeing strict transactional consistency, idempotent payment settlement, and multi-node horizontal scalability.

### Core Architectural Principles
- **Authoritative Data Integrity**: PostgreSQL acts as the single authoritative source of truth in production with connection pooling (`psycopg3`/`SQLAlchemy`). Embedded SQLite in Write-Ahead-Logging (`WAL`) mode provides a seamless zero-configuration development fallback.
- **Zero-Loss Async Messaging**: The **Transactional Outbox Pattern** guarantees that domain events are written atomically within the same database transaction as business mutations, eliminating dual-write failure states.
- **Cluster-Wide Real-Time Synchronization**: Multi-instance API pods communicate via **Redis Pub/Sub** to broadcast forecourt events across distributed WebSocket connections without node affinity.
- **Fault-Isolated Perimeter**: Resilient distributed **Circuit Breakers** isolate external third-party dependencies (Razorpay, SMS, Email, Mapping providers) to prevent cascading thread exhaustion.
- **Stateless Horizontal Scalability**: API nodes are completely stateless, allowing Kubernetes Horizontal Pod Autoscalers (HPA) to scale dynamically between 2 and 10+ replicas based on real-time traffic surges.

---

## 2. High-Level System Topology

```mermaid
graph TB
    subgraph Clients["Clients & Edge Tier"]
        Customer["📱 Customer React App"]
        Attendant["📲 Attendant PWA"]
        Admin["💻 Admin Operations Portal"]
        Prometheus["📊 Prometheus Scraper"]
        Ingress["🌐 Nginx Ingress / ALB (SSL Termination)"]
    end

    subgraph APITier["FastAPI Stateless Cluster (HPA 2-10 Replicas)"]
        Pod1["Pod: fuelslot-api-1"]
        Pod2["Pod: fuelslot-api-2"]
        PodN["Pod: fuelslot-api-N"]
    end

    subgraph MiddlewarePipeline["Request Processing Pipeline"]
        CORS["CORS Middleware"]
        MetricsMW["Prometheus Metrics (/metrics)"]
        IdemMW["Idempotency Filter (Redis/DB)"]
        RateLimitMW["Sliding Window Rate Limiter"]
        AuthMW["JWT & RBAC Security Layer"]
    end

    subgraph DataTier["Authoritative Persistence & In-Memory Tier"]
        PG[("🐘 PostgreSQL 16 (Primary DB)\n[Connection Pool: 20-50]")]
        Redis[("⚡ Redis 7.2\n[Cache, Sliding Limiter, WS Pub/Sub]")]
    end

    subgraph MessagingTier["Message Broker & Dead-Letter Isolation"]
        RMQ[("🐇 RabbitMQ 3.13\n[Topic Exchange: fuelslot.events]")]
        DLQ[("🛑 RabbitMQ DLX\n[Dead Letter Queues: *.dlq]")]
    end

    subgraph BackgroundWorkers["Asynchronous Worker Tier"]
        OutboxWorker["📤 Outbox Event Publisher"]
        TaskWorker["⚙️ RabbitMQ Consumer Workers"]
        Scheduler["⏰ FuelSlot Cron Scheduler"]
    end

    subgraph ExternalServices["External Payment & Telemetry Gateways"]
        Razorpay["💳 Razorpay Payment Gateway"]
        SMS["✉️ SMS / Email Notification Provider"]
        GovtSync["⛽ National Fuel Price Feed"]
    end

    Customer --> Ingress
    Attendant --> Ingress
    Admin --> Ingress
    Prometheus --> Ingress

    Ingress --> Pod1
    Ingress --> Pod2
    Ingress --> PodN

    Pod1 --> MiddlewarePipeline
    Pod2 --> MiddlewarePipeline
    PodN --> MiddlewarePipeline

    MiddlewarePipeline --> PG
    MiddlewarePipeline --> Redis

    Pod1 <-->|WS Broadcast| Redis
    Pod2 <-->|WS Broadcast| Redis
    PodN <-->|WS Broadcast| Redis

    PG -.->|Outbox Table| OutboxWorker
    OutboxWorker --> RMQ
    RMQ --> TaskWorker
    RMQ -.->|Failures / Retries| DLQ

    TaskWorker --> Razorpay
    TaskWorker --> SMS
    Scheduler --> GovtSync
```

---

## 3. Request Lifecycle & Middleware Pipeline

Every inbound HTTP request traverses a hardened middleware pipeline designed for security, observability, rate mitigation, and duplicate request idempotency:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / Mobile App
    participant Ingress as Ingress Controller
    participant Metrics as Prometheus Middleware
    participant Idem as Idempotency Middleware
    participant RateLimiter as Distributed Rate Limiter
    participant Auth as Auth & RBAC Guard
    participant Service as Business Domain Service
    participant DB as PostgreSQL (WAL)
    participant Redis as Redis Cache
    participant Outbox as Outbox Service

    Client->>Ingress: HTTP POST /api/bookings [Headers: Idempotency-Key, Bearer Token]
    Ingress->>Metrics: Forward Request (Start Timer)
    Metrics->>Idem: Check Idempotency-Key
    
    alt Idempotency Key Exists in Redis/DB
        Idem-->>Client: Return 200/201 Cached Response [Header: X-Idempotent-Replay: true]
    else Key Is New
        Idem->>RateLimiter: Check Sliding Window Quota
        RateLimiter->>Redis: ZREMRANGEBYSCORE & ZCARD
        
        alt Rate Limit Exceeded (>60 req/min)
            RateLimiter-->>Client: HTTP 429 Too Many Requests [Retry-After: 60]
        else Quota Available
            RateLimiter->>Auth: Validate JWT & Claims
            Auth->>Service: Execute create_booking()
            
            critical Atomic DB Transaction
                Service->>DB: Check Slot Capacity & Lock (FOR UPDATE)
                Service->>DB: Insert Booking Record (Status: CREATED/AWAITING_PAYMENT)
                Service->>Outbox: Record Outbox Event ('booking.created')
                DB-->>Service: Commit Transaction
            end

            Service->>Redis: Cache Idempotency Response (TTL: 24h)
            Service-->>Idem: Response Payload
            Idem-->>Metrics: Record Latency & HTTP 201
            Metrics-->>Client: HTTP 201 Created [JSON Booking Data]
        end
    end
```

---

## 4. Asynchronous Messaging & Transactional Outbox Pattern

To eliminate distributed 2-Phase-Commit (2PC) anti-patterns and guarantee zero message loss during network partitions or broker downtime:

1. **Transactional Insertion**: Business changes (`bookings`, `financial_ledger`) and domain events (`outbox_events`) are written in the exact same relational transaction.
2. **Decoupled Background Poller**: The `OutboxProcessor` continuously polls `outbox_events WHERE status = 'PENDING'` with exponential backoff.
3. **Durable Broker Publishing**: Events are delivered to RabbitMQ topic exchange `fuelslot.events` with delivery mode 2 (persistent).
4. **Dead Letter Routing**: Poison messages or unresolvable failures route automatically to `fuelslot.dlx` after 3 retry attempts, alerting on-call engineers.

```mermaid
graph LR
    subgraph TransactionScope["Relational DB Transaction (ACID)"]
        Mutation["1. Insert/Update\nBooking Record"]
        OutboxEntry["2. Insert Outbox Event\nstatus = 'PENDING'"]
        Mutation --- OutboxEntry
    end

    subgraph PublisherJob["Outbox Background Dispatcher"]
        Worker["Outbox Processor\n(Periodic Poll / Advisory Lock)"]
        Publish["RabbitMQ Publisher\n(Persistent Message)"]
    end

    subgraph Broker["RabbitMQ Messaging Tier"]
        Exchange["Exchange: fuelslot.events\n(Type: Topic)"]
        Queue1["Queue: booking.events"]
        Queue2["Queue: payment.events"]
        Queue3["Queue: notification.sms"]
        DLX["Exchange: fuelslot.dlx\n(Dead Letter)"]
        DLQ["Queue: *.dlq"]
    end

    OutboxEntry -.-> Worker
    Worker --> Publish
    Publish --> Exchange
    Exchange --> Queue1
    Exchange --> Queue2
    Exchange --> Queue3
    Queue1 -.->|Max Retries Exceeded| DLX
    DLX --> DLQ
```

---

## 5. Multi-Instance WebSocket Synchronization

When multiple API replicas run behind a round-robin load balancer, clients connected to Pod A must immediately receive updates triggered on Pod B (e.g. forecourt queue movements, slot closures, payment verifications).

```mermaid
sequenceDiagram
    actor MobileClientA as Attendant App (Pod 1)
    actor MobileClientB as Driver App (Pod 2)
    participant Pod1 as API Pod 1
    participant Redis as Redis Pub/Sub (fuelslot:ws:broadcast)
    participant Pod2 as API Pod 2

    MobileClientA->>Pod1: Connect WebSocket ws://fuelslot/ws
    Pod1->>MobileClientA: Connected (Subscription: pump-1)
    
    MobileClientB->>Pod2: Connect WebSocket ws://fuelslot/ws
    Pod2->>MobileClientB: Connected (Subscription: pump-1)

    Note over Pod1: Driver arrives at station; QR validated
    Pod1->>Pod1: Local Broadcast to Pod 1 subscribers
    Pod1->>Redis: PUBLISH fuelslot:ws:broadcast {type: 'BOOKING_UPDATED', pumpId: 'pump-1', origin: 'pod-1'}
    Redis-->>Pod2: Notification Delivered
    Note over Pod2: Pod 2 detects origin != 'pod-2'; dispatches to local connections
    Pod2->>MobileClientB: Push Event: {type: 'BOOKING_UPDATED', status: 'ARRIVED'}
```

---

## 6. Security & Financial Ledger Architecture

- **State Machine Integrity**: All booking transitions follow an enforced acyclic directed state machine:
  `CREATED` → `AWAITING_PAYMENT` → `CONFIRMED` → `ARRIVING` → `ARRIVED` → `QR_VALIDATED` → `FUELING` → `COMPLETED`.
- **Double-Entry Financial Accounting**: Fuel dispensing mutations write immutable double-entry ledger rows (`PUMP_PAYABLE`, `PLATFORM_FEE`, `REFUND_DEBIT`) tracked in both rupee decimals and exact integer paise, preventing floating-point truncation errors.
- **Fail-Safe Third Party Gateways**: Razorpay webhook validation strictly executes server-side cryptographic HMAC-SHA256 signature verification.
