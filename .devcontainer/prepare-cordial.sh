#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 && typeof WebAssembly.Suspending === "function" ? 0 : 1)'; then
    echo "Cordial needs Node 24 or newer with WebAssembly JSPI. In Codespaces, rebuild with the branch devcontainer." >&2
    exit 1
fi
build=${KW_BUILD:-$PWD/vendor/build}
mkdir -p "$build"/{distro,bundle,gl}
exec 9>"$build/.cordial-prepare.lock"
flock 9
tmp=$(mktemp -d "$build/.cordial-prepare.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
release=https://github.com/pithings/unkernel/releases/download/v0.3.0-261202-b033dc7
download() {
    curl --fail --location --silent --show-error --retry 3 "$1" -o "$tmp/download"
    echo "$2  $tmp/download" | sha256sum --check
}
runtime_ready() {
    [[ -s dist/web.mjs && -s dist/virgl.mjs && -s dist/virgl.wasm && -s dist/_chunks/core.mjs ]]
}
if ! runtime_ready || [[ ! -s "$build/bundle/unkernel.wasm" ]]; then
    download "$release/unkernel.tgz" 8d080d9446794c444e5a86704781d23e7ce33638c795d2293338a728977a91c3
    tar xzf "$tmp/download" -C "$tmp"
    if ! runtime_ready; then
        mkdir -p dist
        cp -R "$tmp/package/dist/." dist/
    fi
    if [[ ! -s "$build/bundle/unkernel.wasm" ]]; then
        mv "$tmp/package/dist/unkernel.wasm" "$build/bundle/"
    fi
fi
if [[ ! -s "$build/distro/debian.erofs" ]]; then
    download "$release/debian.erofs" 3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450
    mv "$tmp/download" "$build/distro/debian.erofs"
fi
if [[ ! -s web/node_modules/wland/dist/headless.mjs || ! -s web/node_modules/wland/dist/client.mjs ]]; then
    download https://registry.npmjs.org/wland/-/wland-0.1.0-261125-0023837.tgz a95a2be4ab6b79e758554ffc07b63dd32884b86b6a9d9fdfca289e3309840cc0
    mkdir -p web/node_modules/wland
    tar xzf "$tmp/download" --strip-components=1 -C web/node_modules/wland
fi
if ! (cd wisp-server && node -e 'require("@mercuryworkshop/wisp-js/server")') 2>/dev/null; then
    npm_cmd=(npm)
    if ! command -v npm >/dev/null; then
        download https://registry.npmjs.org/npm/-/npm-11.6.2.tgz 585f95094ee5cb2788ee11d90f2a518a7c9ef6e083fa141d0b63ca3383675a20
        mkdir "$tmp/npm"
        tar xzf "$tmp/download" --strip-components=1 -C "$tmp/npm"
        npm_cmd=(node "$tmp/npm/bin/npm-cli.js")
    fi
    "${npm_cmd[@]}" install --prefix wisp-server --workspaces=false --omit=dev --no-package-lock
fi
translator=${CORDIAL_BOX64:-$build/gl/cordial-box64}
if [[ ! -s "$translator" ]]; then
    if [[ ${CODESPACES:-} == true ]] && ! command -v cmake >/dev/null; then
        sudo apt-get update && sudo apt-get install -y cmake
    fi
    TMPDIR="$tmp" test/gl/build-cordial-box64.sh --install-to "$tmp/box64"
    mkdir -p "$(dirname "$translator")"
    mv "$tmp/box64" "$translator"
fi
node test/gl/debian-disk.mjs --cordial --kernel "$build/bundle/unkernel.wasm"
