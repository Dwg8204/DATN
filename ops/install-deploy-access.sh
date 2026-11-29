#!/usr/bin/env bash
# Run once as VPS administrator, from the directory containing the reviewed gate.
set -euo pipefail
[[ $EUID -eq 0 ]]
command -v python3 >/dev/null
command -v sudo >/dev/null
script=$(dirname "$(readlink -f "$0")")/ssh-release-gate
bash -n "$script"
read -rp 'Public key ssh-ed25519 for GitHub Actions: ' pub
[[ "$pub" =~ ^ssh-ed25519[[:space:]][A-Za-z0-9+/=]+([[:space:]].*)?$ ]] || exit 2
install -o root -g root -m 0755 "$script" /usr/local/sbin/aptimate-release-gate
id aptimate-deploy >/dev/null 2>&1 || useradd -m -s /bin/bash aptimate-deploy
# Refuse to attach this key to an existing privileged account.
[[ $(id -Gn aptimate-deploy) == aptimate-deploy ]]
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
echo 'aptimate-deploy ALL=(root) NOPASSWD: /usr/local/sbin/aptimate-release-gate' > "$tmp"
visudo -cf "$tmp"
install -o root -g root -m 0440 "$tmp" /etc/sudoers.d/aptimate-deploy
sshdir=/home/aptimate-deploy/.ssh
install -d -o aptimate-deploy -g aptimate-deploy -m 0700 "$sshdir"
keys="$sshdir/authorized_keys"
touch "$keys"
line="restrict,command=\"/usr/local/sbin/aptimate-release-gate\" $pub"
grep -Fqx "$line" "$keys" || printf '%s\n' "$line" >> "$keys"
chown aptimate-deploy:aptimate-deploy "$keys"
chmod 600 "$keys"
