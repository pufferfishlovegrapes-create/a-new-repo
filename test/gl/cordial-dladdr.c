// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 web-luix-thing contributors
// Run as x86-64 under Box64. Cordial rejects imports without a defining DSO.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <string.h>

static int check(void *handle, const char *name, const char *soname)
{
	Dl_info info = {0};
	void *addr = dlsym(handle, name);
	if (!addr || !dladdr(addr, &info) || !info.dli_fname) {
		fprintf(stderr, "%s has no owner\n", name);
		return 1;
	}
	const char *slash = strrchr(info.dli_fname, '/');
	const char *file = slash ? slash + 1 : info.dli_fname;
	printf("%s => %s\n", name, file);
	return strcmp(file, soname) != 0;
}

int main(void)
{
	void *math = dlopen("libm.so.6", RTLD_NOW | RTLD_GLOBAL);
	void *libc = dlopen("libc.so.6", RTLD_NOW | RTLD_GLOBAL);
	if (!math || !libc)
		return 2;
	int errors = check(math, "ceilf", "libm.so.6");
	const char *objects[] = {
		"__pread_chk", "arc4random_buf", "pthread_mutexattr_init", "pthread_mutex_lock", "pthread_mutex_unlock",
		"environ", "stdin", "stdout", "stderr", NULL
	};
	for (int i = 0; objects[i]; ++i)
		errors += check(libc, objects[i], "libc.so.6");
	Dl_info unused;
	return errors || dladdr(&unused, &unused);
}
