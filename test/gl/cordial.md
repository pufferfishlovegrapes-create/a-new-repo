<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<!-- Copyright (C) 2026 web-luix-thing contributors -->

# x86-64 Cordial through Box64 on Unkernel

## Result on 2026-12-21

![Actual Roblox landing page in Chromium](cordial-evidence/roblox-landing.png)

**Milestones A–D demonstrated on the release bundle.** The x86-64
Roblox app displayed its signed-out landing page through the patched
Box64 translator, Cordial and wland. Frostbite is Cordial's alternate
branding (crates/cordial-shell/src/branding.rs). E is partial and F is
unverified. Do not interpret the landing screen as a playable session.

The network-enabled run used the patched translator described below,
the same APK, 2 GiB guest RAM and Chromium SwiftShader. The initial
600-second run ended at Startup without any GPU images. In a new
1200-second run the outer window appeared 198,932 ms after launch.
At 827.7 seconds after page start the progress log recorded two GPU
images and pixels in the subsurface. The engine reached APP_READY Landing.
The harness recorded 251 distinct EGL swap traces and 251/251 GPU
resolutions, zero null resolutions and zero compositor errors. The median
image resolution including diagnostic CPU copy took 100.4 ms. About 0.65
swaps per second over 383.7 seconds is far below interactive speed.
This is a diagnostic capture rate, not an estimate of gameplay FPS.
The timeout ended the run (124). No game audio was detected. The separate
PCM control passed. Input was tested on the launcher only.

Node fetched the official settings using NODE_USE_ENV_PROXY=1 and
NODE_USE_SYSTEM_CA=1 in this environment. Cordial used the document
from its guest cache. Direct Wisp connections to Roblox services failed,
including asset delivery and APIs. The host also failed a direct HTTPS
check. A deployment needs working outbound connectivity for Wisp,
including UDP for gameplay. Test this before attempting account use.
No login, account creation or game join was attempted.

## Scope and safety

These tests run offline by default. The [upstream warning](https://github.com/luohoa97/cordial/tree/v0.35.1#readme)
says third-party clients are unsupported and account bans occur in waves,
including false positives. Keep valuable accounts out of this environment.
No credentials, APK, game binaries or account workarounds are shipped.
Use only a legitimately obtained Android build with x86_64 libraries.
Do not enter credentials or publish the logs. The guest has no stable
profile between runs. The local harness binds to IPv4 loopback only.

## Reproduce

Start at the repository root on test/cordial-unkernel. Use Node 24 with JSPI,
the existing kernel bundle and matching Debian image, pnpm's locked workspace
dependencies (including web's wland), the built SDK with VirGL, and Chromium.
Check vendor/build/bundle/unkernel.wasm and vendor/build/distro/debian.erofs
before building. On a fresh source checkout, setup.sh builds kwemu with the
JIT, then kernel/build.sh all. The Debian target alone is
`kernel/build.sh distro debian`. Run `pnpm install --frozen-lockfile` and
`pnpm build` if the JS workspace isn't built.

```bash
set -eo pipefail
runs=$(mktemp -d)
echo "$runs"
export CHROMIUM=chromium
node test/gl/debian-disk.mjs --cordial 2>&1 | tee "$runs/install.log"
node test/gl/unkernel-check.mjs --drm --cordial --no-build --out "$runs/launcher"
```

For a browser you can interact with, add --interactive. Open the printed
loopback URL on the machine running Node. Stop the server with Ctrl+C.
The interactive page uses wland's browser client and normal input routing.
It sends ImageBitmaps directly to the compositor and includes an audio
button. It does not run the automatic input sequence or record screenshots.
The following commands start separate sessions.

```bash
node test/gl/unkernel-check.mjs --drm --cordial --no-build --interactive
node test/gl/unkernel-check.mjs --drm --cordial-probe --no-build --out "$runs/gles"
```

The probe runs the real cordial-run --gl-probe with EGL_PLATFORM=surfaceless.
This isolates context creation and readback from the window system. After
the readback the runner tries to load the engine from an intentionally
empty directory. Expect a missing libroblox.so at that point.

To opt into networking add --cordial-net. The local Node process attaches
the workspace Wisp server dependency to /wisp/ on the loopback listener.
It checks Host and Origin, denies private and loopback destinations via
the Wisp options and requires a guest default route. This carries network
traffic only. No remote machine renders the application. Keep it off for
reproducible offline diagnostics. Network access can trigger upstream
updates and does not establish that a Roblox session is safe or supported.
With --cordial-play it also retrieves the official GoogleAndroidApp.zst
document over HTTPS and seeds Cordial's enginesettings.json cache in the
temporary guest. The harness decompresses it if needed and preserves the
document bytes. It applies no flag overrides. Compare the host SHA-256
with settings.txt in the run directory. Restart the server for a fresh
document. The public settings cache cannot provide general network access.

Run the independent display diagnostic even if the launcher fails.

```bash
node test/gl/unkernel-check.mjs --drm --wayland-only --no-build --out "$runs/weston"
```

The existing --drm --wayland mode continues into the full DRM tests.
The focused variants skip compilation of unrelated Zig probes. Use a fresh
output directory per run. The runner writes result.json, console.log,
chromium.log, page.log and PNG captures when windows produce pixels.
Look under wayland in the JSON for exit codes, client logs, samples,
relay errors and GPU counts. Code 124 means the observation timeout fired.
Inspect the screenshot for error dialogs even on a pass.

The dedicated gl/debian-cordial-box64-0.35.1.img sparse ext4 upper layer starts
from the bundle's kwdata template. The EROFS base and other overlays stay
intact. The installer verifies the AMD64 release digest on both sides of
vm.exec, installs the local deb through apt, checks dpkg and both ELF machine IDs, and only
publishes the image after clean shutdown. CORDIAL_DEB can point to a
previously downloaded copy. Use KW_TEST_APT_PROXY only with a trusted
installation guest and a local apt proxy (e.g. http://10.0.2.2:18329).
This enables guest access to host loopback during provisioning only.
Apt uses the image indexes with a signed mirror refresh on failure, so
transitive package versions can change. Preserve the installation log.
Existing images are reused. Move the corresponding test image aside after
changing base versions. The browser uses a temporary disk overlay.

## Android launch test

The command uses Cordial's CORDIAL_APK override in cordial-shell/src/install.rs.
The harness makes the APK available through a read-only guest mount at
/mnt/cordial/base.apk. Cordial checks the signer and extracts the native library.
The shell starts the x86-64 runner via --play. Diagnostic runs record the
process output, bounded session log tails, observed surface counts and GPU
resolutions. The 1200-second cutoff is an observation limit. Check the log
even if the shell exits zero. An engine load failure can return that code.
A game surface test additionally requires LOADED, a timed EGL swap, pixels
in a child surface and a GPU resolution. It cannot certify gameplay.

```bash
export CORDIAL_APK=/absolute/path/to/compatible.apk
node test/gl/unkernel-check.mjs --drm --cordial-play --no-build --out "$runs/engine"
```

### Downstream Box64 experiment

For the patched run use a trixie-compatible ARM64 sysroot, GCC 14 cross
compiler, CMake, Ninja, Python 3, curl, xz and patch. The helper builds the
Debian source tarball for Box64 0.4.3 (e2345d7), verifying its SHA-256.
It prints an export command for CORDIAL_BOX64. Use the resulting path
for the following runs. The translator replaces /usr/bin/box64 only in
the temporary guest overlay, after checking the ARM64 ELF header on the
host and verifying the binary digest inside the guest. Unset CORDIAL_BOX64
to return to the Debian package. No host binfmt changes are involved.

```bash
test/gl/build-cordial-box64.sh
# Run the export printed by the build.
# Set CC_X64 to a Linux x86-64 cross compiler if the host cc targets another CPU.
node test/gl/cordial-dladdr.mjs
node test/gl/unkernel-check.mjs --drm --cordial-play --no-build --out "$runs/patched"
node test/gl/unkernel-check.mjs --drm --cordial-play --cordial-net --no-build --out "$runs/online"
node test/gl/unkernel-check.mjs --drm --cordial-play --cordial-net --no-build --interactive --port 8080
```

Cordial's HostLib::defines in crates/cordial-runtime/src/symtab.rs checks
dladdr after dlsym. A dependency can export the requested symbol, so the
defining object matters. In stock Box64, wrapped native functions have
guest bridge addresses outside the emulated ELF mappings searched by
FindSymbolName. The downstream patch makes ordinary dladdr look for an
allocated entry in each wrapped library's bridge when ELF lookup misses.
It reports the owning wrapper and uses the first bridge page as the base.
For legacy pthread, dl and rt wrappers, the native loader identifies
symbols now provided by glibc. Exact-address data exports use the native
symbol and Box64's per-library data declarations. In particular Box64
implements the guest environment pointer with my_environ. The returned
base is a bridge or native mapping and should not be used to parse a
guest ELF header.
It leaves dladdr1 extra-info queries alone. The patch also
adds the missing libc declaration for arc4random_buf, available since
glibc 2.36, so the guest uses libc's implementation. The build also skips copying
a prebuilt bash executable omitted from the Debian source archive.
This is an AI-assisted downstream experiment, with no Box64 upstream PR.

## CPU translation

The target is browser → Unkernel → Debian AArch64 → Box64 → x86-64
Cordial → x86_64 Android payload. Box64 translates x86-64 user code
into AArch64 instructions which kwemu executes. The kernel stays ARM64.
The installer enables Debian multiarch and installs box64:arm64 plus
cordial:amd64 and its dependencies. The release file is
`cordial_0.35.1-1_amd64.deb`, SHA-256
`5f56aa9f2d423fe5167e970376e7b5357427a266f30b5dab562d7e05928f54d0`.
The test explicitly invokes `/usr/bin/box64 /usr/bin/cordial-shell` with
BOX64_LOG=1. Subsequent x86-64 execs can use the existing kw-binfmt
handler. Guest uname, dpkg, Box64 version and ELF e_machine 62 are
checked before launch. The timeout is 120 seconds. Earlier ARM64
results below only establish a baseline.

### Box64 test results

![Cordial AMD64 on the browser canvas](cordial-evidence/cordial-box64.png)

On 2026-12-18 the initial Debian Box64 0.3.4 run failed with exit 255
during GTK relocation. The default wrappers lacked GLib, Wayland and
libepoxy symbols. BOX64_PREFER_EMULATED=1 resolved the GTK wrapper
mismatch but left missing libc symbols including __isoc23_vfscanf in
libblkid. The first disk also had aborted package helpers and required
ext4 journal recovery. A copy booted, passed dpkg --audit, then received
Box64 0.4.3 and a rebuilt GLib schema cache and shut down cleanly.

The installer now pins only the Box64 package from Debian sid, without
enabling sid as an apt source. Its SHA-256, checked against the signed
Debian index, is
`136cf47a54345d180cdcdb61ac320717d50047d6c0d13ca5e3f6335cd7e1bdbf`.
BOX64_DEB optionally points to box64_0.4.3-3+dfsg-1_arm64.deb.
Use BOX64_PREFER_EMULATED=1 for both package helpers and the launcher.

The repaired disk produced a mapped window after 37,306 ms with Tab
and pointer motion delivered. The run ended at the 120-second timeout.
It used one shared-memory open and zero GPU resolutions. GdkPixbuf
reported stale loader cache data from the failed package helpers.
The trace identified the translation path directly.

```text
box64  0.4.3-3+dfsg-1
cordial:amd64  0.35.1-1
[BOX64] Dynarec for ARM64, with extension: ASIMD AES CRC32 PMULL ATOMICS SHA1 SHA2
[BOX64] Looking for /usr/bin/cordial-shell
[BOX64] Using emulated /lib/x86_64-linux-gnu/libgtk-4.so.1
```

### Fresh installation verification

A separate clean build took 370 s and used 1,240 MiB of the 4 GiB
overlay. When the first shutdown reports a busy data disk, the builder
now reboots it offline, checks dpkg --audit and the schema cache, and
requires a clean shutdown before publishing it. That recovery passed.
Six installation-time Box64 PLT resolution errors involving libstdc++
(error_category destructor and ostream flush) remain unresolved.
A successful package audit cannot verify those runtime calls.

The screenshot above is from this fresh run. The first sampled canvas
arrived after 37,080 ms. The trace confirmed the ARM64 dynarec loading
the x86-64 shell, one shared-memory open, Tab and pointer motion, zero
GPU resolves, and no wland errors. The GdkPixbuf cache warning was gone.
Weak ZSTD tracing symbols, Adwaita theme and accessibility bus warnings
remained. The timeout stopped the launcher as intended. These results
cover the chooser only. The separate runner experiments follow below.

### Interactive browser and runner results, 2026-12-19

![Browser input opened the Cordial menu](cordial-evidence/interactive-menu.png)

The standard Box64 package displayed the chooser in Chromium using the
interactive page. A browser mouse click opened the GTK menu. The wland
commit counter changed from 2 to 4. This screenshot shows that menu.
The probe initially faulted in the XCB path. The surfaceless probe read
back [33, 66, 99, ff] on Mesa 25.0.7 VirGL GLES 3.0. The patched probe
also read that pixel with a Wisp-backed guest default route on eth0.
The server accepted a same-origin socket upgrade (101), rejected a foreign
origin and a wrong path (403), and was stopped. External connectivity,
game UDP and real input latency were not measured.

The supplied test payload was the universal 2.749.1427 APK from
[APKCombo](https://apkcombo.com/roblox/com.roblox.client/old-versions/2.749.1427/),
SHA-256 `265e1737489b9beea0ef26194c4275df9cfbbbb4c340c551fd73573055828013`.
Cordial accepted it, extracted 605 assets and started cordial-run. The
runtime reported the Wayland display backend and selected GLES3. With
audio on auto the PipeWire context failed and the runner chose ALSA.
The launch test now requests CORDIAL_AUDIO_HOST=oss for /dev/dsp. The
runner confirmed OSS selection. No game sound has been demonstrated.

| Box64 test | Evidence |
|---|---|
| Stock 0.4.3 | 596 engine imports, nine unresolved required symbols, missing virtual libm.so. The shell returned zero on failure. |
| Bridge lookup | 67 host math symbols, 289 host libc entries, no unresolved required symbols. Four weak imports remained. The runner called mutex placeholders and crashed in initialization. |
| Merged glibc lookup | 320 host libc entries. No mutex placeholder calls. SIGSEGV at the same guest location with both dynamic compilation and interpretation of the mapped engine range. |
| Wrapped data lookup | The engine loaded, reached JNI and registered GameActivity. The first run used two placeholders for arc4random_buf and pthread_mutexattr_init. |
| libc declaration and native pthread lookup | The standalone x86-64 check failed on all ten symbols with stock Box64. It passed all ten on the patched translator. There were zero calls to placeholders before the offline abort. |

The ten-symbol check boots an unmodified, memory-backed Debian guest
without an APK. It also checks that an address on the stack has no DSO.
Cordial's generated placeholder index 192 corresponds to environ in
crates/cordial-runtime/build.rs and docs/analysis/undefined-symbols.tsv.
A placeholder function at a data import can turn code bytes into a
pointer. The engine passed that fault after the data fix.

### Engine startup evidence

![Offline runtime with an empty game area](cordial-evidence/offline-runtime.png)

The offline control with all fixes used the ARM64 translator with SHA-256
`a86618c7d5670c323afb816f8ed7dc62781f351d65ed41f083a959da70c6c463`.
The build embeds a timestamp, so rebuild digests vary. The Bionic
linker loaded the library in 73 s. Cordial read engine version 2.749.0.1427.
The first sampled GTK window appeared 247,522 ms after the launch command
under concurrent testing. The shell returned 0. There were no child
buffers with pixels, GPU resolves, swaps or non-silent game audio.
The SDK did receive the separate OSS tone. The unmodified engine stopped
before creating its scheduler.

```text
symbol table: 179 cordial, 486 host, 52 stub, 717 total across 13 libraries
LOADED in 73s
JNI_OnLoad returned 0x10006 = JNI 1.6
D/GameActivity             GameActivity_register
[android] wayland: canvas 1184x578 at (61,101) as a subsurface of the libadwaita window
RBXCRASH: FatalRuntimeError (Can't initialize the TaskScheduler before flags have been loaded)
=== no stubs were called ===
```

## How the application runs

Source references below are relative to [Cordial v0.35.1](https://github.com/luohoa97/cordial/tree/v0.35.1).
The justfile selects x86_64 or arm64-v8a. packaging/deb/build-deb.sh builds
the native release. The package installs cordial as a symlink to cordial-shell.
crates/cordial-shell/src/host_window.rs constructs an AdwWindow with a
toolbar and content slot. install.rs resolves the Android installation and
libroblox.so. launch.rs spawns cordial-run with the selected runtime,
activity and session options. The shell and engine use the same window
design. Launching the chooser exercises only the first process.

The runtime uses a Bionic linker and maps Android imports to implementations
in crates/cordial-runtime/src/symtab.rs, bionic/ and android/. See also
native/jni_shim.cpp, android_classes.cpp and game_activity.cpp for the
Java environment, framework methods and activity lifecycle behind JNI_OnLoad.
This path replaces selected Android APIs in user space. No dependency on
booting ART, a Binder service manager or SurfaceFlinger was identified here.
Unimplemented methods and changing APK imports remain risks. The separate
guest_link.rs translator for a Quest ARM64 build on x86 is outside this path.

## Display and device paths

The browser SDK starts the Wasm Linux kernel with the base initramfs.
The kernel runs AArch64 user code via src/a64 and src/emu (interpreter,
decoded blocks and Wasm JIT, include/kw_emu.h). guest/distro/debian/build.sh
prepares the root and wlandr. The guest wrapper in
guest/base/rootfs/usr/lib/kw/bin/wland starts that relay, sets the session
environment and exposes a local Wayland socket. The relay links to the
browser over vsock port 1023. wland's core/src/compositor.zig tracks
connections, surface roles, commits and input. GTK owns the xdg toplevel.
android/wayland.rs creates the game subsurface and wl_egl_window.
android/window.rs translates the Android native window for EGL.

* Shared memory uses exported kwshm IDs, vm.shm.openId and either in-place
  views or reads. This suffices for the Cairo launcher probe.
* For GLES, Mesa virgl submits DRM commands via renderD128, virtio-gpu and
  the browser VirglGpuBackend to patched virglrenderer Wasm on WebGL2.
  The relay advertises linux-dmabuf conditionally and passes virtio resource
  references. web/src/wayland/buffers.ts resolves these with vm.gl.gpu.image.
  The regular page can keep ImageBitmaps on the GPU. The diagnostic copies
  pixels to inspect checksums and composites a wland screenshot onto a real
  page canvas. This is expensive and measures neither scanout nor game FPS.
* graphics.rs describes automatic Vulkan selection and the supported
  CORDIAL_GRAPHICS=gles path. The test requests GLES for the game separately
  from GSK_RENDERER=cairo for GTK. kwvk is a separate Vulkan ICD and WebGPU
  renderer with external Wayland buffers. It requires its own integration
  and feature checks. The focused runner does not enable it.
* Wayland keyboard and pointer events pass through XKB and android/input.rs.
  Relative pointer, constraints and text input need protocol negotiation.
  A synthetic KeyA in Weston or Tab in the launcher goes through wland and requires a matching client-side
  key-down trace. This probes delivery, not physical input latency.
* native/aaudio.cpp and opensles.cpp implement Android audio paths. See
  pipewire_backend.cpp, pulse_backend.cpp and alsa_backend.cpp. Prefer
  testing direct ALSA playback with kwsnd (js/core/sound.ts) and the
  Web Audio worklet (js/web/audio.ts) before adding a session daemon.
  A sound sink alone does not demonstrate audible samples.

## Compatibility matrix

Status refers to the specific path in each row. Partial support includes
features present in source but unproven with the Android engine.

| Requirement | Cordial needs | Unkernel evidence | Status |
|---|---|---|---|
| CPU ABI | Linux amd64 and x86_64 payload | AArch64 Debian runs Box64, which wraps selected libraries and emulates others. | Partial |
| Android framework | Bionic, JNI, activity, assets, native window | Cordial supplies the shims. The APK is mounted separately. The runtime enumerated 596 imports and reached GameActivity. | Partial |
| Kernel | ELF mappings, executable protections, pthreads, signals, shared FDs, sockets | Linux user ABI with kwemu. See runtime bionic/pthread.rs and signal.rs. Mapping and JNI reached. Signal handling needs further validation. | Partial |
| GTK4 and libadwaita | Cargo features GTK 4.12 and Adw 1.5, WebKitGTK 6 in release package | Trixie GTK 4.18.6 and Adw 1.7.6 via apt. WebKit views need separate testing. | Partial |
| Wayland | Shared GTK display, xdg-shell, synchronized child surfaces | wlandr and browser compositor. X11 is a fallback, unnecessary for this test. | Partial |
| EGL and GLES | Window config and GLES3 shaders | VirGL targets GLES 3.0 / GLSL ES 3.00 and desktop GL 2.1 compatibility. See .agents/gl.md and gl/patches/virglrenderer. Exact engine extensions unknown. | Partial |
| Higher GL | Possible future engine requirements | Desktop GL 3.3 core, texture buffers and compute shaders exceed this VirGL path. | Not supported |
| Vulkan | Automatic preference, optional with GLES | kwvk advertises a Vulkan 1.2 subset over WebGPU. Game feature and shader coverage untested. | Partial |
| Audio | AAudio / OpenSL ES to host backend | kwsnd playback and Web Audio available. Runner selected OSS. The separate tone reached the browser PCM sink. | Partial |
| Keyboard and mouse | XKB, pointer motion, capture and IME | wland seat and input methods. Game capture and IME unverified. | Partial |
| Controllers | Joystick device and Android gamepad registration | android/gamepad.rs disables this by default due to unknown gamepadType ordinals. | Not supported by default |
| Storage | Writable home, config and APK assets | Read-only Debian plus 4 GiB sparse overlay. Browser test changes are ephemeral. APK space unmeasured. | Partial |
| Networking | HTTPS and gameplay traffic | Node direct backend for apt. Opt-in local Wisp and default route tested. No game traffic verified. | Partial |
| Roblox session | Supplied Android client and platform services | Signed-out landing page rendered. No login attempted. | Not yet investigated beyond startup |

## Test provenance

2026-12-18, fork base 548e85c. The cloud workspace did not contain the
prepared Codespace or patched linker. The run used upstream release
v0.3.0-261202-b033dc7 (unkernel.wasm, debian.erofs and unkernel.tgz,
all verified against the GitHub release SHA-256 values) with this fork's
Node disk builder and browser test files. This does not certify a fresh
build of the fork. Browser and relay wland versions were 0.1.0-261125-0023837.
Cordial v0.35.1 corresponds to e18f90f5042e1b08f83a6a889f2f8ab589e8c60c.
The published cordial_0.35.1-1_arm64.deb digest is
`b96fe56f38f3a8c57d30e9462a6ff863245d7b9139758069400fe54f86dfad75`.
A wrong-file control failed SHA-256 validation. An empty-overlay control
booted the browser guest and failed with a missing /usr/bin/cordial as expected.

### Browser measurements

Chromium 156, headless ANGLE SwiftShader, inline VM, 1 GiB RAM. The two
30-second Weston runs both returned 124 by design. wayland-info confirmed
wl_compositor, wl_subcompositor, xdg_wm_base, wl_shm, wl_seat,
zwp_linux_dmabuf_v1, text-input-v3, relative-pointer, pointer constraints,
viewporter, fractional scale and wp_presentation. Advertisement alone
does not establish each protocol's semantics.

| Client | First sampled canvas after exec | Distinct canvas hashes / samples | Resolved virtual GPU images | Median diagnostic composite and readback |
|---|---:|---:|---:|---:|
| [simple-egl](cordial-evidence/simple-egl.png) | 7,523 ms | 98 / 151 | 751 / 751 | 14.1 ms |
| [subsurfaces](cordial-evidence/subsurfaces.png) | 4,349 ms | 153 / 156 | 730 / 730 | 15.7 ms |

The first client logged KeyA down. The second had two child surfaces with
pixels. Across both, median resource resolution including the diagnostic
bitmap copy was 3.1 ms. No null GPU resolutions or wland errors were
recorded. This establishes milestone A on a software WebGL2 backend.
Sampling is throttled, commits may be dropped or repeated, and GPU images
can belong to separate surfaces. No sustained FPS, physical presentation
time or input-to-photon latency is inferred.

For the ARM64 baseline the first direct apt run met ECONNREFUSED. A temporary host relay fetched
Debian packages over HTTPS. Four stale package URLs returned 404 before
apt refreshed the signed indexes and retried successfully. The dedicated
disk took 466 seconds to prepare and occupied 877 MiB. dpkg reported
cordial 0.35.1-1 and ldd found no missing dependencies in the launcher
or runner. The Weston disk was separate (392 seconds, 636 MiB).

### Native ARM64 launcher baseline

![Cordial on the browser canvas](cordial-evidence/cordial.png)

The initial 90-second Chromium observation returned 124 with one mapped
window, app ID io.github.luohoa97.Cordial, title Cordial 0.35.1 (e18f90f).
The first sampled canvas arrived 9,472 ms after the launch request. The
median diagnostic composite and readback took 13.9 ms over 559 samples.
One shared-memory open, zero GPU resolves and no wland errors were
observed. Tab reached the guest client. Relevant log excerpts follow.

```text
Setting up cordial (0.35.1-1) ...
cordial	0.35.1-1
[gl-disk] apt-get finished with 0 after 466 s
kw-shutdown: /data is clean (read-only under the overlay root)
kwsnd: unkernel host audio, 48000 Hz preferred
wl_keyboard#25.key(9, 12596, 15, 1)
wl_keyboard#25.key(10, 12596, 15, 0)
[update] treating the connection as metered: no system bus, so org.freedesktop.NetworkManager could not be asked: I/O error: No such file or directory (os error 2)
```

Other nonfatal messages concerned the accessibility bus and the unsupported
GTK dark-theme preference under Adwaita. The offline launcher doesn't
require a system NetworkManager service. The gtk_renderer.rs rationale for
Cairo is relevant here because a fallback GTK GL renderer can interfere
with the engine's GLES subsurface. Keep the Cairo UI and test an actual
x86-64 engine surface before changing the renderer or the kernel.

The ARM64 repeat test used a 45-second observation and added pointer motion
and a separate sound probe. The repeat run painted in 10,077 ms.
The client's Wayland trace recorded Tab and wl_pointer#17.motion.
The launcher produced no detected non-silent audio. After it exited, a
440 Hz test tone written to /dev/dsp returned 0 and reached the browser
sink as non-silent PCM. The sink held 0.51325 s pending a gesture and
had no active AudioContext. Audible playback remains unverified.

### Change inventory

* debian-disk.mjs adds pinned installation and dependency checks on a separate disk.
* unkernel-check.mjs selects a focused run and judges client and input results.
* drm-page.js exercises the relay, canvas, resource resolution, input and sound sink.
* drm.html styles the opt-in interactive display.
* build-cordial-box64.sh and box64-dladdr.patch build the guest translator variant.
* cordial-dladdr.c and cordial-dladdr.mjs test the x86-64 loader contract inside Unkernel.
* cordial.md and cordial-evidence/ record the investigation and browser captures.

No kernel, emulator, base image or production frontend changes were needed for
the launcher. The tests do not add a permanent interactive launcher to the page.

### Online gameplay and Chrome hardware tests

Current Cordial modes require branded Google Chrome and hardware WebGL2.
Use --browser /path/to/google-chrome if the executable is outside PATH.
For --interactive open the emitted URL in Chrome with graphics acceleration
enabled. The page records the unmasked renderer before boot. The documented
SwiftShader measurements above are historical. The Cloud host has no
/dev/dri device or Google Chrome executable for hardware validation.

The game10 trace shows a successful Wisp handshake followed by refused
outbound TCP connections to Roblox APIs. A public users.roblox.com request
returned HTTP 200 via the configured HTTPS proxy and failed to connect
directly from the same host. Wisp opens direct sockets on the Node host.
Changing Chrome's graphics backend leaves those sockets on the same route.
An online deployment needs outbound TCP and a working bidirectional UDP
path from its Wisp service. Game-server UDP remains unmeasured here.
