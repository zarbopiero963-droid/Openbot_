#!/usr/bin/env bash
# RC-B06 (#30) certification of an exact CI artifact on Agent37: isolated installation (dpkg --root private
# sysroot), checks on the INSTALLED bundle, checks inside the RUNNING installed app (rc-b06-electron.cjs), two launches of the installed app and
# isolated purge. Never touches /opt/OpenBot (read-only positive control), /usr/bin/openbot, the host dpkg
# database or user data: compared before and after. LIVE is never enabled.
# No login, no credentials, no provider network. Derived from agent37-rc-a01.sh and -b05.
# rc-b06-electron.cjs, rc-b02-inprocess.cjs and scan-secrets.mjs of the same commit must be next to this script.
# Usage: ARTIFACT_URL=<signed url> EXPECTED_ZIP_SHA256=<hex> HEAD_SHA=<sha> HARNESS_SHA256=<hex> B02_SHA256=<hex> SCAN_SHA256=<hex> bash agent37-rc-b06.sh
set -u
HARN="$(cd "$(dirname "$0")" && pwd)/rc-b06-electron.cjs"; B02="$(dirname "$HARN")/rc-b02-inprocess.cjs"; SCAN="$(dirname "$HARN")/scan-secrets.mjs"
W="/home/node/openbot-rc-b06/run"
SR="$W/sysroot"
PASS=0; FAIL=0
ok()   { echo "PASS  $*"; PASS=$((PASS+1)); }
bad()  { echo "FAIL  $*"; FAIL=$((FAIL+1)); }
check(){ if eval "$2"; then ok "$1"; else bad "$1"; fi; }
PAT='setGeolocationOverride|overridePermissions|Emulation\.setGeolocation|-23\.5505|-46\.6333'
host_state() {
  echo "asar=$(sha256sum /opt/OpenBot/resources/app.asar | cut -d' ' -f1)"
  echo "usrbin=$(readlink /usr/bin/openbot) -> $(readlink -f /usr/bin/openbot)"
  echo "dpkg=$(dpkg-query -W -f='${Status} ${Version}' openbot)"
  echo "dpkgstatus=$(sha256sum /var/lib/dpkg/status | cut -d' ' -f1)"
  echo "optfiles=$(find /opt/OpenBot -type f | wc -l)"
  for f in /home/node/.config/openbot/openbot.db /home/node/.config/OpenBot/openbot.db /root/.config/openbot/openbot.db; do
    [ -e "$f" ] && echo "userdb $f $(sudo sha256sum "$f" | cut -d' ' -f1)"
  done
  true
}

sudo rm -rf "$W"; mkdir -p "$W" && cd "$W" || exit 2
FREE_KB=$(df -Pk "$W" | awk 'NR==2{print $4}'); echo "free space: $((FREE_KB/1024)) MiB"
[ "$FREE_KB" -ge 2097152 ] || { echo "ABORT  less than 2 GiB free (ENOSPC guard, v2)"; exit 3; }
echo "RC-B06 HEAD_SHA=$HEAD_SHA DATE=$(date -u +%FT%TZ) HOST=$(hostname) DEBIAN=$(cat /etc/debian_version)"
host_state > host-before.txt; sed 's/^/  host-before| /' host-before.txt

echo "== 0. Positive control (read-only, pre-existing host installation = build before RC-B02)"
OLD_MARK='class MagicMarketsProvider'
NEW_MARKS='OPENBOT_SECRETS_FILE|getSelectedStorageBackend\(\)'
check "host app.asar (old build) carries the Magic Markets provider (grep is effective)" 'grep -aq "$OLD_MARK" /opt/OpenBot/resources/app.asar'
check "host app.asar (old build) carries none of the RC-B06 markers (markers discriminate builds)" '! grep -aqE "$NEW_MARKS" /opt/OpenBot/resources/app.asar'

echo "== 1. Artifact provenance"
curl -sSfL -o artifact.zip "$ARTIFACT_URL" || { bad "download artifact"; exit 1; }
ZIP_SHA=$(sha256sum artifact.zip | cut -d' ' -f1); echo "artifact.zip sha256=$ZIP_SHA"
check "artifact zip sha256 equals GitHub artifact digest" '[ "$ZIP_SHA" = "$EXPECTED_ZIP_SHA256" ]'
[ "$ZIP_SHA" = "$EXPECTED_ZIP_SHA256" ] || { echo "stopped: nothing extracted or installed"; exit 1; }
unzip -q artifact.zip -d extracted
DEB=extracted/openbot_0.1.0_amd64.deb
check "deb present" '[ -f "$DEB" ]'
sha256sum "$DEB"
check "deb architecture amd64" '[ "$(dpkg-deb -f "$DEB" Architecture)" = amd64 ]'

echo "== 2. ISOLATED installation (dpkg --root private sysroot; scripts chrooted)"
mkdir -p "$SR"/usr/{bin,sbin,lib,lib64} "$SR"/etc/alternatives "$SR"/var/lib/dpkg/{info,updates,alternatives,triggers} \
         "$SR"/var/log "$SR"/tmp "$SR"/usr/share/{applications,mime} "$SR"/opt
for l in bin sbin lib lib64; do ln -s "usr/$l" "$SR/$l"; done
touch "$SR"/var/lib/dpkg/{status,available}
# gVisor forbids mknod and file bind mounts: /dev/null in the sysroot is a regular empty file.
mkdir -p "$SR/dev" && : > "$SR/dev/null" && chmod 666 "$SR/dev/null"
copy_bin() {
  local p; p=$(command -v "$1") || { echo "  (no $1 on host)"; return; }
  p=$(readlink -f "$p"); cp -L "$p" "$SR$p"
  for lib in $(ldd "$p" 2>/dev/null | grep -o '/[^ ]*'); do
    local d; d="$SR$(readlink -f "$(dirname "$lib")")"; mkdir -p "$d"; cp -L "$lib" "$d/$(basename "$lib")"
  done
}
for b in bash dash rm ln readlink chmod cp mkdir cat ls env unshare update-alternatives ldconfig start-stop-daemon tar diff find sed grep; do copy_bin "$b"; done
ln -sf dash "$SR/usr/bin/sh"
check "host provides every runtime dependency (libgtk-3-0 libnss3 libxss1 libasound2)" \
  '[ "$(for d in libgtk-3-0 libnss3 libxss1 libasound2; do dpkg-query -W -f="\${Status}\n" $d; done | grep -c "install ok installed")" = 4 ]'
# The private dpkg database does not contain the host libraries, hence --force-depends (checked above).
sudo dpkg --root="$SR" --log="$W/dpkg.log" --force-depends -i "$DEB" > dpkg-install.log 2>&1; R=$?
sed 's/^/  dpkg| /' dpkg-install.log | tail -6
check "dpkg --root install exit 0" '[ "$R" = 0 ]'
check "package registered in private dpkg db" \
  '[ "$(dpkg-query --admindir="$SR/var/lib/dpkg" -W -f="\${Status} \${Version}" openbot)" = "install ok installed 0.1.0" ]'
check "dpkg --verify: installed files match package md5sums" '[ -z "$(dpkg --root="$SR" --verify openbot 2>&1)" ]'
check "postinst (chrooted) created private /usr/bin/openbot -> alternatives -> /opt/OpenBot/openbot" \
  '[ "$(readlink "$SR/usr/bin/openbot")" = /etc/alternatives/openbot ] && [ "$(readlink "$SR/etc/alternatives/openbot")" = /opt/OpenBot/openbot ]'
host_state > host-mid.txt
check "host installation untouched after isolated install" 'diff -q host-before.txt host-mid.txt >/dev/null'
APP="$SR/opt/OpenBot/openbot"; ASAR="$SR/opt/OpenBot/resources/app.asar"
check "binary is x86-64 ELF" '[ "$(head -c 4 "$APP" | od -An -c | tr -d " ")" = "177ELF" ] && od -An -tx1 -j18 -N2 "$APP" | grep -q "3e 00"'
echo "  installed app.asar sha256=$(sha256sum "$ASAR" | cut -d' ' -f1)"

echo "== 3. RC-B06 checks on the INSTALLED bundle"
check "installed asar: single store, start-up credentials, redaction and Bearer present" '( for m in OPENBOT_SECRET_ OPENBOT_SECRETS_FILE getSelectedStorageBackend gnome_libsecret FUTODDS_TOKEN_IN_URL "Bearer "; do grep -aqF "$m" "$ASAR" || exit 1; done )'
check "installed asar: RC-B05 hardening still present (no regression)" 'grep -aq isTrustedIpcSender "$ASAR" && grep -aq openOfficialLink "$ASAR" && ! grep -aq "sandbox: false" "$ASAR"'
check "installed asar: LIVE phrase, kill switch and REAL gate still present (no regression)" 'grep -aq "ATIVAR LIVE" "$ASAR" && grep -aq "KILL SWITCH ATIVADO" "$ASAR" && grep -aq "ainda não confirmado nesta sessão" "$ASAR"'
check "installed asar: uncertain-order markers of the providers still present (no regression)" 'grep -aq "Resultado incerto da 96EX" "$ASAR" && grep -aq "Resultado incerto da Magic Markets" "$ASAR" && grep -aq "Resultado incerto da Betional" "$ASAR" && grep -aq "sem novo envio, customerRef" "$ASAR"'
ELECTRON_RUN_AS_NODE=1 "$APP" "$SCAN" "$SR/opt/OpenBot" > scan.log 2>&1; RS=$?; sed 's/^/  scan| /' scan.log
check "T-B06-10 installed files: no secret" '[ "$RS" = 0 ] && grep -qE "SECRET SCAN: [1-9][0-9]* files, 0 found" scan.log'
mkdir -p planted && printf 'x api_token=%s' harness-placeholder > planted/a.log; ELECTRON_RUN_AS_NODE=1 "$APP" "$SCAN" planted >/dev/null 2>&1; RP=$?
check "counter-proof: the search finds a planted value" '[ "$RP" = 1 ]'

echo "== 3b. Checks inside the RUNNING installed app (isolated HOME, placeholders, Futodds simulated on 127.0.0.1, no login)"
check "scripts equal the repository files at HEAD_SHA" '[ "$(sha256sum "$HARN" | cut -d" " -f1)" = "$HARNESS_SHA256" ] && [ "$(sha256sum "$B02" | cut -d" " -f1)" = "$B02_SHA256" ] && [ "$(sha256sum "$SCAN" | cut -d" " -f1)" = "$SCAN_SHA256" ]'
HH="$W/harness-home"; mkdir -p "$HH"
( cd "$HH" && HOME="$HH" timeout --kill-after=5s 240s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 xvfb-run -a "$APP" "$HARN" "$APP" --no-sandbox --disable-gpu > "$W/electron.log" 2>&1 ); RN=$?
sed 's/^/  electron| /' electron.log
check "running installed app without a keyring: 16 PASS / 0 FAIL" '[ "$RN" = 0 ] && grep -q "packaged=true" electron.log && grep -q "RC-B06 ELECTRON: 16 PASS / 0 FAIL" electron.log'
( cd "$HH" && HOME="$HH" timeout 240s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$B02" "$ASAR/out/main/index.js" > "$W/b02.log" 2>&1 ); RB=$?
grep -E "^(FAIL|IN-PROCESS)" b02.log | sed 's/^/  b02| /'
check "installed bundle, kill switch harness (no regression): 21/0" '[ "$RB" = 0 ] && grep -q "IN-PROCESS TOTAL PASS=21 FAIL=0" b02.log'

echo "== 4. Installed app, two launches (isolated HOME, no login, Futodds address = closed local port): new data, restart"
check "installed asar: the log texts searched in the launches exist (the check is not vacuous)" 'grep -aq "Bot iniciado" "$ASAR" && grep -aq "Bot iniciando" "$ASAR" && grep -aq "enviando ordem" "$ASAR"'
GH="$W/gui-home"; mkdir -p "$GH"
for N in 1 2; do
  ( HOME="$GH" FUTODDS_API_ENDPOINT=http://127.0.0.1:9/live timeout --kill-after=5s 60s xvfb-run -a bash -lc \
    "exec env -u XDG_CONFIG_HOME OPENBOT_SMOKE_QUIT_AFTER_MS=15000 '$APP' --no-sandbox --disable-gpu --enable-logging=stderr" >"$W/gui-$N.log" 2>&1 ); RC=$?
  check "GUI run $N: graceful exit 0" '[ "$RC" = 0 ]'
  check "GUI run $N: clean shutdown" "grep -q 'OpenBot encerrado' gui-$N.log"
  check "GUI run $N: interface accepted by the IPC sender check, nothing refused" "grep -q 'Interface conectada' gui-$N.log && ! grep -q 'Pedido IPC recusado' gui-$N.log"
  check "GUI run $N: opens in SIMULATION" "grep -q 'Modo de operação: SIMULATION' gui-$N.log"
  check "GUI run $N: bot not started, no order attempted" "! grep -qE '(^|[^[:alpha:]])Bot inicia(do|ndo)|enviando ordem' gui-$N.log"
done
DB=$(find "$GH" -name openbot.db | head -1)
check "database of the installed app intact after the restart" '[ "$(python3 -I -c "import sqlite3,sys;print(sqlite3.connect(sys.argv[1]).execute(\"PRAGMA integrity_check\").fetchone()[0])" "$DB")" = ok ]'
check "no secrets in logs" '! grep -hiE "password|Bearer |ssoid=" gui-*.log dpkg-install.log 2>/dev/null'
check "GUI: storage without protection reported in the log (basic_text refused)" "grep -q 'Armazenamento de credenciais: basic_text (sem proteção' gui-1.log"

echo "== 5. Isolated uninstall (purge) and cleanup"
sudo dpkg --root="$SR" --log="$W/dpkg.log" --purge openbot > dpkg-purge.log 2>&1; R=$?
check "dpkg --root purge exit 0" '[ "$R" = 0 ]'
check "installed files removed (no /opt/OpenBot in sysroot)" '[ ! -e "$SR/opt/OpenBot" ]'
sudo rm -rf "$SR"; check "sysroot removed" '[ ! -e "$SR" ]'
host_state > host-after.txt
check "host installation and user data untouched (before == after)" 'diff -q host-before.txt host-after.txt >/dev/null'
check "no OpenBot/Electron process left running" '[ "$(ps aux | grep -iE "openbot-rc-b06.*openbot|xvfb-run" | grep -v grep | wc -l)" = 0 ]'
echo "TOTAL PASS=$PASS FAIL=$FAIL"
