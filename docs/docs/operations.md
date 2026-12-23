# Upgrades and maintenance

## Upgrade an existing database

Back up PostgreSQL and confirm that `DATABASE_URL` points to the intended database. Use the same Stride revision for the API and migrations. An empty database needs [initial setup](./setup.md#initialize-an-empty-development-database).

### API container

The API image runs `alembic upgrade head` before starting the server. It retries the database connection for up to about a minute and uses a PostgreSQL advisory lock to serialize concurrent migrations. An upgrade failure stops startup. Check the container logs before retrying.

Leave `RUN_MIGRATIONS` at its default of `true`. Set it to `false` only if a separate deployment step applies the migrations before the API starts.

### Local checkout

From the repository root, compare the installed revision with the target, upgrade, then check the installed revision again.

```sh
uv --project api run alembic -c api/python/alembic.ini current
uv --project api run alembic -c api/python/alembic.ini heads
uv --project api run alembic -c api/python/alembic.ini upgrade head
uv --project api run alembic -c api/python/alembic.ini current
```

The final revision should match the head. If `current` is blank on a populated database, verify the connection and the database's migration history before proceeding. Stamping it as current would skip schema and data changes.

## Build the images

Load the [configuration](./setup.md#configure-the-services) first. The frontend receives public variables at build time. Rebuild it when the API URL or Google client changes.

```sh
docker build -t stride-api api
docker build -t stride-web \
  --build-arg VITE_API_URL \
  --build-arg VITE_GOOGLE_CLIENT_ID \
  --build-arg VITE_MAPBOX_TOKEN .
```

The API listens on port 8080 and needs the server environment variables at runtime. The web image serves static files on port 80. The API URL must be reachable from the user's browser.

## Investigate an import

Use the CLI from a [configured checkout](./setup.md) to inspect a file without uploading it. This example uses a test fixture.

```sh
uv --project api run cli --help
uv --project api run cli read-fit api/tests/data/run.fit
```

Check the [FIT reference](./fit.md) if a metric looks wrong. The output may contain precise locations. Remove personal data before sharing it.

## Refresh a route map

Stride refreshes cached routes on access. If the [heatmap](./heatmap.md) still looks stale after checking the filters, rebuild it for one account. Replace the sample address with the account email.

```sh
uv --project api run cli update-heatmap --user runner@example.org
```

Omitting `--user` updates all users.
