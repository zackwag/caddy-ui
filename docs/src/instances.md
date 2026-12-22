# Multi-Instance

caddy/ui can manage multiple Caddy instances from a single interface. There are two modes for accessing Caddy's files, and you can mix them per-instance:

| | Docker mode | Local mode |
|---|---|---|
| **How it works** | `docker exec` via the Docker socket | Direct filesystem reads/writes |
| **Volumes needed** | Docker socket only | Caddy's Caddyfile, logs, and data dirs mounted into the backend |
| **Auto-discovery** | Yes | No |
| **Container Name field** | Set to the Caddy container name | Leave empty |

## Docker mode (recommended)

Mount the Docker socket into the backend and let caddy/ui talk to Caddy containers via `docker exec`. No per-instance volume mounts needed.

On first launch with no `CADDY_ADMIN_URL` set and no `instances.json`, caddy/ui starts with zero instances and redirects to the **Instances** page. From there:

1. Click **Discover** — caddy/ui scans the Docker network for running Caddy containers
2. Click **Add** on a discovered container — the form is pre-filled with the container's name, admin URL, and environment variables
3. Review and save

That's it. The instance appears in the sidebar and all pages load its data. Discovery also polls automatically every 30 seconds, so new containers appear on their own.

To add more instances, put them on the same Docker network and they'll show up in discovery:

```yaml
  caddy-staging:
    image: caddy:latest
    container_name: caddy-staging
    # ... ports, volumes, environment for the staging Caddy
    networks:
      - caddy-ui
```

## Local mode (no Docker socket)

If you can't or don't want to mount the Docker socket, leave the **Container Name** field empty when adding an instance. caddy/ui will access Caddyfiles, logs, and certificates directly from the filesystem and use the bundled `caddy` binary for formatting, validation, and version detection. Reloads go through the instance's admin API.

This requires mounting each Caddy instance's files into the backend container:

```yaml
  caddy-ui-backend:
    volumes:
      - /docker/caddy-ui:/etc/caddy-ui
      - /docker/caddy/Caddyfile:/etc/caddy/Caddyfile
      - /docker/caddy/logs:/var/log/caddy
      - /docker/caddy/data:/data
```

Mount each directory at the same path the Caddy container uses. The official Caddy image keeps its data in `/data/caddy` (certificates are in `/data/caddy/certificates`), so mounting the same host directory at `/data` lets the default **Data Path** of `/data/caddy` work unchanged. If you mount it elsewhere, point **Data Path** at the directory that contains `certificates`.

Then add the instance manually on the Instances page with Container Name left empty. The paths in the instance config must match where the files are mounted in the backend container.

> **Permissions:** The backend image runs as root, so it can read Caddy's files with no changes, including the private keys Caddy creates with owner-only permissions. You don't need to change the user Caddy runs as. If you run the backend as a non-root user (a `user:` setting, rootless Docker, or Podman), that user needs read access to Caddy's data directory and logs, and write access to the Caddyfile and the directory containing it (caddy/ui writes a temporary file there to validate edits). If the TLS page is empty, the backend log says whether the certificates path was missing or unreadable.

> **Note:** When managing multiple instances in local mode, the mount paths can't collide. Two Caddy instances both using `/etc/caddy/Caddyfile` inside their own containers would need to be mounted to different paths in the backend (e.g., `/etc/caddy-prod/Caddyfile` and `/etc/caddy-staging/Caddyfile`). The same goes for data directories: only one instance can use `/data`, so mount another at e.g. `/data-staging` and set its **Data Path** to `/data-staging/caddy`.

## Log source

The **Logs** page reads the instance's log file (**Log Path**) by default. In Docker mode you can set **Log Source** to **Container output** instead, for a Caddy that logs to stdout or stderr, which is Caddy's default. The page then shows the same lines as `docker logs`, from both streams.

- Access logs appear together with Caddy's own messages. **Hide caddy/ui**, on by default, hides the requests caddy/ui makes itself (see [Logs](api.md#empty-and-unavailable-results)).
- Caddy only logs requests for sites with a `log` directive. Without one, container output holds just Caddy's own messages.
- The **Log Configuration** card is hidden, because saving it writes a `log { output file ... }` block that moves the logs out of the container output. Edit logging on the Caddyfile page instead.
- The container's logging driver must support reading (`json-file`, `local` and `journald` do, and so does any other driver while Docker's dual logging is on).

Local mode always reads the log file, since there's no container to ask.

## Env file

The Caddyfile editor suggests `{$VAR}` names from Caddy's environment. In Docker mode it reads the Caddy container's environment directly. In local mode it can't, so without an env file it only suggests the names the Caddyfile already uses.

An instance's optional **Env File** adds the names from a `.env` or Compose `env_file`. Only names are read, never values, and only for editor suggestions. Site addresses that use `{$VAR}` still resolve from the backend's own environment in local mode.

The path is read the same way as the instance's other paths, so where the file has to be depends on the mode:

| Mode | Where the path is read | What to mount |
| --- | --- | --- |
| Docker | Inside the **Caddy container**, through `docker exec` | Mount the file into the Caddy container. A file that only exists on the host or in the caddy-ui container isn't found. |
| Local | On the **caddy-ui backend's** filesystem | Mount the file into the `caddy-ui-backend` container. |

In Docker mode the container's environment is usually all you need, so an env file only helps when it lists variables the container doesn't have. In local mode, for example:

```yaml
  caddy-ui-backend:
    volumes:
      - /docker/caddy/caddy.env:/etc/caddy/caddy.env:ro
```

The path must be absolute and start with `/etc/`, `/var/`, `/data/`, `/opt/`, `/tmp/` or `/home/`, like the other instance paths. Mount a host file such as `/docker/caddy/.env` at an allowed path (here `/etc/caddy/caddy.env`) rather than pointing at the host path.

If the file can't be read, the editor shows no suggestions from it and doesn't report an error, since suggestions aren't essential to editing. The backend log records the failure as `ENV_FILE_READ_FAILED` with the instance and path, and `GET /api/caddyfile/variables` returns it.

## Instance switcher

When more than one instance is configured, an instance switcher dropdown appears in the sidebar showing each instance with its online/offline status. Switching instances navigates to the Dashboard and reloads all data from the selected instance.

If the selected instance is removed, from this browser or another, caddy/ui drops the selection and reloads the current page from the fallback instance.

### Selecting an instance in API requests

Instance-scoped endpoints read the instance id from the `X-Instance-Id` header:

- **Header omitted, or set to `default`:** uses the instance with id `default`, or the first configured instance if none has that id.
- **Any other id that doesn't exist:** the request is rejected with `404` and `{ "code": "INSTANCE_SELECTION_INVALID" }` and never reaches another instance.
- **No instances configured:** `503` with `{ "code": "NO_INSTANCES" }`.

### What's per instance and what's shared

**Per instance.** Each instance has its own copy, and it's only shown when that instance is selected:

- Caddyfile and its saved history.
- Routes, TLS certificates, access logs and metrics.
- Uptime history.
- Server labels.
- Maintenance mode.
- Route notes.

Two instances can use the same hostname without sharing any of these.

**Shared by every instance.** These don't need an instance and keep working when none is configured:

- Appearance and language settings.
- Route table columns and route check settings.
- Custom themes.
- Notification settings.
- caddy/ui's own logs.
- Sign-in.

Route notes saved before notes were per instance are copied to every instance that serves the note's domain, so each instance keeps showing what it showed before. After that, each copy is edited separately. Notes for a domain no instance serves are removed by the usual startup cleanup. When an instance is removed, its notes are kept aside rather than handed to a new instance that reuses its id. An instance that serves the same domains can pick them up.

## Remote instances

A remote instance is a Caddy managed by another caddy/ui backend, on another host. This caddy/ui forwards that instance's requests to the remote backend, which reads and writes its Caddy's files as it would for its own UI.

To add one:

1. On the remote caddy/ui, set `CADDY_UI_FEDERATION_CENTRALS` to this caddy/ui's URL as the browser sees it, such as `https://caddy.internal`, and restart its backend. Unset, a caddy/ui accepts no central.
1. Here, choose **Add Instance** and enter the remote caddy/ui's URL as its **Backend URL**, and the instance's id on the remote (blank means its `default` instance). Use the URL that serves the remote's UI, which both this backend and your browser can reach, not its backend's port.
1. Choose **Sign in to remote**. Your browser goes to the remote caddy/ui, where you sign in as usual, with a passkey or authenticator code if you use them, and choose **Allow**. It then brings you back here.

Each browser session signs in for itself, and keeps that access for up to 8 hours. Signing out here, a session here expiring, or removing the instance ends it on the remote too. Changing how you sign in on the remote ends every central's access there. Restarting either backend means signing in again. No password or token is stored here: this backend keeps the remote's session in memory, for the session that signed in, and sends it only to the backend URL it came from.

The remote's audit log records each approval, and its history records changes made from here as yours.

**Works through this caddy/ui.** Everything listed under per instance above: the Caddyfile and its history, routes, TLS certificates, access logs (including the live view), metrics, uptime history, server labels, maintenance mode and route notes. All of it is stored on the remote.

**Stays with the remote caddy/ui.** Change these there:

- Monitoring and uptime recording. This backend doesn't probe a remote's Caddy; the remote backend does.
- Notifications about the remote's Caddy, routes and certificates.
- The remote's instance settings, such as paths, container name and log source.
- The remote's audit log.
- The remote's own caddy/ui logs. The caddy/ui tab here shows this backend's.

`CADDY_UI_PUBLIC_METRICS` covers this backend's own instances only: a remote's metrics still need a session signed in to it. A remote instance must be local on its own backend. caddy/ui refuses a backend URL that leads back to itself, and a request it has already forwarded can't be forwarded again.

## Manual configuration

Instances can also be configured via the REST API (`POST /api/instances`) or by placing an `instances.json` file at `/etc/caddy-ui/instances.json`:

```json
[
  {
    "id": "production",
    "name": "Production",
    "adminUrl": "http://caddy:2019",
    "configPath": "/etc/caddy/Caddyfile",
    "logPath": "/var/log/caddy/access.log",
    "dataPath": "/data/caddy",
    "containerName": "caddy",
    "serverName": "srv0"
  },
  {
    "id": "local-caddy",
    "name": "Local Caddy",
    "adminUrl": "http://localhost:2019",
    "configPath": "/etc/caddy-local/Caddyfile",
    "logPath": "/var/log/caddy-local/access.log",
    "dataPath": "/data/caddy-local/caddy",
    "containerName": "",
    "serverName": "srv0",
    "envPath": "/etc/caddy-local/caddy.env"
  }
]
```

Set `containerName` to the Docker container name for Docker mode, or `""` for local mode. `logSource` is optional: `"file"` (the default) or `"container"`; see [Log source](#log-source). `envPath` is optional; see [Env file](#env-file).

## Backward compatibility

Setting `CADDY_ADMIN_URL` still creates a default instance on startup for existing deployments. Remove it to use discovery-based setup instead.
