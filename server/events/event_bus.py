# server/events/event_bus.py — Async-compatible domain event bus
import asyncio
from typing import Any, Callable
from server.utils.logger import create_logger

log = create_logger("EventBus")


class EventBus:
    def __init__(self):
        self._handlers: dict[str, list[Callable]] = {}

    def on(self, event_name: str, handler: Callable) -> None:
        handlers = self._handlers.setdefault(event_name, [])
        if handler not in handlers:
            handlers.append(handler)

    def off(self, event_name: str, handler: Callable) -> None:
        if event_name in self._handlers and handler in self._handlers[event_name]:
            self._handlers[event_name].remove(handler)

    def clear(self) -> None:
        self._handlers.clear()

    def emit(self, event_name: str, data: dict[str, Any]) -> None:
        log.debug(f"Event emitted: {event_name}", {"event": event_name})
        handlers = list(self._handlers.get(event_name, []))

        for handler in handlers:
            try:
                if asyncio.iscoroutinefunction(handler):
                    try:
                        loop = asyncio.get_running_loop()
                        loop.create_task(handler(data))
                    except RuntimeError:
                        asyncio.run(handler(data))
                else:
                    handler(data)
            except Exception as e:
                log.error(f"Error handling event {event_name}", {"error": str(e)})


event_bus = EventBus()
