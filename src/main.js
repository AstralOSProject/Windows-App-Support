// Windows App Support - a small Wine front-end for AstralOS.
//
// Pick a Windows program, pick a Wine prefix, run it, watch the output.

import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk?version=4.0';

import {_, _f} from './i18n.js';
import {
    DEFAULT_WINDOWS_VERSION,
    WINDOWS_VERSIONS,
    defaultPrefix,
    ensurePrefix,
    ensureWine,
    findWine,
    runWine,
    setWindowsVersion,
} from './wine.js';

const APP_ID = 'org.astralos.Wine';

// Identify as Windows App Support (not "gjs") to the window manager and shell.
GLib.set_prgname(APP_ID);
GLib.set_application_name('Windows App Support');

const [selfPath] = GLib.filename_from_uri(import.meta.url);
const moduleDir = GLib.path_get_dirname(selfPath);

Gio._promisify(Gtk.FileDialog.prototype, 'open', 'open_finish');
Gio._promisify(Gtk.FileDialog.prototype, 'select_folder', 'select_folder_finish');

const WineWindow = GObject.registerClass(
class WineWindow extends Adw.ApplicationWindow {
    _init(app) {
        super._init({
            application: app,
            title: 'Windows App Support',
            default_width: 560,
            default_height: 420,
        });

        this._executable = null;
        this._running = false;

        // Register the bundled icons before any widget resolves an icon name.
        Gtk.IconTheme.get_for_display(this.get_display())
            .add_search_path(`${moduleDir}/../icons`);
        Gtk.Window.set_default_icon_name(APP_ID);

        this._buildUi();
        this._hideApplyButton();
        this._loadCss();

        if (!findWine())
            this._setStatus(_('Wine is not installed. It will be installed when you run a program.'), false);
    }

    _buildUi() {
        const header = new Adw.HeaderBar();
        header.set_title_widget(new Adw.WindowTitle({title: _('Windows App Support')}));

        const page = new Adw.PreferencesPage();

        // --- Program selection ------------------------------------------
        const programGroup = new Adw.PreferencesGroup({title: _('Program')});
        this._programRow = new Adw.ActionRow({
            title: _('Windows program'),
            subtitle: _('No program selected'),
        });
        const chooseButton = new Gtk.Button({
            label: _('Choose…'),
            valign: Gtk.Align.CENTER,
        });
        chooseButton.connect('clicked', () => this._chooseExecutable());
        this._programRow.add_suffix(chooseButton);
        this._programRow.set_activatable_widget(chooseButton);
        programGroup.add(this._programRow);

        this._prefixRow = new Adw.EntryRow({title: _('Wine prefix')});
        this._prefixRow.set_show_apply_button(false);
        this._prefixRow.set_text(defaultPrefix());
        const browseButton = new Gtk.Button({
            icon_name: 'astral-folder-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: _('Choose a prefix folder'),
        });
        browseButton.connect('clicked', () => this._choosePrefix());
        this._prefixRow.add_suffix(browseButton);
        programGroup.add(this._prefixRow);

        this._versionRow = new Adw.ComboRow({
            title: _('Windows version'),
            model: Gtk.StringList.new(WINDOWS_VERSIONS.map(v => v.label)),
            selected: WINDOWS_VERSIONS.findIndex(v => v.id === DEFAULT_WINDOWS_VERSION),
        });
        programGroup.add(this._versionRow);
        page.add(programGroup);

        // --- Run ----------------------------------------------------------
        const runGroup = new Adw.PreferencesGroup();
        this._runButton = new Gtk.Button({
            label: _('Run'),
            cssClasses: ['suggested-action'],
            margin_top: 6,
        });
        this._runButton.connect('clicked', () => this._run());
        const runBox = new Gtk.Box({spacing: 8});
        runBox.append(this._runButton);
        this._spinner = new Gtk.Spinner({valign: Gtk.Align.CENTER});
        runBox.append(this._spinner);
        this._statusLabel = new Gtk.Label({xalign: 0, hexpand: true, ellipsize: 3});
        runBox.append(this._statusLabel);
        runGroup.add(runBox);
        page.add(runGroup);

        const toolbar = new Adw.ToolbarView({content: page});
        toolbar.add_top_bar(header);
        this.set_content(toolbar);
    }

    // AdwEntryRow keeps showing its internal apply button (missing icon on
    // some themes) even with show-apply-button disabled; hide it directly.
    _hideApplyButton() {
        const find = widget => {
            if (widget instanceof Gtk.Button && widget.has_css_class('apply-button'))
                return widget;
            for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
                const found = find(child);
                if (found)
                    return found;
            }
            return null;
        };
        const button = find(this._prefixRow);
        if (button)
            button.set_visible(false);
    }

    _loadCss() {
        const provider = new Gtk.CssProvider();
        provider.load_from_path(`${moduleDir}/styles.css`);
        Gtk.StyleContext.add_provider_for_display(
            this.get_display(), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    }

    // --- Actions ----------------------------------------------------------

    setExecutable(path) {
        this._executable = path;
        this._programRow.set_subtitle(path);
    }

    async _chooseExecutable() {
        const filter = new Gtk.FileFilter({name: _('Windows programs')});
        for (const pattern of ['*.exe', '*.msi', '*.bat', '*.cmd'])
            filter.add_pattern(pattern);
        const allFiles = new Gtk.FileFilter({name: _('All files')});
        allFiles.add_pattern('*');

        const filters = new Gio.ListStore({item_type: Gtk.FileFilter.$gtype});
        filters.append(filter);
        filters.append(allFiles);

        const dialog = new Gtk.FileDialog({
            title: _('Choose a Windows program'),
            filters,
            default_filter: filter,
        });
        try {
            const file = await dialog.open(this, null);
            if (!file)
                return;
            this._executable = file.get_path();
            this._programRow.set_subtitle(this._executable);
        } catch (e) {
            if (!e.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED))
                logError(e, 'AstralWine: file dialog failed');
        }
    }

    async _choosePrefix() {
        const dialog = new Gtk.FileDialog({title: _('Choose a Wine prefix folder')});
        try {
            const folder = await dialog.select_folder(this, null);
            if (folder)
                this._prefixRow.set_text(folder.get_path());
        } catch (e) {
            logError(e, 'AstralWine: folder dialog failed');
        }
    }

    async _run() {
        if (this._running)
            return;
        if (!this._executable) {
            this._setStatus(_('Select a Windows program first.'), false);
            return;
        }

        this._running = true;
        this._runButton.set_sensitive(false);
        this._spinner.start();
        this._setStatus(_f('Running %s…', GLib.path_get_basename(this._executable)), false);


        try {
            const onLine = line => this._appendLog(line);

            if (!findWine()) {
                this._setStatus(_('Wine is not installed. Installing…'), false);
                if (!await ensureWine({onLine})) {
                    this._setStatus(_('Wine installation failed.'), true);
                    return;
                }
            }

            const prefix = this._prefixRow.get_text().trim() || defaultPrefix();
            if (!GLib.file_test(prefix, GLib.FileTest.IS_DIR))
                this._setStatus(_('Initializing Wine prefix…'), false);
            await ensurePrefix(prefix, {onLine});

            const version = WINDOWS_VERSIONS[this._versionRow.get_selected()]?.id;
            if (version)
                await setWindowsVersion(prefix, version, {onLine});

            this._setStatus(_f('Running %s…', GLib.path_get_basename(this._executable)), false);
            const status = await runWine({
                executable: this._executable,
                prefix,
                onLine,
            });
            this._setStatus(_f('Finished with exit code %d.', status), status !== 0);
        } catch (e) {
            this._appendLog(e.message);
            this._setStatus(e.message, true);
        } finally {
            this._running = false;
            this._runButton.set_sensitive(true);
            this._spinner.stop();
        }
    }

    _setStatus(text, isError) {
        this._statusLabel.set_text(text);
        this._statusLabel.remove_css_class('error');
        if (isError)
            this._statusLabel.add_css_class('error');
    }

    _appendLog(text) {
        log(`AstralWine: ${text}`);
    }
});

const app = new Adw.Application({
    application_id: APP_ID,
    flags: Gio.ApplicationFlags.HANDLES_OPEN,
});

let window = null;
let pendingExecutable = null;

function presentWindow() {
    if (!window)
        window = new WineWindow(app);
    if (pendingExecutable) {
        window.setExecutable(pendingExecutable);
        pendingExecutable = null;
    }
    window.present();
}

app.connect('activate', presentWindow);
app.connect('open', (_app, files) => {
    const file = files[0];
    if (file)
        pendingExecutable = file.get_path();
    presentWindow();
});

app.run([imports.system.programInvocationName, ...ARGV]);
