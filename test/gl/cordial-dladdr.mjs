#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 web-luix-thing contributors
// A fast regression check using the Debian base alone. No APK or display.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createKernel, loadKernelModule } from "../../js/node.ts";

const build = resolve(process.env.KW_BUILD || join(import.meta.dirname, "../../vendor/build"));
const box = process.env.CORDIAL_BOX64;
if (!box) throw new Error("Set CORDIAL_BOX64 to the ARM64 executable to test");
const tmp = mkdtempSync(join(tmpdir(), "kw-cordial-"));
try {
	const binary = join(tmp, "check");
	execFileSync(process.env.CC_X64 || "cc", ["-O2", join(import.meta.dirname, "cordial-dladdr.c"), "-ldl", "-o", binary]);
	const probe = readFileSync(binary);
	if (probe.readUInt16LE(18) !== 62) throw new Error("Use an x86-64 Linux compiler for CC_X64");
	const kernel = await loadKernelModule(join(build, "bundle/unkernel.wasm"));
	const vm = await createKernel({ kernel, distro: join(build, "distro/debian.erofs"), memoryMiB: 512 });
	try {
		for (const [file, input] of [["box64", readFileSync(box)], ["check", probe]]) {
			const r = await vm.exec("sh", ["-ec", `cat > /tmp/${file} && chmod 755 /tmp/${file}`], { input, user: "root", timeout: 90000 });
			if (r.exitCode !== 0) throw new Error(r.stderr || "failed to stage " + file);
		}
		const r = await vm.exec("/tmp/box64", ["/tmp/check"], { user: "user", timeout: 90000 });
		process.stdout.write(r.stdout);
		process.stderr.write(r.stderr);
		process.exitCode = r.exitCode ?? 1;
	} finally {
		await vm.stop();
	}
} finally {
	rmSync(tmp, { recursive: true, force: true });
}
