# AI assistants (MCP)

Stride provides read-only access to your training data through the Model Context Protocol (MCP). Use a client that supports Streamable HTTP and bearer tokens.

## Connect a client

1. Open **Settings → AI assistants (MCP)** and copy **MCP server URL**.
2. Enter a recognizable **Token name** for this client and choose **Create token**. Copy the token now. Stride only shows it once.
3. Add the URL as a remote MCP server in the client. Put the token in its bearer token field. If the client accepts custom headers instead, use `Authorization: Bearer <token>`.
4. Ask the assistant to list your last three activities with their dates and distances.

Use one token per client. Keep it out of prompts and shared configuration files. If you lose a token or stop using a client, select **Revoke** next to its name in Settings and confirm.

:::caution[Location privacy]
The client can read workout details and request original FIT files, including GPS data. Anyone with a generated download link can use it for 15 minutes without signing in. Treat these links as private.
:::

## Ask about a workout

Try asking *Compare my last four complete weeks of running in Europe/Paris. Show distance, time and load for each week, and flag missing load data.*

For date filters in `list_activities`, dates without an offset default to UTC. Specify your time zone to keep late evenings and early mornings in the right day.

| Question | Available tools |
| --- | --- |
| What did I do this week? | `get_profile`, `list_activities`, `get_weekly_summaries` |
| How did my pace and heart rate change on a run? | `get_activity`, `get_activity_streams`, `get_activity_zones` |
| How has my performance changed? | `get_best_performances`, `get_power_profile`, `get_fitness`, `get_ftp_history` |
| Can I inspect the original recording? | `get_fit_file` |

For detailed analysis, find the activity ID with `list_activities` first. Streams return up to 150 points by default. Set `max_points` between 10 and 500. The [original file](./fit.md) can contain more samples.
