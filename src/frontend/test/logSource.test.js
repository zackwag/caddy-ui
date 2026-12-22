import { describe, expect, it } from 'vitest';
import { lineLevel, logLink, parseLogLink, readLogResponse } from '../src/utils/logSource.js';

describe('log source links', () => {
    it.each([
        ['', 'caddy'],
        ['?dist=caddy', 'caddy'],
        ['?dist=app', 'app'],
        ['?other=value&dist=app', 'app'],
        ['?dist=', 'caddy'],
        ['?dist=unknown', 'caddy'],
        ['?dist=caddyui', 'caddy'],
    ])('selects the expected source for %s', (search, expected) => {
        expect(parseLogLink(search).source).toBe(expected);
    });

    it('opens what it links to', () => {
        const target = { source: 'app', search: 'a&b=c d' };
        const [path, query] = logLink(target).split('?');
        expect(path).toBe('/logs');
        expect(parseLogLink(query)).toEqual(target);
        expect(parseLogLink('').search).toBe('');
    });
});

describe('log read responses', () => {
    it('accepts a genuinely empty log file', () => {
        expect(readLogResponse({ lines: [], path: '/tmp/access.log' }, 'caddy')).toEqual([]);
    });
    it('keeps console and JSON lines as text', () => {
        const lines = ['INFO console message', '{"level":"info","msg":"JSON message"}'];
        expect(readLogResponse({ lines }, 'caddy')).toEqual(lines);
    });
    it('does not silently accept legacy HTTP 200 read failures', () => {
        expect(() => readLogResponse({ lines: [], error: 'private backend detail' }, 'caddy')).toThrowError(
            expect.objectContaining({ code: 'LOG_READ_FAILED', message: '' }),
        );
    });
    it('preserves semantic codes and request IDs from a legacy response', () => {
        expect(() => readLogResponse({ lines: [], error: 'private', code: 'LOG_FILE_MISSING', requestId: 'diagnostic' }, 'caddy')).toThrowError(
            expect.objectContaining({ code: 'LOG_FILE_MISSING', requestId: 'diagnostic' }),
        );
    });
    it.each([null, {}, { lines: null }, { lines: [{}] }])('rejects malformed responses instead of presenting an empty file', data => {
        expect(() => readLogResponse(data, 'caddy')).toThrowError(expect.objectContaining({ code: 'CLIENT_PARSE_FAILED' }));
    });
    it('continues rendering application log entries as JSON', () => {
        expect(readLogResponse({ entries: [{ level: 'info', message: 'example' }] }, 'app')).toEqual(['{"level":"info","message":"example"}']);
    });
});

describe('log line levels', () => {
    it.each([
        ['{"level":"error","msg":"dial tcp"}', 'error'],
        ['{"level":"info","request":{"uri":"/error"}}', 'info'],
        ['2026/01/01 12:00:00.000\tWARN\thttp\tslow request', 'warn'],
        ['2026/01/01 12:00:00.000\tINFO\tadmin\tno error here', 'info'],
        ['Error: something failed', 'error'],
        ['WARNING: deprecated', 'warn'],
        ['plain text', null],
    ])('reads %s as %s', (line, level) => {
        expect(lineLevel(line)).toBe(level);
    });
});
