/*
 * Menu for a standalone Seclusa game.
 *
 * The collection launcher used to own Theme, Sound, How to play, About and
 * Fullscreen. This file is that menu for one game. Preferences stay on the
 * same ssc. keys the games already read, and a storage event is dispatched in
 * this document so a game that only listens for other-tab writes still hears
 * the change.
 */
(function () {
    "use strict";

    var copy = {
        corner: "right",
        sounds: [
            { label: "Sounds", key: "ssc.game.Klondike.pref_key_sound_enabled", legacyKey: "ssc.pref_key_sound_enabled" },
            { label: "Winning sound", key: "ssc.game.Klondike.pref_key_sound_win_enabled", legacyKey: "ssc.pref_key_sound_win_enabled", follow: "ssc.game.Klondike.pref_key_sound_enabled", followLegacy: "ssc.pref_key_sound_enabled" }
        ],
        rules: [
            "Deal all 52 cards into seven columns, then build the four foundations up by suit from Ace to King.",
            "Only a King, or a column headed by a King, may go on an empty column.",
            "Build down in alternating colours on the tableau, and up in suit on the foundations.",
            "The stock deals one card at a time. The waste recycles until the stock runs out.",
            "You win when every card is on a foundation.",
            "Hint opens a move hint or the full rules. Settings holds sound, card backs and the rest."
        ],
        about: [
            "Simple Solitaire Collection - https://github.com/TobiasBielefeld/Simple-Solitaire - Copyright 2016 - Tobias Bielefeld - tobias.bielefeld@gmail.com - Licensed under GPLv3+ https://www.gnu.org/licenses/gpl-3.0",
            "Modified to run Klondike in the browser, with no ads and no tracking. Games and settings stay on this device."
        ]
    };
    var KEY_SOUND = "ssc.game.Klondike.pref_key_sound_enabled";
    var KEY_SOUND_LEGACY = "ssc.pref_key_sound_enabled";
    var KEY_NIGHT = "ssc.pref_key_night_mode";
    var KEY_FULL = "ssc.game.Klondike.pref_key_full_page";
    var KEY_FULL_LEGACY = "ssc.pref_key_full_page";
    var NIGHTS = ["system", "light", "dark"];

    function read(key, fallback, legacyKey) {
        try {
            var value = localStorage.getItem(key);
            if (value !== null) return value;
            if (legacyKey) {
                var legacy = localStorage.getItem(legacyKey);
                if (legacy !== null) return legacy;
            }
            return fallback;
        } catch (err) {
            return fallback;
        }
    }

    function write(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (err) {
            return;
        }
        try {
            window.dispatchEvent(new StorageEvent("storage", {
                key: key,
                newValue: value,
                storageArea: localStorage
            }));
        } catch (err) {
            /* older browsers */
        }
        if (key === KEY_NIGHT && window.SeclusaGameTheme && typeof window.SeclusaGameTheme.apply === "function") {
            window.SeclusaGameTheme.apply();
        }
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function choice(label, pressed, onClick) {
        var button = el("button", null, label);
        button.type = "button";
        button.setAttribute("aria-pressed", pressed ? "true" : "false");
        button.addEventListener("click", onClick);
        return button;
    }

    var sheet = null;
    var scrim = null;
    var fullTab = null;

    function fullPageOn() {
        return read(KEY_FULL, "false", KEY_FULL_LEGACY) === "true";
    }

    function applyFullPage(on) {
        if (on) document.documentElement.setAttribute("data-full-page", "on");
        else document.documentElement.removeAttribute("data-full-page");
        if (fullTab) fullTab.setAttribute("aria-pressed", on ? "true" : "false");
    }

    function requestFullScreen(on) {
        var node = document.documentElement;
        var active = document.fullscreenElement || document.webkitFullscreenElement;
        var done = on
            ? (node.requestFullscreen || node.webkitRequestFullscreen)
            : (document.exitFullscreen || document.webkitExitFullscreen);
        if (!done) return;
        if (on && active) return;
        if (!on && !active) return;
        Promise.resolve(done.call(on ? node : document)).catch(function () {});
    }

    function setFullPage(on) {
        write(KEY_FULL, on ? "true" : "false");
        applyFullPage(on);
        requestFullScreen(on);
        window.dispatchEvent(new Event("resize"));
    }

    applyFullPage(fullPageOn());

    function close() {
        if (sheet) sheet.remove();
        if (scrim) scrim.remove();
        sheet = null;
        scrim = null;
    }

    function open() {
        if (sheet) {
            close();
            return;
        }
        scrim = el("div", "stand-scrim");
        scrim.addEventListener("click", close);
        sheet = el("div", "stand-sheet");
        sheet.setAttribute("role", "dialog");
        sheet.setAttribute("aria-label", "App settings");

        var closeBtn = el("button", "stand-close", "Close");
        closeBtn.type = "button";
        closeBtn.addEventListener("click", close);
        sheet.appendChild(closeBtn);

        sheet.appendChild(el("h2", null, "Sounds"));
        var soundItems = Array.isArray(copy.sounds) && copy.sounds.length
            ? copy.sounds
            : [{ label: "Sounds", key: KEY_SOUND, legacyKey: KEY_SOUND_LEGACY }];
        soundItems.forEach(function (item) {
            if (!item || typeof item.key !== "string") return;
            if (item.key.indexOf("ssc.game.Klondike.pref_key_") !== 0 && item.key.indexOf("ssc.pref_key_") !== 0) return;
            if (item.follow && read(item.follow, "true", item.followLegacy) === "false") return;
            var on = read(item.key, "true", item.legacyKey) !== "false";
            var label = item.label || "Sound";
            var row = el("div", "stand-row");
            row.appendChild(choice(on ? label + " on" : label + " off", on, function () {
                write(item.key, on ? "false" : "true");
                close();
                open();
            }));
            sheet.appendChild(row);
        });

        sheet.appendChild(el("h2", null, "Theme"));
        var night = read(KEY_NIGHT, "system");
        var nightRow = el("div", "stand-row");
        NIGHTS.forEach(function (mode) {
            var label = mode.charAt(0).toUpperCase() + mode.slice(1);
            nightRow.appendChild(choice(label, night === mode, function () {
                write(KEY_NIGHT, mode);
                close();
                open();
            }));
        });
        sheet.appendChild(nightRow);

        sheet.appendChild(el("h2", null, "How to play"));
        (copy.rules || []).forEach(function (line) {
            sheet.appendChild(el("p", null, line));
        });

        sheet.appendChild(el("h2", null, "About"));
        (copy.about || []).forEach(function (line) {
            sheet.appendChild(el("p", null, line));
        });
        var versionMeta = document.querySelector('meta[name="version"]');
        if (versionMeta && versionMeta.content) {
            sheet.appendChild(el("p", null, "Version " + versionMeta.content));
        }

        sheet.appendChild(el("h2", null, "Full page"));
        var full = el("div", "stand-row");
        var pageOn = fullPageOn();
        full.appendChild(choice(pageOn ? "Full page on" : "Full page off", pageOn, function () {
            setFullPage(!pageOn);
            close();
        }));
        sheet.appendChild(full);

        document.body.appendChild(scrim);
        document.body.appendChild(sheet);
    }

    function boot() {
        var button = el("button", "stand-more", "App settings");
        button.type = "button";
        button.setAttribute("aria-label", "App settings");
        if (copy.corner) button.setAttribute("data-corner", copy.corner);
        button.addEventListener("click", open);

        fullTab = el("button", "stand-full", "Full page");
        fullTab.type = "button";
        fullTab.setAttribute("aria-pressed", fullPageOn() ? "true" : "false");
        fullTab.setAttribute("aria-label", "Full page");
        fullTab.addEventListener("click", function () {
            setFullPage(!fullPageOn());
        });

        var corner = el("div", "stand-corner");
        if (copy.corner) corner.setAttribute("data-corner", copy.corner);
        corner.appendChild(button);
        corner.appendChild(fullTab);
        document.body.appendChild(corner);
        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") close();
        });
        if ("serviceWorker" in navigator) {
            navigator.serviceWorker.register("./sw.js").catch(function () {});
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
