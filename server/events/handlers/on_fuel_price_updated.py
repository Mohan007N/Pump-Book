# server/events/handlers/on_fuel_price_updated.py — Broadcast real-time price updates
from server.events.event_bus import event_bus
from server.websocket.channels import ws_broadcast
from server.utils.logger import create_logger

log = create_logger("Event:FuelPriceUpdated")


def handle_fuel_price_updated(data: dict) -> None:
    pump_id = data.get("pumpId")
    if not pump_id:
        return

    try:
        payload = {
            "type": "fuel-price.updated",
            **data
        }
        # Broadcast to both channel conventions for seamless multi-client compatibility
        ws_broadcast(f"pump:{pump_id}", payload)
        ws_broadcast(f"pumps:{pump_id}", payload)
        ws_broadcast("prices:all", payload)
        log.info(f"Broadcasted fuel price update for {pump_id}")
    except Exception as err:
        log.error("Failed to broadcast fuel price update", {"error": str(err)})


def register_fuel_price_updated_handler() -> None:
    event_bus.on("fuel-price.updated", handle_fuel_price_updated)
