#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 web-luix-thing contributors
set -euo pipefail
cd "$(dirname "$0")"
export CORDIAL_APK=${CORDIAL_APK:-$PWD/base.apk}
[[ -f "$CORDIAL_APK" ]] || { echo "Place your x86-64 compatible Roblox APK at $PWD/base.apk or set CORDIAL_APK." >&2; exit 1; }
export CORDIAL_BOX64=${CORDIAL_BOX64:-$PWD/vendor/build/gl/cordial-box64}
if [[ ! -f "$CORDIAL_BOX64" ]]; then
    mkdir -p "$(dirname "$CORDIAL_BOX64")"
    test/gl/build-cordial-box64.sh --install-to "$CORDIAL_BOX64"
fi
build_dir=${KW_BUILD:-$PWD/vendor/build}
if [[ ! -s "$build_dir/distro/debian.erofs" ]]; then
    echo "Building the Debian guest image for Cordial..."
    KW_DISTRO_FORMATS=erofs KW_DISTRO_OUT="$build_dir/distro" ./guest/build.sh distro debian
fi
if [[ -n "${CODESPACE_NAME:-}" ]]; then
    export CODEX_PREVIEW_HOST="$CODESPACE_NAME-8080.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
fi
exec node test/gl/unkernel-check.mjs --drm --cordial-play --cordial-net --no-build --interactive --port 8080
