/*
 * Copyright (C) 2016  Tobias Bielefeld
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * If you want to contact me, send me an e-mail at tobias.bielefeld@gmail.com
 */

/**
 * PORT TO JAVASCRIPT (plain ES modules, no build step, run directly by the browser).
 *
 * PORT of `src/main.ts` from the TypeScript Solitaire PWA — the shell that owns the
 * screens, built on top of the ported Android app by Tobias Bielefeld (GPL-3.0).
 *
 * Differences from the PWA, all forced by living inside the Seclusa Games launcher:
 *
 *   - the game class is injected. The PWA hard-coded `new Klondike()`; this build hosts
 *     two games, so `games/klondike/index.html` passes Klondike and `games/pyramid/`
 *     passes Pyramid.
 *   - the page's own `sw.js` is registered by `stand.js`, not from this module.
 *   - no CSS import. The host page links the stylesheets; there is no bundler to
 *     resolve `import './theme.css'`.
 *   - the asset base is a plain relative path instead of `import.meta.env.BASE_URL`.
 *
 * PRIVACY (kept from the Android app's README): no network requests, no analytics, no ads,
 * no tracking. Everything is stored in localStorage on the device.
 */

import { shared } from './game/SharedData.js';
import { Preferences } from './game/Preferences.js';
import { Bitmaps } from './render/Bitmaps.js';
import { applyTheme, onSystemThemeChange } from './ui/theme.js';
import { GameManager } from './ui/GameManager.js';
import { SettingsScreen } from './ui/SettingsScreen.js';
import { StatisticsScreen } from './ui/StatisticsScreen.js';
import { ManualScreen } from './ui/ManualScreen.js';
import { closeDialog } from './ui/Dialogs.js';

const mount = document.getElementById('app');

let bitmaps = null;

let currentScreen = null;
let gameManager = null;
let overlayScreen = null;
let overlayName = null;

function destroyScreen() {
    closeDialog();
    if (gameManager) {
        gameManager.destroy();
        gameManager = null;
    }
    if (overlayScreen) {
        overlayScreen.destroy();
        overlayScreen = null;
    }
    overlayName = null;
    mount.innerHTML = '';
}

function showGame(gameId) {
    destroyScreen();
    currentScreen = 'game';

    const prefs = new Preferences();
    prefs.saveCurrentGame(0);
    // PORT: select the per-game localStorage namespace before anything reads a game value.
    Preferences.setGameId(gameId);
    // Seed this game's per-game store from any legacy shared keys once.
    prefs.ensureSettingsOnlyForThisGame();

    gameManager = new GameManager(mount, bitmaps, {
        openStatistics: () => showStatistics(),
        openSettings: () => showSettings(),
        openManual: () => showManual(),
    });

    gameManager.start();

    // Card art is decoded asynchronously. Redraw once the sheets have landed; until then the
    // board shows the stack backgrounds only, exactly like the Android app before a theme has
    // finished decoding. The redraw is a nicety, so a failure here is swallowed rather than
    // left as an unhandled rejection on a board that is already playable.
    void bitmaps.preloadAll().then(() => {
        gameManager?.updateGameLayout();
    }).catch(() => {
        /* board stays with stack backgrounds only */
    });
}

function showSettings() {
    if (overlayName === 'settings') {
        return;
    }
    closeDialog();
    overlayScreen = new SettingsScreen(mount, bitmaps, {
        close: () => closeOverlay(),
        onChanged: () => {
            applyThemeFromPrefs();
            gameManager?.onSettingsChanged();
        },
    });
    overlayName = 'settings';
}

function showStatistics() {
    if (overlayName === 'statistics') {
        return;
    }
    closeDialog();
    // `StatisticsFragment` needs the game helpers; if the app was resumed directly into the
    // statistics screen they are not initialised yet, so the Android app just closes it.
    if (shared.prefs == null || shared.scores == null || shared.currentGame == null) {
        return;
    }
    overlayScreen = new StatisticsScreen(mount, { close: () => closeOverlay() });
    overlayName = 'statistics';
}

function showManual() {
    if (overlayName === 'manual') {
        return;
    }
    closeDialog();
    overlayScreen = new ManualScreen(mount, { close: () => closeOverlay() });
    overlayName = 'manual';
}

function closeOverlay() {
    if (overlayScreen) {
        overlayScreen.destroy();
        overlayScreen = null;
    }
    overlayName = null;
}

/**
 * Re-reads the theme settings and re-applies them to this frame's <html>.
 *
 * `../../theme-game.js` already owns that job — it is what the launcher and the
 * other games use — so prefer it when it is present and fall back to the ported
 * engine helper only if the shared bootstrap failed to load. Either way the
 * result is the same two attributes, and the settings screen only has to write
 * the preference and call this.
 */
function applyThemeFromPrefs() {
    if (window.SeclusaGameTheme && typeof window.SeclusaGameTheme.apply === 'function') {
        window.SeclusaGameTheme.apply();
        return;
    }
    const prefs = new Preferences();
    applyTheme(prefs.getSavedThemeColor(), prefs.getSavedNightMode());
}

// ------------------------------------------------------------------ lifecycle

let resizeRaf = null;
let lastWidth = window.innerWidth;
let lastHeight = window.innerHeight;

function onResize() {
    if (resizeRaf !== null) {
        return;
    }
    resizeRaf = globalThis.requestAnimationFrame(() => {
        resizeRaf = null;
        const rotated = lastWidth !== window.innerWidth || lastHeight !== window.innerHeight;

        if (rotated) {
            lastWidth = window.innerWidth;
            lastHeight = window.innerHeight;

            if (currentScreen === 'game') {
                gameManager?.updateGameLayout();
            }
        }
    });
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        gameManager?.pause();
    } else if (currentScreen === 'game') {
        gameManager?.resume();
    }
});

window.addEventListener('pagehide', () => {
    gameManager?.pause();
});

// ---------------------------------------------------------------------- boot

/**
 * @param {Function} GameClass the concrete game class (Klondike or Pyramid)
 * @param {string} assetBase   relative path prefix that `assets/` hangs off, e.g. `../cards/`
 * @param {string} gameId      id from GAME_LIST, used for the saved-game namespace
 */
function boot(GameClass, assetBase, gameId) {
    shared.assetBase = assetBase;
    bitmaps = new Bitmaps(assetBase);

    // The game layer keeps everything in statics (ported from `SharedData`); the settings
    // store has to exist before any screen reads it.
    shared.prefs = new Preferences();
    shared.gameFactory = () => new GameClass();

    applyThemeFromPrefs();
    onSystemThemeChange(() => {
        if (shared.prefs.getSavedNightMode() === 'system') {
            applyThemeFromPrefs();
        }
    });

    /*
     * The felt is theme-dependent, so a theme change has to repaint it.
     *
     * Making the Monochrome playfield follow the app's surface is what put a white table
     * under a light theme — and it also made the table something that can go stale. CSS
     * repaints itself when the attributes change; this is a canvas, so it does not. The
     * hook above only sets the attributes, and it only hears about the OS flipping at
     * sunset; a night-mode change made in the launcher while this game sits on the stage
     * never reached the engine at all. Either way `background.style.background` kept the
     * old trio, and the result was the exact pairing this was changed to fix — a light
     * table under dark menu bars, or the reverse — just triggered by a different event.
     *
     * `SeclusaGameTheme.onChange` covers both triggers, which is what it is documented
     * for ("Canvas games need this"), and theme-game.js is already loaded by these pages.
     * Blockfall registers the same way.
     */
    if (window.SeclusaGameTheme && typeof window.SeclusaGameTheme.onChange === 'function') {
        window.SeclusaGameTheme.onChange(() => {
            applyThemeFromPrefs();
            gameManager?.loadBackgroundColor();
            gameManager?.applyCssTextColor();
        });
    }

    showGame(gameId || 'Klondike');
}

export { boot };
