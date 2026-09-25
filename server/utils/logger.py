# server/utils/logger.py — Structured console logger with levels
from datetime import datetime, timezone
import json
from typing import Any, Optional
from server.config import config

LEVEL_PRIORITY = {
    "DEBUG": 0,
    "INFO": 1,
    "WARN": 2,
    "WARNING": 2,
    "ERROR": 3,
}

LEVEL_COLORS = {
    "DEBUG": "\x1b[36m",  # cyan
    "INFO": "\x1b[32m",   # green
    "WARN": "\x1b[33m",   # yellow
    "ERROR": "\x1b[31m",  # red
}

RESET = "\x1b[0m"
DIM = "\x1b[2m"

current_level = LEVEL_PRIORITY.get(config.LOG_LEVEL.upper(), 1)

SENSITIVE_KEY_SUBSTRINGS = (
    "secret", "signature", "key_secret", "razorpay_signature",
    "password", "token", "authorization", "cvv", "card_number"
)


def sanitize_log_data(data: Any) -> Any:
    """Recursively mask sensitive values to prevent credential leakage in logs."""
    if isinstance(data, dict):
        sanitized = {}
        for k, v in data.items():
            k_lower = str(k).lower()
            if any(sub in k_lower for sub in SENSITIVE_KEY_SUBSTRINGS):
                sanitized[k] = "[REDACTED]"
            else:
                sanitized[k] = sanitize_log_data(v)
        return sanitized
    elif isinstance(data, list):
        return [sanitize_log_data(item) for item in data]
    return data


class Logger:
    def __init__(self, module: str):
        self.module = module

    def _format(self, level: str, message: str, meta: Optional[dict[str, Any]] = None) -> str:
        timestamp = datetime.now(timezone.utc).isoformat()
        color = LEVEL_COLORS.get(level, "")
        clean_meta = sanitize_log_data(meta) if meta else None
        meta_str = f" {DIM}{json.dumps(clean_meta)}{RESET}" if clean_meta else ""
        return f"{DIM}{timestamp}{RESET} {color}[{level}]{RESET} {DIM}[{self.module}]{RESET} {message}{meta_str}"


    def debug(self, message: str, meta: Optional[dict[str, Any]] = None):
        if current_level <= LEVEL_PRIORITY["DEBUG"]:
            print(self._format("DEBUG", message, meta))

    def info(self, message: str, meta: Optional[dict[str, Any]] = None):
        if current_level <= LEVEL_PRIORITY["INFO"]:
            print(self._format("INFO", message, meta))

    def warn(self, message: str, meta: Optional[dict[str, Any]] = None):
        if current_level <= LEVEL_PRIORITY["WARN"]:
            print(self._format("WARN", message, meta))

    warning = warn

    def error(self, message: str, meta: Optional[dict[str, Any]] = None):
        if current_level <= LEVEL_PRIORITY["ERROR"]:
            print(self._format("ERROR", message, meta))


def create_logger(module: str) -> Logger:
    return Logger(module)


logger = create_logger("App")
