from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from api.dependencies import verify_jwt_token
from api.mcp_server import mcp_lifespan, mcp_route
from api.routers import routers


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with mcp_lifespan():
        yield


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,  # type: ignore[arg-type]
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.add_middleware(BaseHTTPMiddleware, dispatch=verify_jwt_token)  # type: ignore[arg-type]

for router in routers:
    app.include_router(router)

app.router.routes.append(mcp_route)
