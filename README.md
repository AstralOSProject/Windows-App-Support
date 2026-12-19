<p align="left">
  <img src="icon.png" width="100" alt="App icon">
</p>

# Windows App Support
**A user friendly Wine wrapper for AstralOS**


## Features

- .exe support – Launch Windows executable files.

- Wine integration – Uses Wine to provide Windows compatibility..

- Preinstalled on AstralOS - Open the app with one click and use Windows apps.

- AstralOS native – Built specifically for AstralOS.

## Download

Grab the latest ISO from the AstralOS project. On AstralOS, open
**Windows App Support** from the app grid, choose a Windows program
(`.exe`, `.msi`, `.bat`, `.cmd`), pick a Wine prefix, and press **Run**.

If Wine is not installed yet, the app installs it on first run (via
`pkexec apt-get install -y wine`) and creates the prefix automatically.

## Run from source

Requires `gjs`, `gir1.2-gtk-4.0`, `gir1.2-adw-1` and Wine:

```sh
./astral-wine [program.exe]
```

## Test

```sh
gjs -m tests/wine-test.js   # command building + a real Wine run in a sandbox prefix
```

## Translations

```sh
./tools/update-pot.sh       # regenerate po/astral-wine.pot
./tools/compile-locale.sh   # compile po/*.po into locale/
```

Polish is currently shipped (`po/pl.po`).

## License

MIT - see [LICENSE](LICENSE).
