import { AppError } from './AppError.js';
import { execInInstance, followContainerLogs, isContainerUnreachable, parseContainerLogLine, readContainerLogs, spawnInInstance } from './docker.js';

// Reads an instance's Caddy log from where the instance keeps it: its log
// file, or its container's output.

const inContainerOutput = instance => instance.logSource === 'container';

function logReadError(cause, instance, fallbackCode) {
    // ENOENT from spawn means the command is missing, not the requested file.
    // Require tail itself to identify this path as missing (GNU, BSD, BusyBox).
    // This matches untranslated messages only; a localized tail reads as a failure.
    const detail = String(cause?.stderr || cause?.message || '');
    const missing = detail.split(/\r?\n/).some(line => /^tail:\s/.test(line)
        && line.includes(instance.logPath) && /no such file or directory\s*$/i.test(line));
    const unavailable = !missing && instance.containerName && isContainerUnreachable(cause);
    const code = missing ? 'LOG_FILE_MISSING' : unavailable ? 'LOG_SOURCE_UNAVAILABLE' : fallbackCode;
    return new AppError(code, { cause,
        context: { instanceId: instance.id, containerName: instance.containerName, logPath: instance.logPath },
    });
}

// The log's last `count` lines.
export async function readCaddyLog(instance, count) {
    const { containerName, logPath } = instance;
    try {
        return inContainerOutput(instance) ? await readContainerLogs(containerName, count)
            : (await execInInstance(containerName, 'tail', ['-n', String(count), '--', logPath])).stdout.split('\n').filter(Boolean);
    } catch (cause) {
        throw logReadError(cause, instance, 'LOG_READ_FAILED');
    }
}

// Calls back with each non-empty line a process writes to a stream.
function onLines(stream, handle) {
    let buffer = '';
    stream.on('data', chunk => {
        buffer += chunk.toString();
        const parts = buffer.split('\n');
        buffer = parts.pop();
        parts.filter(Boolean).forEach(handle);
    });
}

// Calls `onLine` with each line added from now on, and `onEnd` once when
// following stops, with why if it failed. Returns how to stop.
export function followCaddyLog(instance, { onLine, onEnd }) {
    const { containerName, logPath } = instance;
    const fromContainer = inContainerOutput(instance);
    let ended = false;
    const end = cause => {
        if (!ended) {
            ended = true;
            onEnd(cause && logReadError(cause, instance, 'LOG_STREAM_ERROR'));
        }
    };

    let proc;
    try {
        proc = fromContainer ? followContainerLogs(containerName)
            : spawnInInstance(containerName, 'tail', ['-n', '0', '-f', '--', logPath]);
    } catch (cause) {
        end(cause);
        return () => {};
    }

    let stderr = '';
    const collectStderr = text => { stderr = (stderr + text).slice(-8192); };
    if (fromContainer) {
        // Caddy writes to stderr unless configured otherwise, so both streams carry log lines.
        const handle = line => {
            const entry = parseContainerLogLine(line);
            if (!entry) {
                collectStderr(line + '\n');
            } else if (entry.text) {
                onLine(entry.text);
            }
        };
        onLines(proc.stdout, handle);
        onLines(proc.stderr, handle);
    } else {
        onLines(proc.stdout, onLine);
        proc.stderr.on('data', chunk => collectStderr(chunk.toString()));
    }
    proc.on('error', end);
    // A truncation warning on stderr is not a failure. Wait for close so a
    // genuine failure includes all stderr.
    proc.on('close', (code, signal) => end(code === 0 ? null
        : Object.assign(new Error(stderr.trim() || `${fromContainer ? 'docker logs' : 'tail'} exited (${code ?? signal})`), { stderr, code })));
    return () => proc.kill();
}
