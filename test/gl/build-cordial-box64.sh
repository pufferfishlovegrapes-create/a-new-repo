#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 web-luix-thing contributors
# Build a standalone ARM64 translator. Never install it on the host.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
build=$(mktemp -d "${TMPDIR:-/tmp}/kw-box64.XXXXXXXX")
echo "Box64 build directory $build" >&2
install_to=
if [[ ${1:-} == --install-to ]]; then install_to=$(realpath -m "$2"); shift 2; fi
cd "$build"
url=https://deb.debian.org/debian/pool/main/b/box64/box64_0.4.3-3+dfsg.orig.tar.xz
curl -fLsS --retry 3 "$url" -o source.tar.xz
echo 'f397c6062abec4157b98c38610b5136b5a6ab8bd5b423e4c8842c9b5cb36dc6d  source.tar.xz' | sha256sum -c -
mkdir src
tar -xf source.tar.xz -C src --strip-components=1
patch -d src -p1 --batch --forward < "$here/box64-dladdr.patch"
cc=${CC:-aarch64-linux-gnu-gcc}
cmake -S src -B out -G Ninja -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 \
    -DCMAKE_C_COMPILER="$cc" -DCMAKE_ASM_COMPILER="$cc" -DARM64=ON -DNOGIT=ON \
    -DHAVE_TRACE=OFF -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE="-O1 -DNDEBUG" "$@"
cmake --build out --target box64 -j "${JOBS:-2}"
if [[ -n "$install_to" ]]; then install -m 755 out/box64 "$install_to"; fi
echo "export CORDIAL_BOX64=$build/out/box64"
