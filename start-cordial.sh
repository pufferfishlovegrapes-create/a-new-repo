#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 web-luix-thing contributors
set -euo pipefail
cd "$(dirname "$0")"
if [[ -z ${CORDIAL_APK:-} && -f base.apk ]]; then export CORDIAL_APK="$PWD/base.apk"; fi
export CORDIAL_BOX64=${CORDIAL_BOX64:-${KW_BUILD:-$PWD/vendor/build}/gl/cordial-box64}
bash .devcontainer/prepare-cordial.sh
port=${PORT:-8080}
if [[ -n "${CODESPACE_NAME:-}" ]]; then
    export CODEX_PREVIEW_HOST="$CODESPACE_NAME-$port.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
fi
exec node test/gl/unkernel-check.mjs --drm --cordial-play --cordial-net --no-build --interactive --port "$port"
