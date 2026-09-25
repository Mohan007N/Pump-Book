# server/utils/circuit_breaker.py — Production Circuit Breaker Pattern
from enum import Enum
import threading
import time
from typing import Any, Callable, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("CircuitBreaker")


class CircuitState(str, Enum):
    CLOSED = "CLOSED"
    OPEN = "OPEN"
    HALF_OPEN = "HALF_OPEN"


class CircuitBreakerOpenError(Exception):
    """Raised when request is rejected by an open circuit breaker."""
    def __init__(self, service_name: str, retry_after: float):
        self.service_name = service_name
        self.retry_after = retry_after
        super().__init__(f"Circuit breaker for '{service_name}' is OPEN. Retry after {int(retry_after)}s.")


class CircuitBreaker:
    def __init__(
        self,
        name: str,
        failure_threshold: Optional[int] = None,
        recovery_timeout: Optional[float] = None,
        fallback: Optional[Callable[..., Any]] = None,
    ):
        self.name = name
        self.failure_threshold = failure_threshold or config.CB_FAILURE_THRESHOLD
        self.recovery_timeout = recovery_timeout or config.CB_RECOVERY_TIMEOUT
        self.fallback = fallback

        self.state = CircuitState.CLOSED
        self.failure_count = 0
        self.success_count = 0
        self.last_failure_time = 0.0
        self._lock = threading.Lock()

    def call(self, func: Callable, *args, **kwargs) -> Any:
        with self._lock:
            now = time.time()

            # 1. State check
            if self.state == CircuitState.OPEN:
                elapsed = now - self.last_failure_time
                if elapsed > self.recovery_timeout:
                    log.info(f"Circuit '{self.name}': Recovery timeout reached. Transitioning OPEN -> HALF_OPEN (probing)")
                    self.state = CircuitState.HALF_OPEN
                else:
                    retry_after = max(1.0, self.recovery_timeout - elapsed)
                    if self.fallback:
                        log.warn(f"Circuit '{self.name}' is OPEN; executing defined fallback")
                        return self.fallback(*args, **kwargs)
                    raise CircuitBreakerOpenError(self.name, retry_after)

        # 2. Execution
        try:
            result = func(*args, **kwargs)
            self._on_success()
            return result
        except Exception as exc:
            self._on_failure(exc)
            if self.fallback:
                log.warn(f"Circuit '{self.name}' failed with error ({exc}); executing fallback")
                return self.fallback(*args, **kwargs)
            raise

    def _on_success(self) -> None:
        with self._lock:
            if self.state == CircuitState.HALF_OPEN:
                log.info(f"Circuit '{self.name}': Probe succeeded. Transitioning HALF_OPEN -> CLOSED")
                self.state = CircuitState.CLOSED
                self.failure_count = 0
                self.success_count = 0
            elif self.state == CircuitState.CLOSED:
                self.failure_count = 0

    def _on_failure(self, exc: Exception) -> None:
        with self._lock:
            now = time.time()
            self.last_failure_time = now
            self.failure_count += 1

            if self.state == CircuitState.HALF_OPEN:
                log.warn(f"Circuit '{self.name}': Probe failed ({exc}). Transitioning HALF_OPEN -> OPEN")
                self.state = CircuitState.OPEN
            elif self.state == CircuitState.CLOSED:
                if self.failure_count >= self.failure_threshold:
                    log.warn(
                        f"Circuit '{self.name}': Failure threshold {self.failure_threshold} reached. "
                        f"Transitioning CLOSED -> OPEN for {self.recovery_timeout}s"
                    )
                    self.state = CircuitState.OPEN

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "name": self.name,
                "state": self.state.value,
                "failureCount": self.failure_count,
                "failureThreshold": self.failure_threshold,
                "recoveryTimeout": self.recovery_timeout,
            }


# Pre-configured circuit breakers for external integrations
razorpay_cb = CircuitBreaker("razorpay")
sms_cb = CircuitBreaker("sms_provider")
email_cb = CircuitBreaker("email_provider")
maps_cb = CircuitBreaker("maps_provider")
fuel_price_cb = CircuitBreaker("fuel_price_provider")

all_circuit_breakers = [razorpay_cb, sms_cb, email_cb, maps_cb, fuel_price_cb]
