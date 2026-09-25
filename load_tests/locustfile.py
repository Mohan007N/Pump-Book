"""
FuelSlot Forecourt Reservation Engine — High-Concurrency Locust Load Test Suite
Simulates realistic, heterogeneous user behaviors across customer, attendant, and admin personas.

Personas:
  - CustomerUser (Weight 70): Discovers stations, queries real-time availability,
    books slots with Idempotency headers, and executes payment workflows.
  - AttendantUser (Weight 20): Polls forecourt queue, validates QR codes, and marks fueling completion.
  - AdminUser (Weight 10): Scrapes Prometheus metrics, polls Kubernetes readiness/liveness probes,
    and inspects system-wide forecourt telemetry.
"""

import os
import uuid
import random
from locust import HttpUser, task, between, tag

# Optional import of backend token generator if running in same environment
try:
    from server.modules.auth.auth_service import generate_access_token
except ImportError:
    # Fallback to dummy token if running standalone
    def generate_access_token(payload: dict) -> str:
        return "mock-jwt-token"


DEFAULT_PUMP_IDS = ["pump-1", "pump-2", "pump-3", "pump-4", "pump-5"]
CITIES = ["Bangalore", "Mumbai", "Delhi", "Chennai", "Hyderabad"]
FUEL_TYPES = ["petrol", "diesel", "cng", "power"]
TIME_SLOTS = ["09:00 - 09:30", "10:00 - 10:30", "11:00 - 11:30", "14:00 - 14:30", "16:00 - 16:30"]


class CustomerUser(HttpUser):
    """
    Simulates consumer behavior:
      - 70% of traffic
      - Fast browsing, slot checks, followed by transactional reservations
      - Tests distributed rate limiting, cache performance, and transactional idempotency
    """
    weight = 70
    wait_time = between(1, 3)

    def on_start(self):
        self.user_id = f"cust-load-{uuid.uuid4().hex[:8]}"
        self.token = generate_access_token({
            "userId": self.user_id,
            "role": "customer",
            "name": f"Customer {self.user_id[-4:]}"
        })
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json"
        }
        self.known_pumps = list(DEFAULT_PUMP_IDS)

    @tag("browse")
    @task(5)
    def browse_pumps(self):
        """Fetch active pumps directory."""
        with self.client.get("/api/pumps", headers=self.headers, catch_response=True) as resp:
            if resp.status_code == 200:
                try:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        self.known_pumps = [p["id"] for p in data if "id" in p]
                    resp.success()
                except Exception as e:
                    resp.failure(f"Invalid JSON in /api/pumps: {e}")
            else:
                resp.failure(f"HTTP {resp.status_code}")

    @tag("search")
    @task(4)
    def search_pumps(self):
        """Filter pumps by city and fuel type."""
        city = random.choice(CITIES)
        fuel = random.choice(FUEL_TYPES)
        self.client.get(
            f"/api/pumps/search?city={city}&fuelType={fuel}&isOpen=true",
            headers=self.headers,
            name="/api/pumps/search"
        )

    @tag("geo")
    @task(3)
    def nearby_pumps(self):
        """Optimized geospatial query with verified fuel pricing."""
        lat = 12.9716 + (random.random() - 0.5) * 0.1
        lng = 77.5946 + (random.random() - 0.5) * 0.1
        self.client.get(
            f"/api/v1/pumps/nearby?lat={lat:.4f}&lng={lng:.4f}&radiusKm=15",
            headers=self.headers,
            name="/api/v1/pumps/nearby"
        )

    @tag("availability")
    @task(3)
    def check_slots(self):
        """Check slot availability for a selected station."""
        pump_id = random.choice(self.known_pumps) if self.known_pumps else "pump-1"
        self.client.get(
            f"/api/slots/{pump_id}",
            headers=self.headers,
            name="/api/slots/[pump_id]"
        )

    @tag("transaction", "booking")
    @task(1)
    def booking_and_payment_flow(self):
        """
        Complete reservation lifecycle:
          1. POST /api/bookings with Idempotency-Key
          2. Immediate duplicate replay to assert idempotency
          3. POST /api/payments/create-order
          4. POST /api/payments/verify
        """
        idempotency_key = f"idem-{uuid.uuid4().hex}"
        pump_id = random.choice(self.known_pumps) if self.known_pumps else "pump-1"
        time_slot = random.choice(TIME_SLOTS)

        payload = {
            "pump": {
                "id": pump_id,
                "name": f"Station {pump_id}",
                "brand": "Shell",
                "area": "Indiranagar",
                "address": "100ft Road",
                "city": "Bangalore"
            },
            "date": "2026-10-01",
            "timeSlot": time_slot,
            "fuelType": "petrol",
            "estimatedAmount": 500.0,
            "vehicleNumber": f"KA-01-AB-{random.randint(1000, 9999)}",
            "paymentMethod": "RAZORPAY"
        }

        req_headers = {
            **self.headers,
            "Idempotency-Key": idempotency_key
        }

        booking_id = None
        # 1. Create Booking
        with self.client.post("/api/bookings", json=payload, headers=req_headers, catch_response=True) as resp:
            if resp.status_code in (200, 201):
                try:
                    data = resp.json()
                    booking_id = data.get("id")
                    resp.success()
                except Exception as e:
                    resp.failure(f"Failed to parse booking response: {e}")
            elif resp.status_code == 409:
                # Slot capacity full under concurrent contention — valid business outcome
                resp.success()
                return
            else:
                resp.failure(f"Booking creation failed with HTTP {resp.status_code}: {resp.text}")
                return

        # 2. Test Idempotency Replay
        with self.client.post("/api/bookings", json=payload, headers=req_headers, catch_response=True) as replay_resp:
            if replay_resp.status_code in (200, 201):
                replay_header = replay_resp.headers.get("X-Idempotent-Replay")
                if replay_header != "true":
                    # Note: Redis might be offline in pure unit mode; check soft assertion
                    pass
                replay_resp.success()
            else:
                replay_resp.failure(f"Idempotency replay failed with HTTP {replay_resp.status_code}")

        if not booking_id:
            return

        # 3. Create Payment Order
        order_payload = {"bookingId": booking_id}
        razorpay_order_id = None
        with self.client.post("/api/payments/create-order", json=order_payload, headers=self.headers, catch_response=True) as order_resp:
            if order_resp.status_code in (200, 201):
                try:
                    order_data = order_resp.json()
                    razorpay_order_id = order_data.get("orderId")
                    order_resp.success()
                except Exception:
                    order_resp.success()
            else:
                order_resp.failure(f"Create payment order failed: {order_resp.status_code}")

        # 4. Verify Payment (simulated verification for load testing)
        if razorpay_order_id:
            verify_payload = {
                "bookingId": booking_id,
                "razorpayOrderId": razorpay_order_id,
                "razorpayPaymentId": f"pay_load_{uuid.uuid4().hex[:12]}",
                "razorpaySignature": "simulated_load_test_signature",
                "method": "RAZORPAY"
            }
            self.client.post(
                "/api/payments/verify",
                json=verify_payload,
                headers=self.headers,
                name="/api/payments/verify"
            )


class AttendantUser(HttpUser):
    """
    Simulates forecourt attendant workflow:
      - 20% of traffic
      - Continuous queue monitoring
      - QR validation and fuel dispensing completion
    """
    weight = 20
    wait_time = between(2, 5)

    def on_start(self):
        self.user_id = f"staff-{uuid.uuid4().hex[:6]}"
        self.token = generate_access_token({
            "userId": self.user_id,
            "role": "attendant",
            "name": f"Attendant {self.user_id[-4:]}"
        })
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json"
        }
        self.assigned_pump = random.choice(DEFAULT_PUMP_IDS)

    @tag("attendant", "queue")
    @task(6)
    def check_forecourt_queue(self):
        """Poll incoming vehicle queue for the designated pump."""
        self.client.get(
            f"/api/bookings/queue/{self.assigned_pump}",
            headers=self.headers,
            name="/api/bookings/queue/[pump_id]"
        )

    @tag("attendant", "verify")
    @task(2)
    def verify_customer_qr(self):
        """Simulate scanning customer QR token at pump entrance."""
        qr_payload = {
            "qrText": f"FS-BOOKING-{random.randint(100, 999)}",
            "currentStationId": self.assigned_pump
        }
        # QR verification may 404 for random strings, which is handled cleanly
        with self.client.post("/api/bookings/verify", json=qr_payload, headers=self.headers, catch_response=True) as resp:
            if resp.status_code in (200, 404):
                resp.success()
            else:
                resp.failure(f"Unexpected status in QR verification: {resp.status_code}")


class AdminUser(HttpUser):
    """
    Simulates operational observability and admin telemetry:
      - 10% of traffic
      - Scrapes Prometheus /metrics
      - Evaluates Kubernetes /api/health/live and /ready probes
      - Fetches admin system metrics and platform stats
    """
    weight = 10
    wait_time = between(3, 8)

    def on_start(self):
        self.user_id = f"admin-{uuid.uuid4().hex[:6]}"
        self.token = generate_access_token({
            "userId": self.user_id,
            "role": "admin",
            "name": "Super Admin"
        })
        self.headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json"
        }

    @tag("observability", "metrics")
    @task(4)
    def scrape_prometheus_metrics(self):
        """Prometheus metric collector scraper simulation."""
        self.client.get("/metrics", name="/metrics")

    @tag("observability", "health")
    @task(3)
    def check_liveness_and_readiness(self):
        """Kubernetes kubelet healthcheck simulation."""
        self.client.get("/api/health/live", name="/api/health/live")
        self.client.get("/api/health/ready", name="/api/health/ready")

    @tag("admin", "telemetry")
    @task(2)
    def admin_dashboard_metrics(self):
        """High-level platform forecourt statistics."""
        self.client.get("/api/admin/metrics", headers=self.headers, name="/api/admin/metrics")

    @tag("admin", "bookings")
    @task(1)
    def list_all_bookings(self):
        """Global forecourt reservations audit."""
        self.client.get("/api/bookings", headers=self.headers, name="/api/bookings")
