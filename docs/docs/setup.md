# Local setup

Run these commands from the repository root. To work on the documentation alone, [set up Node.js and npm](#set-up-nodejs-and-npm), then skip to [Preview the docs](#preview-the-docs).

## Set up Node.js and npm

The app and docs use the Node.js version in `.nvmrc` and the npm version in each `package.json`. With nvm, run the following from the repository root. The npm install applies to the selected Node.js version.

```sh
nvm install
npm install --global "$(node -p 'require("./package.json").packageManager')"
```

## Install the application

You also need uv, Python 3.15, Rust 1.99 or later and PostgreSQL with the libpq development files. The repository pins Python in `api/.python-version`.

```sh
npm ci
uv python install 3.15
uv --project api sync
uv --project api run maturin develop --manifest-path api/Cargo.toml
```

Rebuild the extension with the last command after editing `api/src/`. If uv can't find Python 3.15, check `uv python list`. An older uv release may need updating through the same package manager you used to install it.

## Configure the services

Export these variables in the shell that runs the API and CLI. Use a dedicated development database and storage bucket.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL, for example `postgresql://localhost/stride_dev` |
| `JWT_SECRET_KEY` | A private signing secret unique to this installation |
| `OBJECT_STORAGE_ENDPOINT` and `OBJECT_STORAGE_REGION` | Scaleway Object Storage endpoint and region |
| `SCW_ACCESS_KEY` and `SCW_SECRET_KEY` | Credentials for the bucket |
| `BUCKET` | Bucket name for activity files |

The web app reads `VITE_API_URL` (for example `http://localhost:8000`) and `VITE_GOOGLE_CLIENT_ID`. Configure the web origin shown by Vite in your Google client. Set `VITE_MAPBOX_TOKEN` if you use Mapbox. These values are visible in the browser. Keep API secrets out of `VITE_*` variables.

## Initialize an empty development database

The earliest migration alters an existing `activity` table. For a **new, empty database** create the current model tables first. If you have data already, use the [upgrade instructions](./operations.md) instead.

:::danger
The CLI command `create-db` drops existing model tables before recreating them. It can erase workouts and accounts.
:::

Create the database named in `DATABASE_URL` with your PostgreSQL tools. Verify the target, then run this block once. It stops if the default schema contains any tables.

```sh
uv --project api run python - <<'PY' && uv --project api run alembic -c api/python/alembic.ini stamp head
from sqlalchemy import inspect
from sqlmodel import SQLModel
from api import model
from api.db import engine

with engine.begin() as connection:
    if inspect(connection).get_table_names():
        raise SystemExit("Expected an empty database")
    SQLModel.metadata.create_all(connection)
PY
```

`stamp head` records the revision for the tables just created. It skips historical migration scripts and their data imports, including any local `data/locations.json`. Never use it to bypass a failed upgrade.

## Start the app

Run the API and frontend in separate terminals with their respective environment variables set.

```sh
uv --project api run fastapi dev api/python/api/app.py
```

```sh
npm run dev
```

Open the URL printed by Vite, sign in and [upload a workout](./intro.md).

## Preview the docs

Only Node.js and npm are needed for the Docusaurus site.

```sh
npm ci --prefix docs
npm run start --prefix docs
```

Edit pages in `docs/docs/` and register new pages in `docs/sidebars.ts`. Run both checks before submitting changes.

```sh
npm run typecheck --prefix docs
npm run build --prefix docs
```
