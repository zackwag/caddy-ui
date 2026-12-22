import { BlockList, isIP } from 'net';
import { promises as dns } from 'dns';

// Which addresses this backend may send requests to, for URLs a person entered.
// Private networks (LAN, Docker, Tailscale, IPv6 ULA) are allowed: whoever can enter
// one can already edit the Caddyfile and proxy to them. Loopback, link-local
// (including common metadata endpoints), unspecified, multicast and reserved addresses are not.
// BlockList also matches IPv4-mapped IPv6 addresses against the IPv4 rules.
const BLOCKED = new BlockList();
for (const [network, prefix] of [['0.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]]) {
    BLOCKED.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [['::', 128], ['::1', 128], ['fe80::', 10], ['ff00::', 8]]) {
    BLOCKED.addSubnet(network, prefix, 'ipv6');
}

// Known metadata endpoints in otherwise permitted private ranges. These are
// exact addresses, not a restriction on ordinary LAN, Docker or ULA destinations.
// AWS: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instancedata-data-retrieval.html
// Google: https://docs.cloud.google.com/compute/docs/metadata/querying-metadata#metadata_server_endpoints
// Alibaba: https://www.alibabacloud.com/help/en/ecs/user-guide/view-instance-metadata/
BLOCKED.addAddress('fd00:ec2::254', 'ipv6');
BLOCKED.addAddress('fd20:ce::254', 'ipv6');
BLOCKED.addAddress('100.100.100.200', 'ipv4');

function isBlockedAddress(address) {
    const version = isIP(address);
    if (!version) {
        return true;
    }
    return BLOCKED.check(address, version === 4 ? 'ipv4' : 'ipv6');
}

export class BlockedDestinationError extends Error {
    constructor(host) {
        super(`Destination is a known metadata, loopback, link-local or non-routable address: ${host}`);
        this.host = host;
    }
}

// Resolves an entered http(s) URL to the addresses it may be reached at.
// Throws a BlockedDestinationError for one that must not be contacted, and
// another error for one that can't be.
export async function resolveOutboundDestination(rawUrl) {
    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        throw new Error(`Invalid URL: ${rawUrl}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`URL must use http or https: ${rawUrl}`);
    }
    // Credentials and fragments have never been sent; keep it that way.
    url.username = '';
    url.password = '';
    url.hash = '';

    // URL keeps IPv6 literals bracketed, which isIP() does not recognize.
    const host = url.hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1');
    if (host === 'localhost' || host.endsWith('.localhost') || host === 'metadata.google.internal') {
        throw new BlockedDestinationError(host);
    }

    const literal = isIP(host);
    const addresses = literal
        ? [{ address: host, family: literal }]
        : await dns.lookup(host, { all: true, verbatim: true });
    if (!addresses.length) {
        throw new Error(`URL host does not resolve: ${host}`);
    }
    // Reject the host if any answer is blocked, so it can't fall back to one.
    if (addresses.some(({ address }) => isBlockedAddress(address))) {
        throw new BlockedDestinationError(host);
    }
    return { url, addresses };
}
