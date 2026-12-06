#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

data=/var/lib/campus-echo
root=/var/backups/campus-echo
install -d -m 0700 "$root"
exec 9>"$root/.lock"
flock 9

stamp=$(date -u +%Y%m%dT%H%M%S%NZ)
stage=$(mktemp -d "$root/.stage.XXXXXX")
archive="$root/campus-echo-$stamp.tar.gz"
trap 'rm -f -- "$stage/data.db" "$stage/data.db-wal" "$stage/data.db-shm" "$stage/archive.tar.gz"; rmdir -- "$stage"' EXIT

sqlite3 -readonly -cmd '.timeout 15000' "$data/data.db" ".backup '$stage/data.db'"
test "$(sqlite3 -readonly "$stage/data.db" 'PRAGMA quick_check;')" = ok
tar -czf "$stage/archive.tar.gz" -C "$stage" data.db -C "$data" uploads letter-attachments
mv -- "$stage/archive.tar.gz" "$archive"
find "$root" -maxdepth 1 -type f -name 'campus-echo-*.tar.gz' -mtime +14 -delete
printf 'Backup created: %s\n' "$archive"
