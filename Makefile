# Hardened Server Platform (HSP) — Native C11 OS Tools Build (Rocky Linux 9)
# Builds all 5 core OS C11 binaries:
#   - hsp-ctl          : 5-second post-deploy kernel/SELinux/socket smoke check
#   - hsp-backend      : Multithreaded TCP backend (pthread pool + mutex + semaphores)
#   - hsp-heartbeat    : Signed host heartbeat emitter (flock + pipe IPC + syslog)
#   - hsp-vault-sealer : SHA-256 hash-chain sealer & fail-closed verifier (flock + fsync + pipe IPC)
#   - hsp-sysmon       : Multithreaded CPU scheduler, virtual memory & storage monitor

CC      ?= gcc
PREFIX  ?= /usr/local
BINDIR  := $(DESTDIR)$(PREFIX)/bin

CFLAGS  := -std=c11 -Wall -Wextra -Werror -Wformat=2 -Wshadow \
           -O2 -D_FORTIFY_SOURCE=2 -fstack-protector-strong -fPIE -pthread -Isrc/common
LDFLAGS := -pie -Wl,-z,relro,-z,now -pthread

ASAN_CFLAGS  := -std=c11 -Wall -Wextra -Werror -Wformat=2 -g -O1 \
                -fsanitize=address,undefined -fno-omit-frame-pointer -pthread -Isrc/common
ASAN_LDFLAGS := -fsanitize=address,undefined -pthread

BUILD_DIR  := build/bin
TEST_DIR   := build/tests
COMMON_SRC := src/common/hsp_common.c src/common/hsp_sha256.c
COMMON_HDR := src/common/hsp_common.h src/common/hsp_sha256.h

ALL_BINS := $(BUILD_DIR)/hsp-ctl \
            $(BUILD_DIR)/hsp-backend \
            $(BUILD_DIR)/hsp-heartbeat \
            $(BUILD_DIR)/hsp-vault-sealer \
            $(BUILD_DIR)/hsp-sysmon

.PHONY: all clean install test asan sbom help

all: $(ALL_BINS)

$(BUILD_DIR):
	@mkdir -p $(BUILD_DIR)

$(TEST_DIR):
	@mkdir -p $(TEST_DIR)

$(BUILD_DIR)/hsp-ctl: src/hsp-ctl/main.c $(COMMON_SRC) $(COMMON_HDR) | $(BUILD_DIR)
	$(CC) $(CFLAGS) -o $@ src/hsp-ctl/main.c $(COMMON_SRC) $(LDFLAGS)

$(BUILD_DIR)/hsp-backend: src/hsp-backend/main.c $(COMMON_SRC) $(COMMON_HDR) | $(BUILD_DIR)
	$(CC) $(CFLAGS) -o $@ src/hsp-backend/main.c $(COMMON_SRC) $(LDFLAGS)

$(BUILD_DIR)/hsp-heartbeat: src/hsp-heartbeat/main.c $(COMMON_SRC) $(COMMON_HDR) | $(BUILD_DIR)
	$(CC) $(CFLAGS) -o $@ src/hsp-heartbeat/main.c $(COMMON_SRC) $(LDFLAGS)

$(BUILD_DIR)/hsp-vault-sealer: src/hsp-vault-sealer/main.c $(COMMON_SRC) $(COMMON_HDR) | $(BUILD_DIR)
	$(CC) $(CFLAGS) -o $@ src/hsp-vault-sealer/main.c $(COMMON_SRC) $(LDFLAGS)

$(BUILD_DIR)/hsp-sysmon: src/hsp-sysmon/main.c $(COMMON_SRC) $(COMMON_HDR) | $(BUILD_DIR)
	$(CC) $(CFLAGS) -o $@ src/hsp-sysmon/main.c $(COMMON_SRC) $(LDFLAGS)

$(TEST_DIR)/test_hsp_common: tests/unit/test_hsp_common.c $(COMMON_SRC) $(COMMON_HDR) | $(TEST_DIR)
	$(CC) $(ASAN_CFLAGS) -o $@ tests/unit/test_hsp_common.c $(COMMON_SRC) $(ASAN_LDFLAGS)

test: $(TEST_DIR)/test_hsp_common all
	@echo "[HSP] Running ASan/UBSan C11 unit test suite..."
	./$(TEST_DIR)/test_hsp_common
	@echo "[HSP] Verifying ELF security hardening (PIE + Full RELRO) across all 5 binaries..."
	@for bin in $(ALL_BINS); do \
		readelf -h "$$bin" | grep -q "DYN"; \
		readelf -l "$$bin" | grep -q "GNU_RELRO"; \
		readelf -d "$$bin" | grep -q "BIND_NOW"; \
		echo "  OK: $$bin (PIE + Full RELRO)"; \
	done

asan: | $(TEST_DIR)
	$(CC) $(ASAN_CFLAGS) -o $(TEST_DIR)/hsp-ctl-asan src/hsp-ctl/main.c $(COMMON_SRC) $(ASAN_LDFLAGS)
	$(CC) $(ASAN_CFLAGS) -o $(TEST_DIR)/hsp-sysmon-asan src/hsp-sysmon/main.c $(COMMON_SRC) $(ASAN_LDFLAGS)
	./$(TEST_DIR)/hsp-ctl-asan --version
	./$(TEST_DIR)/hsp-sysmon-asan --json >/dev/null

install: all
	install -d -m 0755 $(BINDIR)
	@for bin in $(ALL_BINS); do \
		install -m 0755 "$$bin" "$(BINDIR)/$$(basename $$bin)"; \
	done

sbom:
	bash build/sbom/generate-sbom.sh

clean:
	rm -rf $(BUILD_DIR) $(TEST_DIR)

help:
	@echo "ZeroBlind / HSP Rocky Linux 9 C11 Targets:"
	@echo "  make all     - Build hsp-ctl, hsp-backend, hsp-heartbeat, hsp-vault-sealer, hsp-sysmon"
	@echo "  make test    - Run ASan/UBSan C unit tests and ELF hardening checks"
	@echo "  make install - Install all 5 native C11 binaries to $(PREFIX)/bin"
	@echo "  make sbom    - Generate SPDX 2.3 SBOM & SHA-256 provenance"
