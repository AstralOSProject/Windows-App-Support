#!/bin/sh
# Regenerate po/astral-wine.pot from the sources.
set -eu
app_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$app_dir"
# shellcheck disable=SC2046
xgettext \
	--language=JavaScript \
	--from-code=UTF-8 \
	--package-name=astral-wine \
	--keyword=_ \
	--keyword=_f \
	--output=po/astral-wine.pot \
	$(cat po/POTFILES.in)
echo "Updated po/astral-wine.pot"
