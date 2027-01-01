// What the headless tools share: finding a deck, and opening its page the way
// every render so far was made (SwiftShader WebGL, one context per process).
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const WRAPPED = fileURLToPath(new URL('../..', import.meta.url));

/** A deck is a folder under wrapped/decks/, by name or by path. */
export function deckDir(deck) {
    if (!deck) throw new Error('Name a deck first: a folder in wrapped/decks/, e.g. chamber-2026.');
    const dir = existsSync(join(deck, 'index.html')) ? resolve(deck) : join(WRAPPED, 'decks', deck);
    if (!existsSync(join(dir, 'index.html'))) throw new Error(`No deck at ${dir}`);
    return dir;
}

/**
 * Opens a deck's page headless and waits for the player. `query` is the page's
 * own (t, h, names, bg); `before(page)` runs ahead of the load.
 */
export async function openDeck(deck, query, { args = [], before } = {}) {
    // The macOS sandbox needs --single-process; CI and everyone else don't.
    const sandbox = process.env.SANDBOX_RUNTIME === '1' && process.platform === 'darwin' ? ['--single-process'] : [];
    const browser = await chromium.launch({ args: [...sandbox, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...args] });
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
    page.on('pageerror', e => console.log('PAGEERROR', e.message));
    await before?.(page);
    await page.goto(`${pathToFileURL(join(deckDir(deck), 'index.html')).href}?${query}`);
    await page.waitForFunction(() => window.__wrapped, null, { timeout: 60000 });
    return { browser, page };
}
