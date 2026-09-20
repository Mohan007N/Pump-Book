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


class Logger:
    def __init__(self, module: str):
        self.module = module

    def _format(self, level: str, message: str, meta: Optional[dict[str, Any]] = None) -> str:
        timestamp = datetime.now(timezone.utc).isoformat()
        color = LEVEL_COLORS.get(level, "")
        meta_str = f" {DIM}{json.dumps(meta)}{RESET}" if meta else ""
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

    def error(self, message: str, meta: Optional[dict[str, Any]] = None):
        if current_level <= LEVEL_PRIORITY["ERROR"]:
            print(self._format("ERROR", message, meta))


def create_logger(module: str) -> Logger:
    return Logger(module)


logger = create_logger("App")
