import { getLocalInstances, instancesComplete } from './instances.js';
import logger from './logger.js';

// Assigns saved state whose owner isn't recorded to the instances that prove
// to own it. `claim` runs at startup and whenever an instance is saved, since
// either can make an owner provable; `retry` after an instance's monitor
// round, which repeats the claim only if that instance couldn't be read last
// time, and reads only the ones that failed again. State that was read and
// matches nothing isn't retried.
//
// - pending(): whether anything is unassigned
// - read(instance): what proves ownership; a rejection means it can't be read
// - assign(instances, results): assigns what can be, with null for each
//   instance that couldn't be read
export function createClaims({ pending, read, assign, failureMessage }) {
    // What the last read of each instance gave, kept only while a retry is due
    const results = new Map();
    const failed = new Set();
    let running = 0;

    async function readAll(instances, onlyFailed) {
        const ids = new Set(instances.map(instance => instance.id));
        for (const id of [...results.keys(), ...failed]) {
            if (!ids.has(id)) {
                results.delete(id);
                failed.delete(id);
            }
        }
        const values = await Promise.all(instances.map(async instance => {
            if (onlyFailed && results.has(instance.id)) {
                return results.get(instance.id);
            }
            try {
                const result = await read(instance);
                failed.delete(instance.id);
                results.set(instance.id, result);
                return result;
            } catch {
                failed.add(instance.id);
                results.delete(instance.id);
                return null;
            }
        }));
        if (!failed.size) {
            results.clear();
        }
        return values;
    }

    async function run(onlyFailed) {
        running++;
        try {
            // An ignored instances entry could be the owner
            if (!pending() || !instancesComplete()) {
                results.clear();
                failed.clear();
                return;
            }
            const instances = getLocalInstances();
            await assign(instances, await readAll(instances, onlyFailed));
        } catch (err) {
            logger.warn(failureMessage, { error: err.message });
        } finally {
            running--;
        }
    }

    return {
        claim: () => run(false),
        retry(instanceId) {
            if (failed.has(instanceId) && !running) {
                return run(true);
            }
        },
    };
}
