"""The public edge of the API: who is asking, a cookie for a new visitor, one log line per request,
and one shape for every error.

A pure ASGI middleware, not `BaseHTTPMiddleware`: the event stream must keep reporting a client that
went away, and that class hides it.
"""

import time
from collections.abc import Callable

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from tailgate.logs import log_event
from tailgate.public import COOKIE, COOKIE_SECONDS, Client, fingerprint, refusal_body

SCOPE_KEY = "tailgate_client"


class Edge:
    def __init__(
        self,
        app: ASGIApp,
        *,
        identify: Callable[[Request], Client],
        salt: str,
        secure_cookie: bool = True,
    ) -> None:
        self.app = app
        self.identify = identify
        self.salt = salt
        self.secure_cookie = secure_cookie

    def cookie(self, value: str) -> bytes:
        secure = "; Secure" if self.secure_cookie else ""
        return (
            f"{COOKIE}={value}; Path=/; Max-Age={COOKIE_SECONDS}; HttpOnly; SameSite=Lax{secure}"
        ).encode()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        client = self.identify(Request(scope))
        scope[SCOPE_KEY] = client
        started = time.perf_counter()
        status = 500

        async def stamped(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                if client.new_cookie:
                    headers = list(message.get("headers", []))
                    headers.append((b"set-cookie", self.cookie(client.new_cookie)))
                    message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, stamped)
        finally:
            route = scope.get("route")
            log_event(
                "request",
                client=fingerprint(self.salt, client.ip),
                visitor=fingerprint(self.salt, client.visitor),
                method=scope["method"],
                route=getattr(route, "path", None) or "unmatched",
                status=status,
                ms=round((time.perf_counter() - started) * 1000),
            )


def install_error_shape(app: FastAPI) -> None:
    """Every error body is `{"detail", "code", "retry_after"}`, with the headers it had."""

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        body = refusal_body(
            exc.status_code,
            exc.detail,
            getattr(exc, "code", None),
            getattr(exc, "retry_after", None),
        )
        return JSONResponse(body, status_code=exc.status_code, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
        # What the visitor sent is never echoed back: it can hold what no JSON body can carry (a
        # lone surrogate in a text field made the old body un-encodable, a plain-text 500).
        errors = [
            {key: error[key] for key in ("type", "loc", "msg") if key in error}
            for error in exc.errors()
        ]
        body = refusal_body(422, jsonable_encoder(errors), "invalid_request")
        return JSONResponse(body, status_code=422)
