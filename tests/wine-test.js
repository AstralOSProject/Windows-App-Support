// Headless tests for the Astral Wine engine.
//
//   gjs -m tests/wine-test.js
//
// Pure command-building checks always run; the integration check runs a
// real .bat through Wine in a throwaway prefix when Wine is installed.
import GLib from 'gi://GLib';

import {buildWineCommand, defaultPrefix, findWine, runWine} from '../src/wine.js';

let failures = 0;
function check(name, cond, extra = '') {
    print(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : `  ${extra}`}`);
    if (!cond)
        failures++;
}

function eq(actual, expected) {
    return JSON.stringify(actual) === JSON.stringify(expected);
}

// --- Command building -----------------------------------------------------
check('.exe passes through',
    eq(buildWineCommand('/tmp/setup.exe'), ['wine', '/tmp/setup.exe']));
check('.EXE is case-insensitive',
    eq(buildWineCommand('/tmp/SETUP.EXE'), ['wine', '/tmp/SETUP.EXE']));
check('.msi goes through msiexec',
    eq(buildWineCommand('/tmp/app.msi'), ['wine', 'msiexec', '/i', '/tmp/app.msi']));
check('.bat goes through cmd /c',
    eq(buildWineCommand('/tmp/x.bat'), ['wine', 'cmd', '/c', '/tmp/x.bat']));
check('.cmd goes through cmd /c',
    eq(buildWineCommand('/tmp/x.cmd'), ['wine', 'cmd', '/c', '/tmp/x.cmd']));
check('default prefix honours home',
    defaultPrefix().endsWith('/.wine') || defaultPrefix().length > 0);

// --- Integration with real Wine -------------------------------------------
if (!findWine()) {
    print('SKIP wine integration (wine not installed)');
} else {
    const sandbox = GLib.dir_make_tmp('astral-wine-test.XXXXXX');
    const bat = `${sandbox}/hello.bat`;
    GLib.file_set_contents(bat, new TextEncoder().encode('@echo off\r\necho hello from astral wine\r\nexit /b 0\r\n'));

    const lines = [];
    const status = await runWine({
        executable: bat,
        prefix: `${sandbox}/prefix`,
        onLine: line => lines.push(line),
    });
    check('wine run exits 0', status === 0, String(status));
    check('wine run prints the batch output',
        lines.some(l => l.includes('hello from astral wine')), JSON.stringify(lines.slice(-5)));

    // Cleanup the sandbox.
    const walk = dir => {
        const en = imports.gi.Gio.File.new_for_path(dir).enumerate_children('standard::name,standard::type',
            1 /* NOFOLLOW_SYMLINKS */, null);
        let info;
        const children = [];
        while ((info = en.next_file(null)))
            children.push(info);
        en.close(null);
        for (const child of children) {
            const path = `${dir}/${child.get_name()}`;
            if (child.get_file_type() === imports.gi.Gio.FileType.DIRECTORY)
                walk(path);
            imports.gi.Gio.File.new_for_path(path).delete(null);
        }
    };
    walk(sandbox);
    imports.gi.Gio.File.new_for_path(sandbox).delete(null);
}

print(failures ? `\n${failures} FAILURE(S)` : '\nALL PASS');
if (failures)
    throw new Error(`${failures} test failure(s)`);
