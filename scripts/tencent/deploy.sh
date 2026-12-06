#!/usr/bin/env bash
set -Eeuo pipefail

revision=${1:?revision required}
archive=${2:?archive required}
[[ $revision =~ ^[0-9a-f]{40}$ ]]
[[ -f "$archive" ]]
base=/opt/campus-echo
runtime="$base/node-v24.22.1-linux-x64/bin"
releases="$base/releases"
destination="$releases/$revision"
exec 9>"$base/.deploy.lock"
flock 9

previous=$(readlink "$base/current" || true)
if [[ ! -d "$destination" ]]; then
  stage=$(mktemp -d "$releases/.stage.XXXXXX")
  trap 'if [[ -n ${stage:-} && "$stage" == "$releases"/.stage.* ]]; then rm -rf -- "$stage"; fi' EXIT
  tar --no-same-owner --no-same-permissions -xf "$archive" -C "$stage"
  chown -R campus-echo:campus-echo "$stage"
  (
    cd "$stage"
    runuser -u campus-echo -- env PATH="$runtime:/usr/local/bin:/usr/bin:/bin" npm ci --omit=dev --no-audit --no-fund --fetch-retries=2
    "$runtime/node" --check server.js
  )
  chown -R root:root "$stage"
  chmod 0755 "$stage"
  mv -- "$stage" "$destination"
  stage=
fi

if [[ -n "$previous" && -f /var/lib/campus-echo/data.db ]]; then
  /usr/local/sbin/campus-echo-backup
fi

switch_release() {
  local target=$1
  ln -sfn -- "$target" "$base/.current-next"
  mv -Tf -- "$base/.current-next" "$base/current"
}

switch_release "$destination"
systemctl restart campus-echo
for attempt in {1..20}; do
  if curl --silent --fail --max-time 2 http://127.0.0.1:3000/healthz >/dev/null; then
    printf 'Deployed %s\n' "$revision"
    exit 0
  fi
  sleep 1
done

journalctl -u campus-echo -n 20 --no-pager >&2
if [[ -n "$previous" ]]; then
  switch_release "$previous"
  systemctl restart campus-echo
else
  systemctl stop campus-echo
fi
exit 1
