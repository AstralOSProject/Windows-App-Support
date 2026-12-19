#!/bin/sh
# Compile every po/<lang>.po into locale/<lang>/LC_MESSAGES/astral-wine.mo.
set -eu
app_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
for po in "$app_dir"/po/*.po; do
	[ -f "$po" ] || continue
	lang=$(basename "$po" .po)
	install -d "$app_dir/locale/$lang/LC_MESSAGES"
	msgfmt -c -o "$app_dir/locale/$lang/LC_MESSAGES/astral-wine.mo" "$po"
	echo "Compiled $lang"
done
