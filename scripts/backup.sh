#!/usr/bin/env bash
# Encrypted copy of the clinical database, and a real restore test.
#   BACKUP_KEY=<openssl rand -hex 32> scripts/backup.sh backup <database> [wrangler options, e.g. --remote]
#   BACKUP_KEY=<same key>             scripts/backup.sh check  <file.enc>
# Keep BACKUP_KEY and DATA_KEY apart from the copies. The copies contain patient data: never commit them.
set -euo pipefail
umask 077
[ "${#BACKUP_KEY}" -ge 32 ] || { echo "Set BACKUP_KEY to at least 32 characters."; exit 1; }
export BACKUP_KEY
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
# The key is read from the environment, so it never shows up in the process list.
mac() { node -e 'const c=require("crypto"),f=require("fs");console.log(c.createHmac("sha256","mac:"+process.env.BACKUP_KEY).update(f.readFileSync(process.argv[1])).digest("hex"))' "$1"; }
case "${1:-}" in
  backup)
    db=$2; shift 2
    out="${BACKUP_DIR:-backups}"; mkdir -p "$out"
    file="$out/$db-$(date -u +%Y%m%dT%H%M%SZ).sql.gz.enc"
    npx wrangler d1 export "$db" --output "$work/db.sql" "$@" > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
    gzip -c "$work/db.sql" | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_KEY -out "$file"
    mac "$file" > "$file.mac"
    echo "Written: $file ($(du -h "$file" | cut -f1))"
    ;;
  check)
    seal=$(mac "$2")
    [ "${#seal}" = 64 ] && [ "$seal" = "$(cat "$2.mac")" ] || { echo "FAILED: the file was changed or the key is wrong."; exit 1; }
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY -in "$2" | gunzip > "$work/db.sql"
    node --no-warnings "$(dirname "$0")/restore-check.mjs" "$work/db.sql"
    ;;
  *) sed -n 2,5p "$0"; exit 1 ;;
esac
