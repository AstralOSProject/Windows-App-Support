// Windows App Support - engine for running Windows programs through Wine.
//
// Kept separate from the UI so it can be tested headlessly:
//   gjs -m tests/wine-test.js

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'wait_async', 'wait_finish');
Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish');

/** Absolute path of the wine binary, or null when Wine is not installed. */
export function findWine() {
    return GLib.find_program_in_path('wine');
}

/** The prefix Wine would use by default (honours $WINEPREFIX). */
export function defaultPrefix() {
    return GLib.getenv('WINEPREFIX') || `${GLib.get_home_dir()}/.wine`;
}

// Windows versions the prefix can report (winecfg -v identifiers).
export const WINDOWS_VERSIONS = [
    {id: 'win7', label: 'Windows 7'},
    {id: 'win10', label: 'Windows 10'},
    {id: 'win11', label: 'Windows 11'},
];
export const DEFAULT_WINDOWS_VERSION = 'win10';

/** Sets the Windows version reported by @prefix. */
export async function setWindowsVersion(prefix, version, {onLine} = {}) {
    if (!prefix || !version)
        return 0;
    return runCommand(['winecfg', '-v', version], {
        env: {WINEPREFIX: prefix},
        onLine,
    });
}

/** Command that installs Wine from the AstralOS/Debian repositories. */
export function installWineCommand() {
    return ['pkexec', 'apt-get', 'install', '-y', 'wine'];
}

/**
 * Builds the wine argument vector for an executable path.
 * .msi goes through msiexec, .bat/.cmd through cmd /c, everything else is
 * passed to wine directly.
 */
export function buildWineCommand(executable) {
    const lower = executable.toLowerCase();
    if (lower.endsWith('.msi'))
        return ['wine', 'msiexec', '/i', executable];
    if (lower.endsWith('.bat') || lower.endsWith('.cmd'))
        return ['wine', 'cmd', '/c', executable];
    return ['wine', executable];
}

/**
 * Runs a command and streams its merged stdout/stderr line by line.
 * @param argv argument vector (looked up in PATH)
 * @param env extra environment variables
 * @param onLine callback for each output line
 * @returns the process exit status (128+N when killed by signal N)
 */
export async function runCommand(argv, {env = null, onLine} = {}) {
    const launcher = new Gio.SubprocessLauncher({
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE,
    });
    for (const [key, value] of Object.entries(env ?? {}))
        launcher.setenv(key, value, true);

    const subprocess = launcher.spawnv(argv);
    const stream = new Gio.DataInputStream({base_stream: subprocess.get_stdout_pipe()});
    const decoder = new TextDecoder();

    while (true) {
        let line;
        try {
            [line] = await stream.read_line_async(GLib.PRIORITY_DEFAULT, null);
        } catch (e) {
            break;
        }
        if (line === null)
            break;
        onLine?.(decoder.decode(line));
    }

    await subprocess.wait_async(null);
    const status = subprocess.get_exit_status();
    return status >= 0 ? status : 128 + subprocess.get_term_sig();
}

/**
 * Installs Wine when it is missing.
 * @returns true when wine is available afterwards
 */
export async function ensureWine({onLine} = {}) {
    if (findWine())
        return true;
    onLine?.('$ apt-get install -y wine');
    try {
        await runCommand(installWineCommand(), {onLine});
    } catch (e) {
        onLine?.(e.message);
    }
    return findWine() !== null;
}

/**
 * Creates the Wine prefix when it does not exist yet (first run on a fresh
 * system). Wine initialises the prefix through wineboot.
 */
export async function ensurePrefix(prefix, {onLine} = {}) {
    if (!prefix || GLib.file_test(prefix, GLib.FileTest.IS_DIR))
        return;
    onLine?.(`$ wineboot --init (${prefix})`);
    await runCommand(['wine', 'wineboot', '--init'], {
        env: {WINEPREFIX: prefix},
        onLine,
    });
}

/**
 * Runs a Windows program under Wine and streams its merged output.
 * @param executable path to the .exe/.msi/.bat/.cmd
 * @param prefix wine prefix directory
 * @param onLine callback for each output line
 * @returns the process exit status (128+N when killed by signal N)
 */
export async function runWine({executable, prefix, onLine}) {
    if (!findWine())
        throw new Error('Wine is not installed');
    if (!executable)
        throw new Error('No program selected');

    return runCommand(buildWineCommand(executable), {
        env: prefix ? {WINEPREFIX: prefix} : null,
        onLine,
    });
}
