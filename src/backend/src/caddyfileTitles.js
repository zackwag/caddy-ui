import { caddyfileChildren, caddyfileEntries, siteDomain } from './caddyfileBlocks.js';
import logger from './logger.js';
import { hasStoredNotes } from './routeNotes.js';

let _enabled = null;

export async function initCaddyfileTitles() {
    const envVal = process.env.CADDYFILE_TITLES;
    if (envVal !== undefined) {
        _enabled = envVal.toLowerCase() !== 'false' && envVal !== '0';
        logger.info('Caddyfile titles', { enabled: _enabled, source: 'env' });
        return;
    }

    if (hasStoredNotes()) {
        _enabled = false;
        logger.info('Caddyfile titles', { enabled: false, source: 'auto', reason: 'existing route-notes.json entries found' });
        return;
    }
    _enabled = true;
    logger.info('Caddyfile titles', { enabled: true, source: 'auto', reason: 'no route notes stored' });
}

export function caddyfileTitlesEnabled() {
    return _enabled === true;
}

// A site block's title is a comment on a line of its own before the block's
// first directive. Finds its line in the block's contents, which start on the
// opening brace's line.
function findTitle(inner) {
    const match = inner.match(/^([^\n]*\n(?:[ \t\r]*\n)*)([ \t]*#([^\n]*)(?:\n|$))/);
    return match && { title: match[3].trim(), start: match[1].length, end: match[0].length };
}

const siteBlock = source => caddyfileChildren(source).find(child => child.block)?.block;

// Splits a site block into its title and the block without it.
export function extractTitleComment(source) {
    const block = siteBlock(source);
    const found = block && findTitle(block.inner);
    if (!found) {
        return { title: '', content: source };
    }
    const innerStart = block.start + 1;
    return { title: found.title, content: source.slice(0, innerStart + found.start) + source.slice(innerStart + found.end) };
}

export function injectTitleComment(source, title) {
    if (!title || !title.trim()) {
        return source;
    }
    let block;
    try {
        block = siteBlock(source);
    } catch {
        return source; // Caddy reports what's wrong with it when the edit is saved
    }
    const insertAt = block ? source.indexOf('\n', block.start) + 1 : 0;
    if (!insertAt || insertAt > block.close) {
        return source;
    }
    const indent = source.slice(insertAt).match(/^[ \t]*/)[0] || '    ';
    return `${source.slice(0, insertAt)}${indent}# ${title.trim()}\n${source.slice(insertAt)}`;
}

// Each site's title, by domain. `env` resolves {$VAR} site addresses.
export function parseCaddyfileTitles(caddyfileContent, env) {
    const titles = {};
    for (const entry of caddyfileEntries(caddyfileContent)) {
        const domain = siteDomain(entry, env);
        const title = domain !== null && findTitle(entry.block.inner)?.title;
        if (title) {
            titles[domain] ??= title;
        }
    }
    return titles;
}
