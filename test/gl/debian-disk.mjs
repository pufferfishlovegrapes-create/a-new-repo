#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The prepared data disk of the guest GL tests (unkernel-check.mjs): a data
// disk (.agents/data-disk.md) whose Debian upper layer has Mesa and the GL
// test programs installed, so that test runs download nothing. Made once:
// boots the Debian image on Node with the guest network (the SDK's direct
// backend), apt-installs the packages below as root, powers off cleanly and
// renames the image into place. Skipped when the image exists (delete it to
// make it again, e.g. after a new Debian image: the upper layer belongs to
// the image it was made on).
//
//   node test/gl/debian-disk.mjs [--cordial] [--out FILE] [--kernel unkernel.wasm] [--distro debian.erofs]
//
// Default out: $KW_BUILD/gl/debian-gl.img (vendor/build). The packages:
// surfaceless EGL (eglinfo, libEGL and libGLESv2 for kwgl-state), X11
// (Xvfb, glmark2 for GLES 2 and GL), KMS (kmscube, GBM), and Wayland
// EGL window-surface/subsurface smoke clients (Weston).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, statSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundledBoot, createImageFromKwsparse, createKernel, loadKernelModule } from "../../js/node.ts";

export const GL_PACKAGES = [
	"mesa-utils", "libegl-mesa0", "libgles2",
	"libgl1-mesa-dri", "libglx-mesa0", "xvfb", "xauth", "glmark2-es2-x11", "glmark2-x11",
	// virtio-gpu (KMS and GBM clients on /dev/dri): unkernel-check.mjs --drm
	"libgbm1", "kmscube", "glmark2-es2-drm", "libdrm-tests",
	// Wayland EGL window-surface and wl_subcompositor smoke tests.
	"weston", "wayland-utils",
];

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const build = process.env.KW_BUILD ? resolve(process.env.KW_BUILD) : join(root, "vendor/build");
const args = process.argv.slice(2);
const opt = (name, dflt) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : dflt;
};
const cordial = args.includes("--cordial");
const deb = "cordial_0.35.1-1_amd64.deb";
const sha = "5f56aa9f2d423fe5167e970376e7b5357427a266f30b5dab562d7e05928f54d0";
const box = "box64_0.4.3-3+dfsg-1_arm64.deb";
const boxSha = "136cf47a54345d180cdcdb61ac320717d50047d6c0d13ca5e3f6335cd7e1bdbf";
const out = resolve(opt("--out", join(build, cordial ? "gl/debian-cordial-box64-0.35.1.img" : "gl/debian-gl.img")));
const kernel = opt("--kernel");
const distro = resolve(opt("--distro", join(build, "distro/debian.erofs")));

if (existsSync(out)) {
	console.log(`${out} exists (${(statSync(out).blocks * 512 / 1048576).toFixed(0)} MiB used); delete it to make it again`);
	process.exit(0);
}
if (!existsSync(distro)) {
	console.error(`no ${distro} (kernel/build.sh distro debian)`);
	process.exit(2);
}
const packages = [];
async function stage(file, digest, url, local) {
	let bytes;
	if (local) bytes = readFileSync(local);
	else {
		const response = await fetch(url + file);
		if (!response.ok) throw new Error(file + ": HTTP " + response.status);
		bytes = Buffer.from(await response.arrayBuffer());
	}
	if (createHash("sha256").update(bytes).digest("hex") !== digest) throw new Error(file + ": SHA256 mismatch");
	console.log(file, digest);
	packages.push({ file, digest, bytes });
}
if (cordial) {
	await stage(deb, sha, "https://github.com/luohoa97/cordial/releases/download/v0.35.1/", process.env.CORDIAL_DEB);
	await stage(box, boxSha, "https://deb.debian.org/debian/pool/main/b/box64/", process.env.BOX64_DEB);
}
mkdirSync(dirname(out), { recursive: true });
const tmp = `${out}.tmp`;
rmSync(tmp, { force: true });
const t0 = performance.now();
const secs = () => ((performance.now() - t0) / 1000).toFixed(0);
const module = await loadKernelModule(resolve(kernel || join(build, "bundle/unkernel.wasm")));
const template = bundledBoot(module).datadisk ?? readFileSync(join(build, "disk/kwdata.kwsparse.gz"));
await createImageFromKwsparse(tmp, template);

const vm = await createKernel({
	kernel: module,
	distro,
	disks: [{ kind: "file", path: tmp }],
	net: { kind: "net", backend: { kind: "direct" }, hostLoopback: !!process.env.KW_TEST_APT_PROXY },
	memoryMiB: 1024,
});
let consoleTail = "";
const recordOutput = (b) => {
	consoleTail = (consoleTail + new TextDecoder().decode(b)).slice(-4096);
	process.stderr.write(b);
};
vm.onOutput(recordOutput);
// apt as the image's kw-apt-install does it: the image's package lists
// first, fetched again if a version is gone from the mirror.
const script = `set -e
${process.env.KW_TEST_APT_PROXY ? 'export http_proxy="$1"' : ''}
export DEBIAN_FRONTEND=noninteractive
${cordial ? `dpkg --add-architecture amd64
apt-get update -q --error-on=any
export BOX64_PREFER_EMULATED=1 BOX64_LOG=0 BOX64_NOBANNER=1
apt-get install -y -q --no-install-recommends /tmp/${box} </dev/null` : ""}
inst() { apt-get install -y -q --no-install-recommends ${cordial ? "/tmp/" + deb + " dbus-x11:arm64 libegl-mesa0:arm64 libgl1-mesa-dri:arm64 libegl-mesa0:amd64 libgl1-mesa-dri:amd64 fonts-dejavu-core" : GL_PACKAGES.join(" ")} </dev/null; }
inst || { apt-get update -q && inst; } || exit 1
apt-get clean
${cordial ? `
dpkg-query -W cordial:amd64 box64:arm64
/usr/bin/box64 --version
for c in cordial-shell cordial-run; do
	test "$(od -An -tu2 -j18 -N2 /usr/bin/$c | tr -d ' ')" = 62 || { echo "expected x86-64: $c"; exit 1; }
done
/usr/bin/box64 /usr/lib/x86_64-linux-gnu/glib-2.0/glib-compile-schemas /usr/share/glib-2.0/schemas
test -s /usr/share/glib-2.0/schemas/gschemas.compiled
rm /tmp/${deb} /tmp/${box}` : `for c in eglinfo glxinfo Xvfb xvfb-run glmark2-es2 glmark2 kmscube glmark2-es2-drm modetest wayland-info weston-simple-egl weston-subsurfaces; do command -v $c >/dev/null || { echo "missing: $c"; exit 1; }; done`}
ls /usr/lib/aarch64-linux-gnu/dri/ | grep -c . >/dev/null
sync`;
let code = 1;
try {
	for (const { file, digest, bytes } of packages) {
		const copy = await vm.exec("sh", ["-c", `cat > /tmp/${file} && echo '${digest}  /tmp/${file}' | sha256sum -c -`], { input: bytes, user: "root", timeout: 120_000 });
		if (copy.exitCode !== 0) throw new Error(copy.stdout + copy.stderr);
	}
	const r = await vm.exec("bash", ["-c", script, "install", process.env.KW_TEST_APT_PROXY || ""], { user: "root", timeout: 3 * 3600_000 });
	process.stdout.write(r.stdout);
	process.stderr.write(r.stderr);
	code = r.exitCode ?? 1;
	console.log(`[gl-disk] apt-get finished with ${code} after ${secs()} s`);
} catch (e) {
	console.error(`[gl-disk] ${e?.message ?? e}`);
}
// A clean shutdown: the base stops the overlay and syncs the data disk.
async function powerOff(guest) {
	guest.write("sudo poweroff\n");
	const res = await Promise.race([guest.exited, new Promise((r) => setTimeout(() => r(null), 120_000))]);
	if (!res) {
		console.error("[gl-disk] no power-off within 120 s");
		await guest.stop();
		code = 1;
	}
}
await powerOff(vm);
if (cordial && code === 0 && consoleTail.includes("kw-shutdown: /data is busy")) {
	// Package helpers can keep the overlay busy. Allow ext4 to replay the
	// journal on the temporary disk before exposing it to the browser.
	console.error("[gl-disk] verifying the overlay on a second, offline boot");
	consoleTail = "";
	const check = await createKernel({
		kernel: module, distro, disks: [{ kind: "file", path: tmp }], memoryMiB: 1024,
	});
	check.onOutput(recordOutput);
	try {
		const audit = await check.exec("sh", ["-ec", `
dpkg --audit > /tmp/pkg-audit
cat /tmp/pkg-audit
test ! -s /tmp/pkg-audit
dpkg-query -W cordial:amd64 box64:arm64
test -x /usr/bin/cordial-shell && test -x /usr/bin/box64 || exit 1
test -s /usr/share/glib-2.0/schemas/gschemas.compiled
sync`], { user: "root", timeout: 60000 });
		process.stdout.write(audit.stdout);
		process.stderr.write(audit.stderr);
		code = audit.exitCode ?? 1;
	} finally {
		await powerOff(check);
	}
}
if (cordial && !consoleTail.includes("kw-shutdown: /data is clean")) {
	console.error("[gl-disk] clean shutdown unconfirmed");
	code = 1;
}
if (code !== 0) {
	rmSync(tmp, { force: true });
	console.error(`[gl-disk] failed after ${secs()} s`);
	process.exit(1);
}
renameSync(tmp, out);
console.log(`[gl-disk] ${out}: ${(statSync(out).blocks * 512 / 1048576).toFixed(0)} MiB used (sparse, ${statSync(out).size / 1048576} MiB), made in ${secs()} s`);
process.exit(0);
