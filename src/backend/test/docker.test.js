import { expect, it } from 'vitest';
import { execInInstance } from '../src/docker.js';

it('sends empty input as an empty file, so restoring an empty Caddyfile finishes', async () => {
    expect((await execInInstance('', 'cat', [], '')).stdout).toBe('');
});
