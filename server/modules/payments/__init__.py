# server/modules/payments package
from server.modules.payments.payment_routes import router as payment_router

__all__ = ["payment_router"]
