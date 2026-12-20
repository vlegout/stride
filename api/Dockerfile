FROM python:3.15-alpine AS builder

WORKDIR /code

RUN apk add --no-cache build-base postgresql-dev

RUN pip install --no-cache-dir uv

COPY .python-version pyproject.toml uv.lock ./
COPY Cargo.lock Cargo.toml ./
COPY python/ ./python/
COPY src/ ./src/

RUN uv sync --locked --no-dev


FROM python:3.15-alpine

WORKDIR /code

RUN apk add --no-cache libpq libgcc tzdata

COPY --from=builder /usr/local/bin/uv /usr/local/bin/uv
COPY --from=builder /code/.venv /code/.venv
COPY --from=builder /code/python /code/python
COPY entrypoint.sh /code/entrypoint.sh

ENTRYPOINT ["/code/entrypoint.sh"]
CMD ["uv", "run", "fastapi", "run", "python/api/app.py", "--port", "8080"]
