import { beforeEach, describe, expect, it, vi } from 'vitest';

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('dns', () => ({ promises: { lookup } }));

const { BlockedDestinationError, resolveOutboundDestination } = await import('../src/outboundDestination.js');

describe('addresses a host may resolve to', () => {
    it.each([
        '10.0.0.5', '172.18.0.5', '192.168.1.50', '100.100.1.1', 'fd00::5', '93.184.216.34', '2606:4700::1111',
        '100.100.100.199', '100.100.100.201', 'fd00:ec2::253', 'fd20:ce::255',
    ])('allows %s', async address => {
        lookup.mockResolvedValue([{ address }]);
        await expect(resolveOutboundDestination('http://host.test/')).resolves.toMatchObject({ addresses: [{ address }] });
    });

    it.each([
        '127.0.0.1', '127.8.8.8', '0.0.0.0', '169.254.169.254', '224.0.0.1', '255.255.255.255',
        '::', '::1', 'fe80::1', 'febf::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', 'not-an-ip',
        'fd00:ec2::254', 'fd20:ce::254', '100.100.100.200', '::ffff:100.100.100.200', '::ffff:6464:64c8',
    ])('blocks %s', async address => {
        lookup.mockResolvedValue([{ address }]);
        await expect(resolveOutboundDestination('http://host.test/')).rejects.toBeInstanceOf(BlockedDestinationError);
    });
});

describe('resolveOutboundDestination', () => {
    beforeEach(() => {
        lookup.mockReset();
    });

    it('allows a Docker service name that resolves to a private address', async () => {
        lookup.mockResolvedValue([{ address: '172.18.0.5', family: 4 }]);
        const destination = await resolveOutboundDestination('http://ntfy/caddy-alerts');
        expect(destination).toMatchObject({ addresses: [{ address: '172.18.0.5', family: 4 }] });
        expect(destination.url.href).toBe('http://ntfy/caddy-alerts');
    });

    it('retains all validated DNS answers in order', async () => {
        const addresses = [{ address: 'fd00::5', family: 6 }, { address: '172.18.0.5', family: 4 }];
        lookup.mockResolvedValue(addresses);
        await expect(resolveOutboundDestination('http://ntfy.test/topic')).resolves.toMatchObject({ addresses });
        expect(lookup).toHaveBeenCalledTimes(1);
    });

    it('allows .internal names', async () => {
        lookup.mockResolvedValue([{ address: '192.168.1.50', family: 4 }]);
        await expect(resolveOutboundDestination('https://ntfy.home.internal/topic')).resolves.toMatchObject({ addresses: [{ address: '192.168.1.50' }] });
    });

    it('rejects a host if any answer is blocked', async () => {
        lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]);
        await expect(resolveOutboundDestination('https://mixed.example.com/')).rejects.toBeInstanceOf(BlockedDestinationError);
    });

    it('rejects metadata hosts by name and by address', async () => {
        await expect(resolveOutboundDestination('http://metadata.google.internal/')).rejects.toBeInstanceOf(BlockedDestinationError);
        await expect(resolveOutboundDestination('http://169.254.169.254/latest/')).rejects.toBeInstanceOf(BlockedDestinationError);
    });

    it('rejects a private-range metadata literal without DNS', async () => {
        await expect(resolveOutboundDestination('http://[fd00:ec2::254]/latest/meta-data/')).rejects.toBeInstanceOf(BlockedDestinationError);
        expect(lookup).not.toHaveBeenCalled();
    });

    it('rejects a hostname resolving to a metadata address', async () => {
        lookup.mockResolvedValue([{ address: '100.100.100.200', family: 4 }]);
        await expect(resolveOutboundDestination('http://metadata-alias.test/')).rejects.toBeInstanceOf(BlockedDestinationError);
    });

    it.each(['http://localhost:8080/', 'http://app.localhost/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://2130706433/'])(
        'rejects loopback destination %s', async url => {
            await expect(resolveOutboundDestination(url)).rejects.toBeInstanceOf(BlockedDestinationError);
        },
    );

    it('checks IP literals without a DNS lookup, including bracketed IPv6', async () => {
        await expect(resolveOutboundDestination('http://[fd00::5]:8080/topic')).resolves.toMatchObject({ addresses: [{ address: 'fd00::5', family: 6 }] });
        await expect(resolveOutboundDestination('http://192.168.1.50/topic')).resolves.toMatchObject({ addresses: [{ address: '192.168.1.50', family: 4 }] });
        expect(lookup).not.toHaveBeenCalled();
    });

    it('rejects other protocols and strips credentials and fragments', async () => {
        await expect(resolveOutboundDestination('ftp://example.com/')).rejects.toThrow('must use http or https');
        const destination = await resolveOutboundDestination('http://user:secret@192.168.1.50/topic#frag');
        expect(destination.url.href).toBe('http://192.168.1.50/topic');
    });
});
