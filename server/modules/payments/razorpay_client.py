# server/modules/payments/razorpay_client.py — Thin wrapper around Razorpay SDK
import hashlib
import hmac
import time
from typing import Any, Optional
import uuid
import razorpay
from razorpay.errors import SignatureVerificationError

from server.config import config
from server.utils.currency import rupees_to_paise
from server.utils.errors import PaymentConfigurationError
from server.utils.logger import create_logger

log = create_logger("RazorpayClient")


class RazorpayClientWrapper:
    def __init__(self):
        self._client: Optional[razorpay.Client] = None
        self._init_client()

    def _init_client(self) -> None:
        if config.is_razorpay_configured:
            self._client = razorpay.Client(
                auth=(config.RAZORPAY_KEY_ID, config.RAZORPAY_KEY_SECRET)
            )
            log.info("Initialized real Razorpay SDK client")
        else:
            self._client = None
            if config.is_production:
                log.error("PRODUCTION CONFIGURATION ALERT: Razorpay keys missing! Mock payments are disabled.")
            else:
                log.info("Razorpay keys not configured; running in mock/demo fallback mode")

    @property
    def is_live(self) -> bool:
        return self._client is not None

    def create_order(
        self,
        amount_rupees: float,
        currency: str = "INR",
        receipt: Optional[str] = None,
        notes: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Create a Razorpay order. Amount is converted to integer paise."""
        amount_paise = rupees_to_paise(amount_rupees)
        if amount_paise <= 0:
            raise ValueError("Order amount must be greater than zero paise.")

        if self.is_live and self._client:
            try:
                order_data = {
                    "amount": amount_paise,
                    "currency": currency,
                    "receipt": receipt or f"rcpt_{uuid.uuid4().hex[:10]}",
                    "notes": notes or {},
                    "payment_capture": 1,
                }
                order = self._client.order.create(data=order_data)
                log.info(f"Created live Razorpay order {order['id']} for amount {amount_rupees} INR ({amount_paise} paise)")
                return order
            except Exception as exc:
                log.error(f"Live Razorpay order creation failed: {exc}")
                raise

        # Enforce that mock/demo payment can NEVER silently activate outside automated unit tests
        if config.is_production or not config.demo_mode_allowed or not config.is_testing:
            raise PaymentConfigurationError(
                "Live Razorpay credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are required. "
                "Mock/demo payment order creation is forbidden."
            )

        # Mock / Demo fallback for local development testing only
        mock_order_id = f"order_demo_{uuid.uuid4().hex[:14]}"
        mock_order = {
            "id": mock_order_id,
            "entity": "order",
            "amount": amount_paise,
            "amount_paid": 0,
            "amount_due": amount_paise,
            "currency": currency,
            "receipt": receipt or f"rcpt_demo_{uuid.uuid4().hex[:8]}",
            "status": "created",
            "attempts": 0,
            "notes": notes or {},
            "created_at": int(time.time()),
        }
        log.info(f"Created mock Razorpay order {mock_order_id} for amount {amount_rupees} INR ({amount_paise} paise)")
        return mock_order

    def verify_payment_signature(
        self,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> bool:
        """Verify the HMAC SHA256 signature returned by Razorpay Checkout."""
        if not razorpay_order_id or not razorpay_payment_id or not razorpay_signature:
            return False

        if self.is_live and self._client:
            try:
                self._client.utility.verify_payment_signature({
                    "razorpay_order_id": razorpay_order_id,
                    "razorpay_payment_id": razorpay_payment_id,
                    "razorpay_signature": razorpay_signature,
                })
                log.info(f"Verified live Razorpay signature for order {razorpay_order_id}")
                return True
            except SignatureVerificationError:
                log.warn(f"Live Razorpay signature verification failed for order {razorpay_order_id}")
                return False
            except Exception as exc:
                log.error(f"Error during signature verification: {exc}")
                return False

        # Reject demo prefixes outside automated tests
        if config.is_production or not config.demo_mode_allowed or not config.is_testing:
            raise PaymentConfigurationError(
                "Live Razorpay credentials are required to verify payments. "
                "Demo signatures are forbidden."
            )

        # Non-production test runner fallback when no secret is configured (never ignore tampered signatures)
        if not config.RAZORPAY_KEY_SECRET and razorpay_signature.startswith("demo_"):
            return True

        # HMAC-SHA256 signature verification
        secret = config.RAZORPAY_KEY_SECRET or "demo_secret"
        payload = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
        expected_sig = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected_sig, razorpay_signature)

    def verify_webhook_signature(
        self,
        body: str,
        signature: str,
        secret: Optional[str] = None,
    ) -> bool:
        """Verify signature for incoming Razorpay webhooks."""
        webhook_secret = secret or config.RAZORPAY_WEBHOOK_SECRET
        if not webhook_secret:
            if config.is_production or not config.demo_mode_allowed:
                log.error("RAZORPAY_WEBHOOK_SECRET not configured; rejecting webhook in production")
                return False
            webhook_secret = "demo_webhook_secret"

        if not signature:
            return False

        if self.is_live and self._client:
            try:
                self._client.utility.verify_webhook_signature(body, signature, webhook_secret)
                return True
            except SignatureVerificationError:
                return False
            except Exception:
                return False

        expected = hmac.new(
            webhook_secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256
        ).hexdigest()
        if hmac.compare_digest(expected, signature):
            return True

        # In dev/demo mode, accept demo signature prefix for automated tests
        if config.demo_mode_allowed and signature.startswith("demo_webhook"):
            return True

        return False


    def refund_payment(
        self,
        payment_id: str,
        amount_rupees: Optional[float] = None,
        notes: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Issue a full or partial refund for a captured payment using integer paise."""
        amount_paise = rupees_to_paise(amount_rupees) if amount_rupees is not None else None

        if self.is_live and self._client:
            try:
                data: dict[str, Any] = {"notes": notes or {}}
                if amount_paise:
                    data["amount"] = amount_paise
                refund = self._client.payment.refund(payment_id, data=data)
                log.info(f"Refund initiated for payment {payment_id}: {refund.get('id')}")
                return refund
            except Exception as exc:
                log.error(f"Refund failed for payment {payment_id}: {exc}")
                raise

        if config.is_production or not config.demo_mode_allowed or not config.is_testing:
            raise PaymentConfigurationError("Live Razorpay credentials required for refunds.")

        mock_refund_id = f"rfnd_demo_{uuid.uuid4().hex[:14]}"
        return {
            "id": mock_refund_id,
            "entity": "refund",
            "amount": amount_paise or 10000,
            "currency": "INR",
            "payment_id": payment_id,
            "status": "processed",
            "notes": notes or {},
            "created_at": int(time.time()),
        }

    def fetch_payment(self, payment_id: str) -> Optional[dict[str, Any]]:
        """Fetch authoritative payment entity from Razorpay by payment_id."""
        if not payment_id:
            return None
        if self.is_live and self._client:
            return self._client.payment.fetch(payment_id)
        return None

    def fetch_order_payments(self, order_id: str) -> list[dict[str, Any]]:
        """Fetch payments associated with a Razorpay order (for browser-refresh/webhook recovery)."""
        if not order_id:
            return []
        if self.is_live and self._client:
            resp = self._client.order.payments(order_id)
            if isinstance(resp, dict):
                return list(resp.get("items") or [])
            return []
        return []

    def fetch_payment_refunds(self, payment_id: str) -> list[dict[str, Any]]:
        """Query Razorpay for refunds already recorded against a captured payment (for crash recovery)."""
        if not payment_id:
            return []
        if self.is_live and self._client:
            resp = self._client.payment.fetch_multiple_refund(payment_id)
            if isinstance(resp, dict):
                return list(resp.get("items") or [])
            return []
        return []


razorpay_client = RazorpayClientWrapper()

