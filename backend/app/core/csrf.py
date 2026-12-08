"""Freno de CSRF: las escrituras (POST, PUT, PATCH, DELETE) solo se aceptan desde el propio sitio.

La cookie de sesión es SameSite=Lax, pero eso solo frena peticiones de *otro sitio*, y el
navegador decide qué es "el mismo sitio" por el dominio registrable. Con un dominio compartido
como sslip.io, cualquier otro `x-x-x-x.sslip.io` (el servidor de un atacante) cuenta como el
mismo sitio y la cookie viajaría en un formulario multipart (p. ej. importar un attlog falso).

Regla: si la petición trae `Origin` (o, en su defecto, `Referer`), su host debe ser el mismo del
`Host` de la petición, o uno de CORS_ORIGINS. Los navegadores siempre mandan `Origin` en un POST
de otro origen; los sistemas externos (el CRM con su clave API) no lo mandan y pasan sin cambio.
"""
from urllib.parse import urlsplit

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _netloc(url: str) -> str | None:
    try:
        parts = urlsplit(url)
    except ValueError:
        return None
    return parts.netloc.lower() if parts.scheme in ("http", "https") and parts.netloc else None


class SameOriginMiddleware:
    def __init__(self, app: ASGIApp, extra_origins: list[str] | None = None) -> None:
        self.app = app
        self.extra = {n for n in (_netloc(o) for o in extra_origins or []) if n}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in SAFE_METHODS:
            headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}
            source = headers.get("origin") or headers.get("referer")
            if source is not None:
                host = headers.get("host", "").lower()
                origin = None if source == "null" else _netloc(source)
                if origin is None or (origin != host and origin not in self.extra):
                    response = JSONResponse(
                        {"detail": "Petición rechazada: no viene de este sitio"}, status_code=403
                    )
                    await response(scope, receive, send)
                    return
        await self.app(scope, receive, send)
