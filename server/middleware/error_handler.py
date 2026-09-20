# server/middleware/error_handler.py — Centralized exception handlers for FastAPI
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.responses import JSONResponse
from server.config import config
from server.utils.errors import AppError
from server.utils.logger import create_logger

log = create_logger("ErrorHandler")


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError):
        body = {
            "error": {
                "code": exc.code,
                "message": exc.message,
            }
        }
        if exc.fields:
            body["error"]["fields"] = exc.fields
        return JSONResponse(status_code=exc.status_code, content=body)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError):
        fields = {}
        for err in exc.errors():
            loc = ".".join(str(x) for x in err.get("loc", []))
            fields[loc] = err.get("msg", "Invalid field")

        return JSONResponse(
            status_code=400,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Missing or invalid request parameters",
                    "fields": fields
                }
            }
        )

    @app.exception_handler(Exception)
    async def handle_generic_error(_request: Request, exc: Exception):
        log.error("Unhandled server exception", {"error": str(exc)})
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": str(exc) if config.NODE_ENV == "development" else "An unexpected error occurred"
                }
            }
        )
