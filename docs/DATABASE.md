# FuelSlot Forecourt Reservation Engine — Database & Data Integrity Architecture

## 1. Dual-Engine Persistence Philosophy

FuelSlot operates an intelligent **dual-engine persistence abstraction** (`server/database/connection.py`) engineered to provide:
1. **Production Rigor**: High-throughput PostgreSQL 16 connection pooling via `psycopg3` and `SQLAlchemy`.
2. **Zero-Friction Developer Experience**: Automated zero-setup fallback to SQLite with Write-Ahead Logging (`WAL`) enabled.

```mermaid
graph TD
    AppCode["FastAPI Application & Repositories"] --> EngineSwitch{"DATABASE_URL starts with\n'postgresql'?"}
    
    EngineSwitch -->|Yes (Production)| PGPool["🐘 PostgreSQL Connection Pool (psycopg3)\n• Pool Size: 20-50\n• Connection Timeout: 15s\n• Strict ACID Row Locks (FOR UPDATE)"]
    EngineSwitch -->|No (Dev / Local Fallback)| SQLiteWAL["🗄️ SQLite Engine (WAL Mode)\n• PRAGMA journal_mode = WAL\n• PRAGMA synchronous = NORMAL\n• PRAGMA busy_timeout = 5000\n• Row Factory: Dict-Compatible"]
```

---

## 2. Migration Architecture (`migration_001` through `migration_006`)

FuelSlot enforces sequential, idempotent migrations executed automatically on server startup:

```mermaid
graph LR
    M1["001: Core Entities\n(Users, Pumps, Slots, Bookings)"] --> M2["002: Forecourt Staff\n(Attendants, Shifts)"]
    M2 --> M3["003: Notifications\n(SMS/Email History)"]
    M3 --> M4["004: Settlements\n(Daily Payouts)"]
    M4 --> M5["005: Payments\n(Razorpay Transactions)"]
    M5 --> M6["006: Cloud-Ready Architecture\n(Outbox, Idempotency, Ledger, Indexes)"]
```

### Migration History & Scope
- **`migration_001_initial.py`**: Base relational schema for forecourt stations, fuel nozzles, time slots, customer bookings, and status timestamps.
- **`migration_002_staff.py`**: Multi-station attendant role assignments, shift schedules, and operational access controls.
- **`migration_003_notifications.py`**: SMS, push notification, and email audit logs with delivery statuses.
- **`migration_004_settlements.py`**: Pump owner daily automated settlements, gross amounts, and net payout records.
- **`migration_005_payments.py`**: Dedicated `payment_transactions` table capturing Razorpay order IDs, payment IDs, signatures, amounts, and webhook states.
- **`migration_006_cloud_ready.py`**: Enterprise upgrade tables (`outbox_events`, `idempotency_keys`, `financial_ledger`) plus performance indexes.

---

## 3. Cloud-Ready Schema Specifications

### A. Transactional Outbox Table (`outbox_events`)
Guarantees reliable message publication without distributed two-phase commit transactions.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(64)` | `PRIMARY KEY` | Unique event identifier (`evt-...`) |
| `event_type` | `VARCHAR(64)` | `NOT NULL` | Routing key (e.g., `booking.created`, `payment.verified`) |
| `aggregate_type` | `VARCHAR(64)` | `NOT NULL` | Domain entity name (e.g., `booking`, `payment`) |
| `aggregate_id` | `VARCHAR(64)` | `NOT NULL` | ID of the mutated entity |
| `payload` | `TEXT` | `NOT NULL` | JSON serialized domain event payload |
| `status` | `VARCHAR(20)` | `DEFAULT 'PENDING'` | `PENDING`, `PUBLISHED`, `FAILED` |
| `retry_count` | `INTEGER` | `DEFAULT 0` | Current dispatch attempt counter |
| `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Time event was committed to DB |
| `published_at` | `TIMESTAMP` | `NULL` | Time acknowledged by RabbitMQ |

### B. Idempotency Table (`idempotency_keys`)
Guarantees at-most-once processing for all mutating HTTP requests.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `key` | `VARCHAR(255)` | `PRIMARY KEY` | Client-provided `Idempotency-Key` token |
| `endpoint` | `VARCHAR(255)` | `NOT NULL` | API route path (e.g. `/api/bookings`) |
| `request_hash` | `VARCHAR(64)` | `NOT NULL` | SHA-256 fingerprint of the request payload |
| `response_status` | `INTEGER` | `NOT NULL` | HTTP status code to replay (e.g., 201) |
| `response_body` | `TEXT` | `NOT NULL` | Cached JSON response body |
| `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Record creation timestamp |
| `expires_at` | `TIMESTAMP` | `NOT NULL` | Auto-expiration time (TTL: 24 hours) |

### C. Double-Entry Financial Ledger (`financial_ledger`)
Immutable financial ledger guaranteeing that forecourt debits, owner credits, and platform commissions balance to zero.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(64)` | `PRIMARY KEY` | Unique ledger entry ID (`led-...`) |
| `booking_id` | `VARCHAR(64)` | `NOT NULL` | Associated reservation ID |
| `pump_id` | `VARCHAR(64)` | `NOT NULL` | Forecourt station ID |
| `entry_type` | `VARCHAR(32)` | `NOT NULL` | `PUMP_PAYABLE`, `PLATFORM_FEE`, `REFUND_DEBIT` |
| `amount` | `NUMERIC(12, 2)` | `NOT NULL` | Amount in Indian Rupees (INR) |
| `amount_paise` | `BIGINT` | `NOT NULL` | Exact integer paise ($1\text{ INR} = 100\text{ paise}$) |
| `debit_credit` | `VARCHAR(10)` | `NOT NULL` | `DEBIT` or `CREDIT` |
| `currency` | `VARCHAR(3)` | `DEFAULT 'INR'` | Currency code |
| `description` | `VARCHAR(255)` | `NULL` | Human-readable audit note |
| `metadata` | `TEXT` | `NULL` | JSON metadata |
| `created_at` | `TIMESTAMP` | `DEFAULT CURRENT_TIMESTAMP` | Immutable entry creation timestamp |

---

## 4. High-Throughput Indexing Strategy

To maintain sub-5ms queries under heavy forecourt concurrency, FuelSlot creates specialized composite B-Tree indexes:

```sql
-- 1. Accelerates forecourt queue & slot lookups by station and date
CREATE INDEX IF NOT EXISTS idx_bookings_pump_date ON bookings(pump_id, date);

-- 2. Accelerates customer booking history queries
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);

-- 3. Enables non-blocking outbox poller polling (SELECT FOR UPDATE SKIP LOCKED)
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_events(status, created_at);

-- 4. Fast idempotency key lookups and TTL sweeps
CREATE INDEX IF NOT EXISTS idx_idempotency_lookup ON idempotency_keys(key, expires_at);

-- 5. Financial ledger audit aggregation by booking and pump
CREATE INDEX IF NOT EXISTS idx_ledger_booking ON financial_ledger(booking_id);
CREATE INDEX IF NOT EXISTS idx_ledger_pump_created ON financial_ledger(pump_id, created_at);
```

---

## 5. Concurrency Control & Row Locking

To eliminate overselling slots when multiple drivers attempt to book the final available forecourt nozzle simultaneously:

```mermaid
sequenceDiagram
    participant Driver1 as Driver A (App 1)
    participant Driver2 as Driver B (App 2)
    participant DB as PostgreSQL 16 (Serializable/Read Committed)

    Driver1->>DB: BEGIN TRANSACTION;
    Driver2->>DB: BEGIN TRANSACTION;

    Driver1->>DB: SELECT * FROM slots WHERE pump_id='P1' AND time='10:00' FOR UPDATE;
    Note over DB: Locks slot row exclusively for Driver A

    Driver2->>DB: SELECT * FROM slots WHERE pump_id='P1' AND time='10:00' FOR UPDATE;
    Note over DB: Driver B waits for lock release

    Driver1->>DB: Capacity = 1. Remaining = 1. Accept booking.
    Driver1->>DB: UPDATE slots SET available = available - 1;
    Driver1->>DB: INSERT INTO bookings ...;
    Driver1->>DB: COMMIT;
    Note over DB: Lock released. Driver B now reads updated row.

    DB-->>Driver2: Returns slot (available = 0)
    Driver2->>Driver2: Capacity = 0. Slot full!
    Driver2->>DB: ROLLBACK;
    Driver2-->>Driver2: Return HTTP 409 Conflict (Slot Full)
```

### Locking Rules
1. **Pessimistic Row Locking (`FOR UPDATE`)**: Prevents race conditions during slot reservations.
2. **Skip Locked Polling (`SKIP LOCKED`)**: Used by the outbox processor to allow multiple worker processes to fetch distinct pending batches without blocking each other.
3. **Explicit Commit Boundaries**: All repository mutations explicitly commit their write transactions, eliminating lingering database table locks.
