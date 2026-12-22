import { createClaims } from './claims.js';
import { getLocalInstances, instancesComplete } from './instances.js';
import logger from './logger.js';
import { getServers } from './observations.js';
import { getHosts, listServerRoutes } from './routeConfig.js';
import { claimUnassignedNotes, hasUnassignedNotes, pruneOrphanedNotes } from './routeNotes.js';

// Matches route notes to the instances serving their domains.

// Hosts an instance currently routes, from its live config.
async function servedHosts(inst) {
    const servers = await getServers(inst.adminUrl);
    return new Set(listServerRoutes(servers).flatMap(({ route }) => getHosts(route)));
}

// Notes saved before notes were per instance. Configs are read outside the
// notes queue, so a hung instance doesn't hold up note edits. Nothing is
// assigned while an instance can't be read.
export const { claim: claimNotes, retry: retryNoteClaims } = createClaims({
    pending: hasUnassignedNotes,
    read: servedHosts,
    assign: async (instances, hosts) => {
        if (!hosts.includes(null)) {
            await claimUnassignedNotes(instances, hosts);
        }
    },
    failureMessage: 'Route notes could not be assigned',
});

// Runs once at startup: assigns notes saved before notes were per instance,
// then drops notes for domains their instance no longer serves.
export async function cleanupOrphanedNotes() {
    await claimNotes();
    try {
        const instances = getLocalInstances();
        const hosts = await Promise.all(instances.map(inst => servedHosts(inst).catch(() => null)));
        await pruneOrphanedNotes(instances, hosts, { complete: instancesComplete() });
    } catch (e) {
        logger.warn(`Route notes cleanup failed`, { error: e.message });
    }
}
