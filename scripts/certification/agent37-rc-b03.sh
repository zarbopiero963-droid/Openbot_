#!/usr/bin/env bash
# RC-B03 (#26) certification of an exact CI artifact on Agent37: isolated installation (dpkg --root private
# sysroot), checks on the INSTALLED bundle, in-process harness, three launches of the installed app and
# isolated purge. Never touches /opt/OpenBot (read-only positive control), /usr/bin/openbot, the host dpkg
# database or user data: compared before and after. LIVE is enabled only on temporary data of this run.
# No login, no credentials, no provider network. Derived from the script used for RC-B02.
# The harness of the same commit must be next to this script.
# Usage: ARTIFACT_URL=<signed url> EXPECTED_ZIP_SHA256=<hex> HEAD_SHA=<sha> HARNESS_SHA256=<hex> bash agent37-rc-b03.sh
set -u
HARN="$(cd "$(dirname "$0")" && pwd)/rc-b03-inprocess.cjs"
W="/home/node/openbot-rc-b03/run"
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
echo "RC-B03 HEAD_SHA=$HEAD_SHA DATE=$(date -u +%FT%TZ) HOST=$(hostname) DEBIAN=$(cat /etc/debian_version)"
host_state > host-before.txt; sed 's/^/  host-before| /' host-before.txt

echo "== 0. Positive control (read-only, pre-existing host installation = build before RC-B02 and RC-B03)"
OLD_MARK='class MagicMarketsProvider'
NEW_MARKS='ATIVAR LIVE|app:set-live|live_gate'
check "host app.asar (old build) carries the Magic Markets provider (grep is effective)" 'grep -aq "$OLD_MARK" /opt/OpenBot/resources/app.asar'
check "host app.asar (old build) carries none of the RC-B03 markers (markers discriminate builds)" '! grep -aqE "$NEW_MARKS" /opt/OpenBot/resources/app.asar'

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

echo "== 3. RC-B03 checks on the INSTALLED bundle (compiled application code)"
check "installed asar: LIVE phrase and IPC handlers present" 'grep -aq "ATIVAR LIVE" "$ASAR" && grep -aq "app:set-live" "$ASAR" && grep -aq "app:get-real-gate" "$ASAR"'
check "installed asar: migration 022 present" 'grep -aq "CREATE TABLE IF NOT EXISTS live_gate" "$ASAR"'
check "installed asar: REAL gate message present" 'grep -aq "ainda não confirmado nesta sessão" "$ASAR"'
check "installed asar: kill switch and flag file present" 'grep -aq "KILL SWITCH ATIVADO" "$ASAR" && grep -aq "kill-switch.json" "$ASAR"'
check "installed asar: IPC handlers present" 'grep -aq "app:activate-kill-switch" "$ASAR" && grep -aq "app:deactivate-kill-switch" "$ASAR"'
check "installed asar: migration 021 present" 'grep -aq "CREATE TABLE IF NOT EXISTS kill_switch" "$ASAR"'
check "installed asar: Magic reconciliation account key present" 'grep -aq "magicmarkets:configured-api-key" "$ASAR"'
check "installed asar: restart lookup by request_uuid present" 'grep -aq "identidade a validar antes de atualizar a aposta" "$ASAR"'
check "installed asar: non-attributable order guard present" 'grep -aq "não atribuível com segurança" "$ASAR"'
check "installed asar: RC-H05 marker still present (no regression)" 'grep -aq "Resultado incerto da 96EX" "$ASAR"'
check "installed asar: RC-H04 marker still present (no regression)" 'grep -aq "lista vazia não prova recusa" "$ASAR"'
check "installed asar: RC-H03 marker still present (no regression)" 'grep -aq "Resultado incerto da Magic Markets" "$ASAR"'
check "installed asar: RC-H02 marker still present (no regression)" 'grep -aq "Resultado incerto da Betional" "$ASAR"'
check "installed asar: RC-H01 single-send marker still present (no regression)" 'grep -aq "sem novo envio, customerRef" "$ASAR"'

echo "== 3b. In-process harness: INSTALLED binary (ELECTRON_RUN_AS_NODE) runs the INSTALLED compiled bundle, sessions and fetch mocked, placeholder keys, no credentials"
check "harness sha256 equals repository file at HEAD_SHA" '[ "$(sha256sum "$HARN" | cut -d" " -f1)" = "$HARNESS_SHA256" ]'
HH="$W/harness-home"; mkdir -p "$HH"
( cd "$HH" && HOME="$HH" timeout 120s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$HARN" "$ASAR/out/main/index.js" > "$W/harness-new.log" 2>&1 ); RN=$?
sed 's/^/  harness-new| /' harness-new.log
check "installed bundle: harness exit 0" '[ "$RN" = 0 ]'
check "installed bundle: IN-PROCESS TOTAL PASS=28 FAIL=0" 'grep -q "IN-PROCESS TOTAL PASS=28 FAIL=0" harness-new.log'
( cd "$HH" && HOME="$HH" timeout 120s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$HARN" /opt/OpenBot/resources/app.asar/out/main/index.js > "$W/harness-old.log" 2>&1 ); RO=$?
sed 's/^/  harness-old| /' harness-old.log
check "positive control: same harness on the old host bundle (read-only) fails: with LIVE off and in SIMULATION the provider paths send" '[ "$RO" != 0 ] && grep -q "FAIL  compiled: LIVE off, SIMULATION -> 0 mutative requests on 13 provider paths - sent: Betfair place" harness-old.log && ! grep -q "PASS  compiled: LIVE off" harness-old.log'
q() { python3 -I -c "import sqlite3,sys;print(*[x[0] for x in sqlite3.connect(sys.argv[1]).execute(sys.argv[2])])" "$1" "$2" 2>&1; }
SAVED="SELECT value FROM settings WHERE bookmaker='betfair' AND key IN ('autoStartBot','defaultMode') ORDER BY key"
echo "== 3c. Database written by the old build with defaultMode=REAL and autoStartBot=true (private copy, not the user database)"
MD="$W/old-db"; mkdir -p "$MD"
( cd "$HH" && HOME="$HH" timeout 60s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$HARN" /opt/OpenBot/resources/app.asar/out/main/index.js --confirm-and-exit "$MD" > "$W/old-db.log" 2>&1 )
echo "  old build settings: $(q "$MD/openbot.db" "$SAVED")"
check "old build database: REAL and automatic start saved, no live_gate table" '[ "$(q "$MD/openbot.db" "$SAVED")" = "true \"REAL\"" ] && q "$MD/openbot.db" "SELECT enabled FROM live_gate" | grep -q "no such table"'
ORIG=$(sha256sum < "$MD/openbot.db")
echo "== 4. Installed app, three launches (isolated HOME, no login): new data; LIVE on + REAL saved; database of the old build"
check "installed asar: the log texts searched in the launches exist (the check is not vacuous)" 'grep -aq "Bot iniciado" "$ASAR" && grep -aq "Bot iniciando" "$ASAR" && grep -aq "enviando ordem" "$ASAR" && grep -aqF "? \"ATIVADO\" :" "$ASAR"'
gui() { # run number, HOME
  ( HOME="$2" timeout --kill-after=5s 60s xvfb-run -a bash -lc \
    "exec env -u XDG_CONFIG_HOME OPENBOT_SMOKE_QUIT_AFTER_MS=15000 '$APP' --no-sandbox --disable-gpu --enable-logging=stderr" >"$W/gui-$1.log" 2>&1 ); RC=$?
  check "GUI run $1: graceful exit 0" '[ "$RC" = 0 ]'
  check "GUI run $1: clean shutdown" "grep -q 'OpenBot encerrado' gui-$1.log"
  check "GUI run $1: opens in SIMULATION" "grep -q 'Modo de operação: SIMULATION' gui-$1.log"
  check "GUI run $1: bot not started, no order attempted" "! grep -qE '(^|[^[:alpha:]])Bot inicia(do|ndo)|enviando ordem|LIVE ATIVADO' gui-$1.log"
}
GH="$W/gui-home"; mkdir -p "$GH"
gui 1 "$GH"
UD=$(dirname "$(find "$GH" -name openbot.db | head -1)"); echo "  gui data: $UD"
check "after run 1: LIVE off in the new database" '[ "$(q "$UD/openbot.db" "SELECT enabled FROM live_gate")" = 0 ]'
( cd "$HH" && HOME="$HH" timeout 60s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$HARN" "$ASAR/out/main/index.js" --confirm-and-exit "$UD" > "$W/confirm.log" 2>&1 )
check "LIVE enabled, REAL confirmed and saved with automatic start, through the compiled IPC handlers on these data" 'grep -q "CONFIRMED REAL true" confirm.log && [ "$(q "$UD/openbot.db" "$SAVED")" = "true \"REAL\"" ]'
gui 2 "$GH"
check "after run 2: the choices are kept (LIVE on, REAL saved), no order stored" '[ "$(q "$UD/openbot.db" "SELECT enabled FROM live_gate")" = 1 ] && [ "$(q "$UD/openbot.db" "$SAVED")" = "true \"REAL\"" ] && [ "$(q "$UD/openbot.db" "SELECT COUNT(*) FROM bets")" = 0 ]'
GH3="$W/gui-old"; UD3="$GH3${UD#$GH}"; mkdir -p "$UD3"; cp "$MD/openbot.db" "$UD3/openbot.db"
gui 3 "$GH3"
ls "$UD3" | grep openbot.db | sed 's/^/  migrated| /'
check "run 3, migration of the old database: a backup is byte-identical to the original" 'ls "$UD3"/openbot.db.pre-*022*.bak >/dev/null && for f in "$UD3"/openbot.db.pre-*.bak; do sha256sum < "$f"; done | grep -qF "$ORIG"'
check "run 3: LIVE off, saved REAL preserved, integrity ok, no order stored" '[ "$(q "$UD3/openbot.db" "SELECT enabled FROM live_gate")" = 0 ] && [ "$(q "$UD3/openbot.db" "$SAVED")" = "true \"REAL\"" ] && [ "$(q "$UD3/openbot.db" "PRAGMA integrity_check")" = ok ] && [ "$(q "$UD3/openbot.db" "SELECT COUNT(*) FROM bets")" = 0 ]'
check "no secrets in logs" '! grep -hiE "password|Bearer |ssoid=" gui-*.log dpkg-install.log 2>/dev/null'

echo "== 5. Isolated uninstall (purge) and cleanup"
sudo dpkg --root="$SR" --log="$W/dpkg.log" --purge openbot > dpkg-purge.log 2>&1; R=$?
check "dpkg --root purge exit 0" '[ "$R" = 0 ]'
check "installed files removed (no /opt/OpenBot in sysroot)" '[ ! -e "$SR/opt/OpenBot" ]'
sudo rm -rf "$SR"; check "sysroot removed" '[ ! -e "$SR" ]'
host_state > host-after.txt
check "host installation and user data untouched (before == after)" 'diff -q host-before.txt host-after.txt >/dev/null'
check "no OpenBot/Electron process left running" '[ "$(ps aux | grep -iE "openbot-rc-b03.*openbot|xvfb-run" | grep -v grep | wc -l)" = 0 ]'
echo "TOTAL PASS=$PASS FAIL=$FAIL"
