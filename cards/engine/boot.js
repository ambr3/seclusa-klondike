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

    // Card art is decoded asynchronously. Load the active theme plus card backs and stack
    // outlines first so startup does not download/decode all ten themes up front.
    void bitmaps.preloadInitial(prefs.getSavedCardTheme()).then(() => {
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
    closeOverlay();
    overlayScreen = new SettingsScreen(document.body, bitmaps, {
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
    closeOverlay();
    overlayScreen = new StatisticsScreen(document.body, { close: () => closeOverlay() });
    overlayName = 'statistics';
}

function showManual() {
    if (overlayName === 'manual') {
        return;
    }
    closeDialog();
    closeOverlay();
    overlayScreen = new ManualScreen(document.body, { close: () => closeOverlay() });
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

    /*
     * The felt is theme-dependent, so a theme change has to repaint it.
     *
     * `SeclusaGameTheme.onChange` fires whenever theme-game.js applies a theme change
     * (from App settings, storage events, or OS dark/light flips). Do NOT call
     * `applyThemeFromPrefs()` back inside `onChange` — that calls `SeclusaGameTheme.apply()`,
     * which fires `onChange` again until the call stack overflows.
     */
    if (window.SeclusaGameTheme && typeof window.SeclusaGameTheme.onChange === 'function') {
        window.SeclusaGameTheme.onChange(() => {
            gameManager?.loadBackgroundColor();
            gameManager?.applyCssTextColor();
        });
    } else {
        onSystemThemeChange(() => {
            if (shared.prefs.getSavedNightMode() === 'system') {
                applyThemeFromPrefs();
                gameManager?.loadBackgroundColor();
                gameManager?.applyCssTextColor();
            }
        });
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && overlayScreen && !shared.isDialogVisible) {
            closeOverlay();
        }
    });

    showGame(gameId || 'Klondike');
}

export { boot };
