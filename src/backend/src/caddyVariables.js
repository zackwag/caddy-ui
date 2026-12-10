import { AppError } from './AppError.js';
import { readSiteEnv } from './caddyfileChange.js';
import { readContainerFile } from './containerFs.js';

// The names a dotenv or Compose `env_file` assigns. Comments and lines without
// an assignment are skipped; values are never read past the `=`.
export function envFileNames(text) {
    return [...text.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=/gm)].map(([, name]) => name);
}

async function readEnvFile({ id, envPath, containerName }) {
    try {
        return await readContainerFile(containerName, envPath);
    } catch (cause) {
        throw new AppError('ENV_FILE_READ_FAILED', { cause, context: { instanceId: id, envPath } });
    }
}

// The names {$VAR} can reference on `instance`, sorted: the container's
// environment in Docker mode, plus the instance's env file when it has one.
// Local mode has no environment of Caddy's to read (caddy/ui's own would
// mislead), so there only the env file counts.
export async function caddyVariableNames(instance) {
    const [env, file] = await Promise.all([
        instance.containerName ? readSiteEnv(instance) : {},
        instance.envPath ? readEnvFile(instance) : '',
    ]);
    return [...new Set([...Object.keys(env), ...envFileNames(file)])].sort();
}
