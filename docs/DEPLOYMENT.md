# FuelSlot Forecourt Reservation Engine — Deployment & Operations Runbook

## 1. Container Architecture & Dockerfile Design

FuelSlot utilizes a production-hardened multi-stage `Dockerfile` (`Dockerfile`) adhering to enterprise security best practices:
- **Base Image**: `python:3.11-slim` for minimal container attack surface and fast startup times.
- **Non-Root Execution**: Runs under a dedicated service account `appuser` (UID: `10001`, GID: `10001`).
- **Signal Handling**: Configured with `STOPSIGNAL SIGTERM` and explicit graceful shutdown hooks.
- **Native Healthcheck**: Built-in container health check querying `http://localhost:8000/api/health/live`.

```mermaid
graph TD
    subgraph BuildStage["Stage 1: Builder (Virtualenv / Compilation)"]
        Base["python:3.11-slim"] --> SystemDeps["Install build-essential & libpq-dev"]
        SystemDeps --> PythonWheels["Compile wheels for requirements.txt"]
    end

    subgraph FinalStage["Stage 2: Runtime Minimal Image"]
        RuntimeBase["python:3.11-slim (Clean)"] --> CopyWheels["COPY wheels from Builder"]
        CopyWheels --> InstallWheels["pip install --no-index"]
        InstallWheels --> AddUser["Create appuser (UID 10001)"]
        AddUser --> CopyCode["COPY application code /server"]
        CopyCode --> SecurityPerms["chown -R appuser:appuser"]
    end

    BuildStage -->|Artifacts| FinalStage
```

---

## 2. Docker Compose Orchestration

FuelSlot provides three compose manifests for local development, staging, and self-hosted production:

### Service Architecture Matrix
| Service | Image / Build | Port | Responsibility |
| :--- | :--- | :--- | :--- |
| **`api`** | `./Dockerfile` | `8000:8000` | FastAPI HTTP/WebSocket application nodes |
| **`worker`** | `./Dockerfile` (cmd: worker) | Internal | RabbitMQ background task consumers |
| **`scheduler`** | `./Dockerfile` (cmd: scheduler) | Internal | Forecourt cron jobs (pricing sync, daily settlements) |
| **`postgres`** | `postgres:16-alpine` | `5432:5432` | Primary relational database |
| **`redis`** | `redis:7.2-alpine` | `6379:6379` | In-memory cache, rate limiting, WS Pub/Sub |
| **`rabbitmq`** | `rabbitmq:3.13-management-alpine`| `5672`, `15672`| Durable message broker & management UI |

### Quick Start Commands

#### Local Development Mode
Enables volume hot-reloading and debug logging:
```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

#### Production Standalone Mode
Runs multi-worker Gunicorn with production resource limits:
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

To view real-time logs across services:
```bash
docker compose logs -f api worker
```

---

## 3. Kubernetes Deployment Topology (`deploy/k8s/`)

For cloud environments (AWS EKS, Google GKE, Azure AKS, Bare-Metal K8s), FuelSlot manifests are organized inside `deploy/k8s/`:

```
deploy/k8s/
├── namespace.yaml           # Dedicated 'fuelslot' namespace
├── configmap.yaml           # Cluster-wide non-sensitive configuration
├── secrets.example.yaml     # Secrets template (DB credentials, Razorpay keys, JWT secret)
├── api-deployment.yaml      # Stateless API deployment (Probes, SecurityContext, RollingUpdates)
├── api-service.yaml         # ClusterIP service routing traffic to API pods
├── worker-deployment.yaml   # RabbitMQ consumer workers
├── scheduler-deployment.yaml# Singleton cron scheduler pod
├── ingress.yaml             # Ingress with SSL/TLS termination & WebSocket upgrade support
├── hpa.yaml                 # Horizontal Pod Autoscaler (2 - 10 replicas)
└── pdb.yaml                 # Pod Disruption Budget (minAvailable: 1)
```

### Kubernetes Architecture Diagram

```mermaid
graph TB
    subgraph InternetEdge["Public Internet"]
        Traffic["HTTP/S & WSS Inbound Traffic"]
    end

    subgraph K8sNamespace["Kubernetes Namespace: fuelslot"]
        Ingress["Ingress Controller\n(ingress.yaml)"]
        Service["ClusterIP: fuelslot-api-service\n(api-service.yaml)"]
        
        subgraph APIDeployment["Deployment: fuelslot-api (api-deployment.yaml)"]
            Pod1["fuelslot-api-pod-1"]
            Pod2["fuelslot-api-pod-2"]
            PodN["fuelslot-api-pod-N (HPA)"]
        end

        subgraph WorkerTier["Worker & Scheduler Pods"]
            WorkerPod["fuelslot-worker-pod\n(worker-deployment.yaml)"]
            SchedulerPod["fuelslot-scheduler-pod\n(scheduler-deployment.yaml)"]
        end

        HPA["HPA: fuelslot-api-hpa\n(CPU > 70% | Mem > 75%)"]
        PDB["PDB: fuelslot-api-pdb\n(minAvailable: 1)"]
        
        Config["ConfigMap: fuelslot-config"]
        Secrets["Secret: fuelslot-secrets"]
    end

    subgraph ManagedCloudInfra["Managed Cloud Infrastructure"]
        CloudDB[("AWS RDS / GKE Cloud SQL (PostgreSQL 16)")]
        CloudRedis[("AWS ElastiCache / Redis Enterprise")]
        CloudMQ[("CloudAMQP / Managed RabbitMQ")]
    end

    Traffic --> Ingress
    Ingress --> Service
    Service --> Pod1
    Service --> Pod2
    Service --> PodN

    HPA -.->|Autoscale| APIDeployment
    PDB -.->|Guard Rolling Updates| APIDeployment

    Pod1 & Pod2 & PodN & WorkerPod & SchedulerPod --> CloudDB
    Pod1 & Pod2 & PodN & WorkerPod & SchedulerPod --> CloudRedis
    Pod1 & Pod2 & PodN & WorkerPod & SchedulerPod --> CloudMQ

    Config -.->|Inject Env| APIDeployment & WorkerTier
    Secrets -.->|Inject Credentials| APIDeployment & WorkerTier
```

---

## 4. Kubernetes Zero-Downtime Deployment Playbook

### Step 1: Create Namespace and Configs
```bash
kubectl apply -f deploy/k8s/namespace.yaml
kubectl apply -f deploy/k8s/configmap.yaml
```

### Step 2: Configure Production Secrets
Create your production secrets from the template:
```bash
# Edit your real secrets
cp deploy/k8s/secrets.example.yaml deploy/k8s/secrets.prod.yaml
# Apply to cluster
kubectl apply -f deploy/k8s/secrets.prod.yaml
```

### Step 3: Apply Storage, Deployments, and Ingress
```bash
kubectl apply -f deploy/k8s/api-service.yaml
kubectl apply -f deploy/k8s/api-deployment.yaml
kubectl apply -f deploy/k8s/worker-deployment.yaml
kubectl apply -f deploy/k8s/scheduler-deployment.yaml
kubectl apply -f deploy/k8s/hpa.yaml
kubectl apply -f deploy/k8s/pdb.yaml
kubectl apply -f deploy/k8s/ingress.yaml
```

### Step 4: Verify Deployment & Probes
```bash
# Check pod rollout status
kubectl rollout status deployment/fuelslot-api -n fuelslot

# Inspect active pods and health checks
kubectl get pods -n fuelslot -o wide

# Check HPA metrics
kubectl get hpa -n fuelslot
```

### Step 5: Rolling Update & Instant Rollback
When deploying a new image tag:
```bash
# Trigger rolling update
kubectl set image deployment/fuelslot-api api=fuelslot/backend:v2.1.0 -n fuelslot

# Monitor progress
kubectl rollout status deployment/fuelslot-api -n fuelslot

# Instant rollback if anomaly detected
kubectl rollout undo deployment/fuelslot-api -n fuelslot
```

---

## 5. Environment Variables Reference

| Variable Name | Default | Required in Prod | Description |
| :--- | :--- | :--- | :--- |
| `ENVIRONMENT` | `production` | **Yes** | Sets deployment environment (`production`, `staging`, `development`) |
| `DATABASE_URL` | `sqlite:///...` | **Yes** | PostgreSQL connection URL with psycopg3 driver |
| `REDIS_URL` | `redis://...` | **Yes** | Redis host URL for caching, rate limiting, and Pub/Sub |
| `RABBITMQ_URL` | `amqp://...` | **Yes** | RabbitMQ broker AMQP URL |
| `JWT_SECRET` | None | **Yes** | High-entropy 256-bit secret key for JWT token signing |
| `RAZORPAY_KEY_ID` | None | **Yes** | Razorpay Live API key ID |
| `RAZORPAY_KEY_SECRET` | None | **Yes** | Razorpay Live API key secret |
| `RAZORPAY_WEBHOOK_SECRET` | None | **Yes** | Razorpay Webhook HMAC secret |
| `DEMO_MODE` | `false` | **Yes** | **Must be FALSE in production** to disable mock payments and demo auth |
| `DB_POOL_SIZE` | `20` | No | Number of persistent connections per pod |
| `DB_MAX_OVERFLOW` | `30` | No | Maximum surge burst connections allowed |
| `RATE_LIMIT_ENABLED` | `true` | No | Enables distributed sliding-window rate limiting |
| `WEB_CONCURRENCY` | `4` | No | Number of Gunicorn worker processes per pod |
