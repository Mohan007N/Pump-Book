# FuelSlot Forecourt Reservation Engine — Scalability & High-Concurrency Guide

## 1. Scalability Dimensions & Objectives

The FuelSlot platform is architected to handle extreme forecourt traffic surges (e.g., peak morning commute hours, fuel price revision announcements, regional festive rushes) with zero dropped transactions, deterministic slot allocation, and sub-100ms response latencies.

### Target Performance SLA
| Metric | Target SLA | Architecture Enabler |
| :--- | :--- | :--- |
| **API p95 Response Time** | `< 45ms` | Async FastAPI + Non-blocking DB Connection Pool |
| **Slot Contention Latency** | `< 25ms` | In-memory slot availability + pessimistic row locking |
| **Forecourt Throughput** | `5,000+ RPS` | Horizontal API scaling (2 to 10+ pods) |
| **WebSocket Broadcast Latency** | `< 15ms` | Redis Pub/Sub cluster distribution |
| **Payment Webhook Processing** | `< 50ms` | Asynchronous durable RabbitMQ queue consumption |

---

## 2. Horizontal API Scaling Tier

```mermaid
graph TD
    ClientTraffic["🚗 10,000+ Concurrent Requests/sec"] --> Ingress["🌐 Nginx Ingress Controller / Cloud ALB"]
    
    subgraph K8sCluster["Kubernetes Cluster (fuelslot namespace)"]
        Ingress --> Svc["Kubernetes ClusterIP Service (fuelslot-api-service)"]
        
        Svc --> Pod1["FastAPI Pod 1 (2-4 Uvicorn Workers)"]
        Svc --> Pod2["FastAPI Pod 2 (2-4 Uvicorn Workers)"]
        Svc --> Pod3["FastAPI Pod 3 (2-4 Uvicorn Workers)"]
        Svc --> PodN["FastAPI Pod N (Autoscaled via HPA)"]

        HPA["⚖️ Horizontal Pod Autoscaler (HPA)\nTarget: 70% CPU / 75% Memory\nMin: 2 Pods | Max: 10 Pods"]
        HPA -.->|Scale Events| PodN
    end

    Pod1 --> SharedInfra["🐘 PostgreSQL Pool | ⚡ Redis Cluster | 🐇 RabbitMQ"]
    Pod2 --> SharedInfra
    Pod3 --> SharedInfra
    PodN --> SharedInfra
```

### Stateless Design Guarantees
1. **Zero Local Session State**: All user sessions are authenticated via cryptographically signed JWT tokens (`HS256`/`RS256`). API nodes do not store sticky in-memory user sessions.
2. **Ephemeral File System**: No local disk reliance for forecourt data. File uploads (e.g. station imagery, receipts) stream directly to S3-compatible cloud object stores.
3. **Pod Disruption Budget (PDB)**: Guaranteed `minAvailable: 1` ensures zero downtime during rolling upgrades or node drains.

---

## 3. Database Connection Pooling Strategy

PostgreSQL connection acquisition is often the primary bottleneck in high-concurrency Python applications. FuelSlot implements connection pooling using SQLAlchemy and native `psycopg3` pool adapters:

### Connection Pool Configuration Equation
$$\text{Max DB Connections} = (\text{Replicas} \times \text{Uvicorn Workers} \times \text{DB\_POOL\_SIZE}) + \text{OVERFLOW}$$

```ini
# Recommended High-Throughput Production Settings
DATABASE_URL=postgresql+psycopg://fuelslot:secret@postgres.internal:5432/fuelslot_prod
DB_POOL_SIZE=20          # Dedicated connections per pod
DB_MAX_OVERFLOW=30       # Surge burst connections during spikes
DB_POOL_TIMEOUT=15       # Fast fail if pool exhausted (prevents hung threads)
DB_POOL_RECYCLE=1800     # 30-minute pool recycle to prevent stale TCP sockets
```

```mermaid
sequenceDiagram
    participant Worker as API Worker Thread
    participant Pool as SQLAlchemy Connection Pool
    participant PG as PostgreSQL Server

    Worker->>Pool: Acquire Connection (timeout=15s)
    alt Connection Available in Pool
        Pool-->>Worker: Return Checked-Out Connection
    else All Connections Busy (Active < POOL_SIZE + OVERFLOW)
        Pool->>PG: Establish New Socket (Surge Connection)
        Pool-->>Worker: Return Surge Connection
    else Pool Completely Saturated
        Note over Pool: Blocks until connection released or 15s timeout
        Pool-->>Worker: Timeout Exception (HTTP 503 / Fast Fail)
    end
    Worker->>PG: Execute Atomic Forecourt Query
    Worker->>Pool: Return Connection (Connection Reset & Cleaned)
```

---

## 4. Multi-Layer Caching Architecture

FuelSlot utilizes a hierarchical caching pattern: **L1 Local Memory** + **L2 Distributed Redis**.

```mermaid
graph LR
    Req["Incoming API Request"] --> CheckL2["Check Redis L2 Cache"]
    CheckL2 -->|Cache Hit (sub-1ms)| Return["Return JSON Payload"]
    CheckL2 -->|Cache Miss / Redis Down| FallbackL1["Check Local In-Memory Cache"]
    FallbackL1 -->|Hit| Return
    FallbackL1 -->|Miss| DB["Authoritative PostgreSQL Query"]
    DB --> CacheWrite["Write to Redis (with TTL)"]
    CacheWrite --> Return
```

### Cache TTL Strategy by Entity
| Entity / Endpoint | TTL | Invalidation Trigger |
| :--- | :--- | :--- |
| **Fuel Prices** (`/api/v1/fuel-prices/today`) | 600s (10 min) | Midnight IOCL sync / Admin manual override |
| **Station Metadata** (`/api/pumps`) | 300s (5 min) | Pump operational status change / Admin edit |
| **Available Slots** (`/api/slots/{id}`) | 15s | On slot booking creation / slot cancellation |
| **Idempotency Responses** | 86,400s (24h) | Natural expiry after 24 hours |

---

## 5. Distributed Sliding-Window Rate Limiting

To prevent API abuse, slot hoarding bots, and denial-of-service attempts without relying on centralized bottlenecks, FuelSlot implements a **Redis Sorted Set (ZSET)** sliding window rate limiter:

### Sliding Window Algorithm
1. Key format: `rl:{client_ip_or_user_id}:{endpoint_hash}`
2. At timestamp $T$:
   - Remove elements older than $T - \text{window}$: `ZREMRANGEBYSCORE key 0 (T - window)`
   - Count current window requests: `ZCARD key`
   - If count $\ge$ limit: Return HTTP 429 + `Retry-After: 60`
   - Else: Add current request timestamp: `ZADD key T UUID` and set `EXPIRE key window`

```mermaid
graph TD
    Client["Client Request (IP: 203.0.113.19)"] --> Limiter["RateLimiter Middleware"]
    Limiter --> CheckRedis["Redis Available?"]
    
    CheckRedis -->|Yes| RedisZSET["Redis ZSET Sliding Window\nLimit: 60 req/min\nStrict Distributed Accuracy"]
    CheckRedis -->|No - Redis Outage| InMemFallback["Thread-Safe In-Memory Limiter\nGraceful Local Fallback\nPrevents Outage Blockade"]
    
    RedisZSET -->|Quota OK| Allow["Allow Request to Route"]
    RedisZSET -->|Limit Exceeded| Reject["Return HTTP 429 Too Many Requests\nHeader: Retry-After: 60"]
    InMemFallback -->|Quota OK| Allow
    InMemFallback -->|Limit Exceeded| Reject
```

---

## 6. Multi-Instance WebSocket Cluster Scaling

FuelSlot allows forecourt attendants and drivers to maintain live bidirectional WebSocket connections for instant queue updates. 

Because incoming WebSockets terminate at different Kubernetes pods, the cluster relies on **Redis Pub/Sub** to distribute broadcast events seamlessly:

```mermaid
graph TB
    subgraph MultiNodeCluster["FuelSlot Kubernetes Cluster"]
        Pod1["FastAPI Pod 1\n(1,500 WS Connections)"]
        Pod2["FastAPI Pod 2\n(2,000 WS Connections)"]
        Pod3["FastAPI Pod 3\n(1,800 WS Connections)"]
    end

    RedisBroker[("⚡ Redis Pub/Sub\nChannel: fuelslot:ws:broadcast")]

    Pod1 -->|Publish Event\norigin: 'pod-1'| RedisBroker
    RedisBroker -->|Distribute Payload| Pod2
    RedisBroker -->|Distribute Payload| Pod3

    Pod2 -->|Deduplicate & Dispatch| Conn2["Local Subscribers on Pod 2"]
    Pod3 -->|Deduplicate & Dispatch| Conn3["Local Subscribers on Pod 3"]
```

### Memory Footprint per Connection
- Uvicorn / Starlette WebSocket: $\approx 35\text{ KB}$ per idle connection.
- 10,000 concurrent connected forecourt attendants $\approx 350\text{ MB}$ RAM across the cluster.
- Low resource usage enables massive concurrency with minimal infrastructure overhead.

---

## 7. Capacity Planning & Throughput Benchmarks

| Cluster Size | Configured Specs | Max Concurrent Users | Expected Sustainable RPS |
| :--- | :--- | :--- | :--- |
| **Minimum (2 Pods)** | 2 Pods × 2 Workers (2 vCPU, 4GB RAM) | 2,500 active users | 800 - 1,200 RPS |
| **Standard (4 Pods)** | 4 Pods × 4 Workers (4 vCPU, 8GB RAM) | 8,000 active users | 2,400 - 3,500 RPS |
| **Peak Surge (10 Pods)** | 10 Pods × 4 Workers (10 vCPU, 20GB RAM) | 25,000 active users | 7,500 - 10,000+ RPS |
