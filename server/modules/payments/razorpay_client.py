# server/modules/payments/razorpay_client.py — Thin wrapper around Razorpay SDK
import hashlib
import hmac
import time
from typing import Any, Optional
import uuid
import razorpay
from razorpay.errors import SignatureVerificationError

from server.config import config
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
        """Create a Razorpay order. Amount in rupees is converted to paise."""
        amount_paise = int(round(amount_rupees * 100))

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
                log.info(f"Created live Razorpay order {order['id']} for amount {amount_rupees} INR")
                return order
            except Exception as exc:
                log.error(f"Razorpay order creation failed: {exc}")
                raise

        # Mock / Demo fallback for testing without active gateway credentials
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
        log.info(f"Created mock Razorpay order {mock_order_id} for amount {amount_rupees} INR")
        return mock_order

    def verify_payment_signature(
        self,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> bool:
        """Verify the HMAC SHA256 signature returned by Razorpay Checkout."""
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

        # Demo fallback: If order starts with 'order_demo_' or signature starts with 'demo_', accept it
        if razorpay_order_id.startswith("order_demo_") or razorpay_signature.startswith("demo_"):
            return True

        # If secret is set, verify standard HMAC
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
            return config.DEMO_MODE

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
        return hmac.compare_digest(expected, signature)

    def refund_payment(
        self,
        payment_id: str,
        amount_rupees: Optional[float] = None,
        notes: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Issue a full or partial refund for a captured payment."""
        amount_paise = int(round(amount_rupees * 100)) if amount_rupees else None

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


razorpay_client = RazorpayClientWrapper()
