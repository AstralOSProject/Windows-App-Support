// Windows App Support - gettext helpers.
//
// Translations live in ../locale/<lang>/LC_MESSAGES/astral-wine.mo,
// compiled from the po/ directory (see tools/compile-locale.sh).

import GLib from 'gi://GLib';

const DOMAIN = 'astral-wine';

const [selfPath] = GLib.filename_from_uri(import.meta.url);
const localeDir = GLib.build_filenamev([GLib.path_get_dirname(selfPath), '..', 'locale']);

// GLib exposes dgettext() but no bindtextdomain(); the legacy gettext
// module provides it.
imports.gettext.bindtextdomain(DOMAIN, localeDir);

/** Translate @text; returns it unchanged when no translation exists. */
export function _(text) {
    return GLib.dgettext(DOMAIN, text);
}

/** Translate @template and substitute %s / %d placeholders in order. */
export function _f(template, ...args) {
    let result = _(template);
    for (const arg of args)
        result = result.replace(/%[sd]/, String(arg));
    return result;
}
