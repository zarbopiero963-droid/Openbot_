#!/usr/bin/env bash
# RC-C04 (#33) certification of an exact CI artifact on Agent37: isolated installation (dpkg --root private
# sysroot), checks on the INSTALLED bundle, the compiled storage and log (rc-c04-inprocess.cjs), upgrade of a TEST
# database written by the compiled code of the pre-existing host build (its app.asar is only read), four launches (the last one
# restores a copy over a damaged TEST database) and isolated purge. Never touches /opt/OpenBot (read-only positive control), /usr/bin/openbot, the host dpkg
# database or user data: compared before and after. LIVE is never enabled.
# No login, no credentials, no provider network. Derived from agent37-rc-c03.sh.
# rc-c04-inprocess.cjs and rc-b02-inprocess.cjs of the same commit must be next to this script.
# Usage: ARTIFACT_URL=<signed url> EXPECTED_ZIP_SHA256=<hex> HEAD_SHA=<sha> HARNESS_SHA256=<hex> B02_SHA256=<hex> bash agent37-rc-c04.sh
set -u
HARN="$(cd "$(dirname "$0")" && pwd)/rc-c04-inprocess.cjs"; B02="$(dirname "$HARN")/rc-b02-inprocess.cjs"
W="/home/node/openbot-rc-c04/run"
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
echo "RC-C04 HEAD_SHA=$HEAD_SHA DATE=$(date -u +%FT%TZ) HOST=$(hostname) DEBIAN=$(cat /etc/debian_version)"
host_state > host-before.txt; sed 's/^/  host-before| /' host-before.txt

echo "== 0. Positive control (read-only, pre-existing host installation = build before RC-B02)"
OLD_MARK='class MagicMarketsProvider'
NEW_MARKS='app:restore-backup|DB_RESTORED'
check "host app.asar (old build) carries the Magic Markets provider (grep is effective)" 'grep -aq "$OLD_MARK" /opt/OpenBot/resources/app.asar'
check "host app.asar (old build) carries none of the RC-C04 markers (markers discriminate builds)" '! grep -aqE "$NEW_MARKS" /opt/OpenBot/resources/app.asar'
check "host app.asar (old build) hides the automation and has an unsandboxed view (the negative checks below are effective)" 'grep -aq "AutomationControlled" /opt/OpenBot/resources/app.asar && grep -aq "sandbox: false" /opt/OpenBot/resources/app.asar'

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

echo "== 3. Checks on the INSTALLED bundle (compiled application code)"
check "installed asar: copies, restore and log on disk present" '( for m in app:restore-backup DB_RESTORED restore-request.json tip-urls MAX_LOG_BYTES; do grep -aq "$m" "$ASAR" || exit 1; done )'
check "installed asar: settlement under the lock and overdue orders present" '( for m in applySettlement closedUnmatched OVERDUE CANCEL_RECORD_WAIT_MS; do grep -aq "$m" "$ASAR" || exit 1; done )'
check "installed asar: migration 024, resolution requests and resend mark present" '( for m in "CREATE TABLE order_resolutions" order_resolutions_no_delete LEGACY_REJECTED bets:to-review bets:resolve-prepare bets:resolve-confirm PRE_SEND_ERROR; do grep -aq "$m" "$ASAR" || exit 1; done )'
check "installed asar: migration 023, triggers and history request present" '( for m in "CREATE TABLE order_events" order_events_no_delete order_events_bet_update bets:events; do grep -aq "$m" "$ASAR" || exit 1; done )'
check "installed asar: declared capabilities present" 'grep -aq "UNSUPPORTED_CAPABILITY" "$ASAR" && grep -aq "função não disponível" "$ASAR"'
check "installed asar: DevTools flag, IPC sender check, official links and Chrome launch present" '( for m in OPENBOT_DEVTOOLS isTrustedIpcSender openOfficialLink launchHouseChrome; do grep -aq "$m" "$ASAR" || exit 1; done )'
check "installed asar: no unsandboxed view" '! grep -aq "sandbox: false" "$ASAR"'
ELECTRON_RUN_AS_NODE=1 "$APP" -e 'process.stdout.write(require("fs").readFileSync(process.argv[1],"utf8"))' "$ASAR/out/main/index.js" > main.js
check "installed asar, application code read (the next check is effective)" 'grep -q launchHouseChrome main.js && grep -q openHousePage main.js'
check "installed asar, application code: nothing that hides the automation" '! grep -qE "AutomationControlled|enable-automation|ignoreDefaultArgs" main.js'
check "installed asar: suspension, Retry-After and order refusal present" 'grep -aq "Verificação Futodds suspensa" "$ASAR" && grep -aq "parseRetryAfterMs" "$ASAR" && grep -aq "NOT_AUTHORIZED" "$ASAR"'
check "installed asar: limits in the engine and in the adapters present" 'grep -aq "getRiskSnapshot" "$ASAR" && grep -aq "refuseAboveMaxLiability" "$ASAR" && grep -aq "limites operacionais não verificáveis" "$ASAR"'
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

echo "== 3b. Compiled storage and engine of the INSTALLED bundle (in-process, stub provider, no network; evidence level 1 on the artifact)"
check "rc-c04 harness sha256 equals repository file at HEAD_SHA" '[ "$(sha256sum "$HARN" | cut -d" " -f1)" = "$HARNESS_SHA256" ]'
check "rc-b02 harness sha256 equals repository file at HEAD_SHA" '[ "$(sha256sum "$B02" | cut -d" " -f1)" = "$B02_SHA256" ]'
HH="$W/harness-home"; mkdir -p "$HH"; LEGACY="$W/legacy.db"
( cd "$HH" && HOME="$HH" timeout 400s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$HARN" "$ASAR/out/main/index.js" /opt/OpenBot/resources/app.asar/out/main/index.js "$LEGACY" > "$W/c04.log" 2>&1 ); RG=$?
grep -E "^(PASS|FAIL|IN-PROCESS|earlier|log:)" c04.log | sed 's/^/  c04| /'
check "installed bundle, copies, restore and log harness (100 MB written), with upgrade from the pre-existing build and return to it: 19/0" '[ "$RG" = 0 ] && grep -q "IN-PROCESS TOTAL PASS=19 FAIL=0" c04.log'
( cd "$HH" && HOME="$HH" timeout 240s env -u XDG_CONFIG_HOME ELECTRON_RUN_AS_NODE=1 "$APP" "$B02" "$ASAR/out/main/index.js" > "$W/b02.log" 2>&1 ); RB=$?
grep -E "^(PASS|FAIL|IN-PROCESS)" b02.log | sed 's/^/  b02| /'
check "installed bundle, kill switch harness (no regression): 21/0" '[ "$RB" = 0 ] && grep -q "IN-PROCESS TOTAL PASS=21 FAIL=0" b02.log'

echo "== 4. Installed app, four launches (isolated HOME, no login, Futodds address = closed local port): new data, upgrade of the TEST database, restart, restore over a damaged file"
check "installed asar: the log texts searched in the launches exist (the check is not vacuous)" 'grep -aq "Bot iniciado" "$ASAR" && grep -aq "Bot iniciando" "$ASAR" && grep -aq "enviando ordem" "$ASAR"'
GH="$W/gui-home"; mkdir -p "$GH"
sql() { python3 -I -c "import sqlite3,sys;print(sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True).execute(sys.argv[2]).fetchone()[0])" "$1" "$2"; }
TOKEN=harness-tip-synthetic-token
for N in 1 2 3 4; do
  if [ "$N" = 2 ]; then
    DB=$(find "$GH" -name openbot.db | head -1)
    check "GUI run 1: new database with an empty history" '[ -n "$DB" ] && [ "$(sql "$DB" "SELECT count(*) FROM order_events WHERE bet_id IS NOT NULL")" = 0 ]'
    # The TEST database written by the earlier build takes the place of the one just created.
    cp "$LEGACY" "$DB"
    PROFILE=$(dirname "$DB")
    check "GUI run 1: automatic copy made" '[ "$(ls "$PROFILE"/backups/openbot-*-auto.db | wc -l)" = 1 ]'
    rm -rf "$PROFILE/backups"
  fi
  if [ "$N" = 4 ]; then
    COPY=$(ls "$PROFILE"/backups/openbot-*-auto.db)
    check "installed app, upgrade: one automatic copy, not repeated by the restart" '[ "$(echo "$COPY" | wc -l)" = 1 ] && [ "$(sql "$COPY" "PRAGMA integrity_check")" = ok ]'
    check "installed app, upgrade: the token of the source is in the copy made before it" 'grep -q "$TOKEN" "$PROFILE"/openbot.db.pre-0*.bak'
    check "installed app, upgrade: in no other file of the profile" '[ -z "$(grep -rl "$TOKEN" "$PROFILE" | grep -v "openbot.db.pre-0")" ]'
    # Damaged TEST database, and the request that the interface writes after the confirmation of the operator.
    head -c 9000 /dev/urandom > "$DB"; DAMAGED=$(sha256sum "$DB" | cut -d' ' -f1)
    printf '{"name":"%s","sha256":"%s"}' "$(basename "$COPY")" "$(sha256sum "$COPY" | cut -d' ' -f1)" > "$DB.restore-request.json"
  fi
  ( HOME="$GH" FUTODDS_API_ENDPOINT=http://127.0.0.1:9/live timeout --kill-after=5s 60s xvfb-run -a bash -lc \
    "exec env -u XDG_CONFIG_HOME OPENBOT_SMOKE_QUIT_AFTER_MS=15000 '$APP' --no-sandbox --disable-gpu --enable-logging=stderr" >"$W/gui-$N.log" 2>&1 ); RC=$?
  check "GUI run $N: graceful exit 0" '[ "$RC" = 0 ]'
  check "GUI run $N: clean shutdown" "grep -q 'OpenBot encerrado' gui-$N.log"
  check "GUI run $N: interface accepted by the IPC sender check, nothing refused" "grep -q 'Interface conectada' gui-$N.log && ! grep -q 'Pedido IPC recusado' gui-$N.log"
  check "GUI run $N: opens in SIMULATION" "grep -q 'Modo de operação: SIMULATION' gui-$N.log"
  check "GUI run $N: bot not started, no order attempted" "! grep -qE '(^|[^[:alpha:]])Bot inicia(do|ndo)|enviando ordem' gui-$N.log"
done
check "installed app, restore: done once, damaged file kept" '[ ! -e "$DB.restore-request.json" ] && [ "$(sha256sum "$PROFILE"/backups/openbot-*-pre-restore.db | cut -d" " -f1)" = "$DAMAGED" ]'
check "installed app, restore: kill switch on, LIVE off" 'grep -q DB_RESTORED "$DB.kill-switch.json" && [ "$(sql "$DB" "SELECT active FROM kill_switch")" = 1 ] && [ "$(sql "$DB" "SELECT enabled FROM live_gate")" = 0 ]'
check "installed app: the four launches are in the log on disk" '[ "$(grep -c "OpenBot encerrado" "$PROFILE/logs/openbot.log")" = 4 ]'
check "no secrets in the log on disk" '! grep -rhiE "synthetic|password|Bearer |ssoid=" "$PROFILE/logs"'
check "installed app, upgrade: the first verified backup is the earlier database" 'cmp -s "$LEGACY" "$(ls "$DB".pre-0*.bak | sort | head -1)"'
check "installed app, upgrade: one BASELINE for each order, none repeated by the restart" '[ "$(sql "$DB" "SELECT group_concat(event_type||bet_id||to_status) FROM (SELECT * FROM order_events WHERE bet_id IS NOT NULL ORDER BY bet_id)")" = "BASELINEold-1ACCEPTED,BASELINEold-2SETTLED,BASELINEold-3ACCEPTED" ]'
check "installed app, upgrade: no order lost" '[ "$(sql "$DB" "SELECT group_concat(id||status||stake) FROM (SELECT * FROM bets ORDER BY id)")" = "old-1ACCEPTED10.0,old-2SETTLED10.0,old-3ACCEPTED10.0" ]'
check "installed app, upgrade: quantities of older orders not known, nothing guessed" '[ "$(sql "$DB" "SELECT count(*) FROM bets WHERE limit_odds IS NULL AND matched_stake IS NULL AND matched_odds IS NULL AND remaining_stake IS NULL")" = 3 ]'
check "installed app, upgrade: integrity_check ok" '[ "$(sql "$DB" "PRAGMA integrity_check")" = ok ]'
check "no secrets in logs" '! grep -hiE "password|Bearer |ssoid=" gui-*.log dpkg-install.log 2>/dev/null'

echo "== 5. Isolated uninstall (purge) and cleanup"
sudo dpkg --root="$SR" --log="$W/dpkg.log" --purge openbot > dpkg-purge.log 2>&1; R=$?
check "dpkg --root purge exit 0" '[ "$R" = 0 ]'
check "installed files removed (no /opt/OpenBot in sysroot)" '[ ! -e "$SR/opt/OpenBot" ]'
sudo rm -rf "$SR"; check "sysroot removed" '[ ! -e "$SR" ]'
host_state > host-after.txt
check "host installation and user data untouched (before == after)" 'diff -q host-before.txt host-after.txt >/dev/null'
check "no OpenBot/Electron process left running" '[ "$(ps aux | grep -iE "openbot-rc-c04.*openbot|xvfb-run" | grep -v grep | wc -l)" = 0 ]'
echo "TOTAL PASS=$PASS FAIL=$FAIL"
