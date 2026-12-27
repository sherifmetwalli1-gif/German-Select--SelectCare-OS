#!/usr/bin/env bash
# Installs or updates the app on an own server with Ubuntu 24.04. Run as root:  bash scripts/install-vps.sh app.germanselect.org
# Running it again is safe: secrets and data stay as they are. See docs/HOSTINGER.md, 8.
set -euo pipefail
umask 027

domain="${1:-}"
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
settings=/etc/selectcare.env data=/var/lib/selectcare backups=/var/backups/selectcare app=/opt/selectcare-app node_home=/opt/node22 site=/etc/caddy/sites/selectcare.caddy

stop() { echo "Stopped: $*" >&2; exit 1; }
[[ "$domain" =~ ^([a-z0-9-]+\.)+[a-z]{2,}$ ]] || stop "give the address of the app, for example app.germanselect.org"
[[ "$domain" != germanselect.org && "$domain" != www.germanselect.org ]] || stop "that is the website. The app needs its own address."
[[ $EUID -eq 0 ]] || stop "please run it as root"
grep -q '^ID=ubuntu' /etc/os-release || stop "this script is made for Ubuntu"
command -v systemctl >/dev/null || stop "systemd is missing"

cat <<TEXT
This will be done on $(hostname):
  - install Caddy (web server) and Node.js 22, and run the app at https://$domain
  - close all ports except SSH and the web
  - secrets in $settings, patient data in $data, backups in $backups (kept if they exist)
TEXT
read -r -p "Continue? Type yes: " answer
[[ "$answer" == yes ]] || stop "nothing was changed"

echo "== Programs"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q caddy curl git ufw openssl xz-utils unattended-upgrades

case "$(uname -m)" in x86_64) cpu=x64 ;; aarch64) cpu=arm64 ;; *) stop "unknown processor" ;; esac
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
from=https://nodejs.org/dist/latest-v22.x
curl -fsS "$from/SHASUMS256.txt" -o "$work/sums"
file="$(awk -v end="linux-$cpu.tar.xz" 'substr($2, length($2) - length(end) + 1) == end { print $2 }' "$work/sums")"
[[ -n "$file" ]] || stop "Node.js was not found"
if [[ "$("$node_home/bin/node" --version 2>/dev/null || true)" != "$(cut -d- -f2 <<<"$file")" ]]; then
  curl -fsS "$from/$file" -o "$work/$file"
  (cd "$work" && grep " $file\$" sums | sha256sum -c -)
  mkdir "$work/node" && tar -xJf "$work/$file" -C "$work/node" --strip-components=1 --no-same-owner
  chmod -R a+rX "$work/node"; rm -rf "$node_home.old"; [[ ! -e "$node_home" ]] || mv "$node_home" "$node_home.old"
  mv "$work/node" "$node_home"
fi
export PATH="$node_home/bin:$PATH"

echo "== App"
(cd "$repo" && npm ci --include=dev --no-audit --no-fund && npm run build:node)
id selectcare >/dev/null 2>&1 || useradd --system --home-dir "$data" --shell /usr/sbin/nologin selectcare
install -d -o selectcare -g selectcare -m 700 "$data" "$backups"

if [[ ! -e "$settings" ]]; then
  (umask 077; cat > "$settings" <<TEXT
HOST=127.0.0.1
PORT=3000
PROXY_HOPS=1
SITE_URL=https://$domain
DATA_DIR=$data
BACKUP_DIR=$backups
JWT_SECRET=$(openssl rand -hex 32)
DATA_KEY=$(openssl rand -hex 32)
BACKUP_KEY=$(openssl rand -hex 32)
EHR_BOOTSTRAP_TOKEN=$(openssl rand -hex 32)
TEXT
  )
fi

# The version before stays next to it, to go back.
rm -rf "$app.new"; cp -R "$repo/dist-node" "$app.new"; chmod -R a+rX "$app.new"
rm -rf "$app.old"; [[ ! -e "$app" ]] || mv "$app" "$app.old"
mv "$app.new" "$app"

cat > /etc/systemd/system/selectcare.service <<TEXT
[Unit]
Description=SelectCare OS
After=network-online.target
Wants=network-online.target

[Service]
User=selectcare
Group=selectcare
EnvironmentFile=$settings
WorkingDirectory=$app
ExecStart=$node_home/bin/node $app/server.js
Restart=always
RestartSec=3
UMask=0077
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$data $backups
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
TEXT

# selectcare reset-admin <email>, selectcare restore <backup> <new.db>
cat > /usr/local/bin/selectcare <<TEXT
#!/usr/bin/env bash
[[ \$EUID -eq 0 ]] || { echo "Please run it as root." >&2; exit 1; }
[[ "\${1:-}" =~ ^(reset-admin|restore)\$ ]] || { echo "selectcare reset-admin <email> | selectcare restore <backup> <new.db>" >&2; exit 1; }
set -a; . $settings; set +a
cd $data && exec runuser -u selectcare -- $node_home/bin/node $app/server.js "\$@"
TEXT
chmod 755 /usr/local/bin/selectcare

echo "== Web server and firewall"
install -d -m 755 "$(dirname "$site")"
cat > "$site" <<TEXT
$domain {
	reverse_proxy 127.0.0.1:3000 {
		# Only the visitor's own address, never one that the visitor claims.
		header_up X-Forwarded-For {remote_host}
	}
	request_body {
		max_size 30MB
	}
	encode gzip
}
TEXT
chmod 644 "$site"
grep -qF 'import /etc/caddy/sites/*.caddy' /etc/caddy/Caddyfile || printf '\nimport /etc/caddy/sites/*.caddy\n' >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
for port in $(sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' | sort -u); do ufw allow "$port/tcp" >/dev/null; ssh_open=1; done
if [[ -n "${ssh_open:-}" ]]; then ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null; ufw --force enable; else echo "The SSH port was not found, so the firewall was left alone."; fi

systemctl daemon-reload
systemctl enable selectcare >/dev/null 2>&1
systemctl restart selectcare
systemctl reload-or-restart caddy
for _ in $(seq 60); do curl -fsS -o /dev/null http://127.0.0.1:3000/api/health 2>/dev/null && up=1 && break; sleep 1; done
[[ -n "${up:-}" ]] || stop "the app does not answer. See: journalctl -u selectcare. The version before is in $app.old"

if grep -q '^EHR_BOOTSTRAP_TOKEN=' "$settings"; then
  echo "== First administrator"
  read -r -p "Name of the clinic: " clinic; read -r -p "Your name: " name; read -r -p "Your email: " email
  while :; do read -r -s -p "Password (12 or more characters): " password; echo; read -r -s -p "Again: " again; echo; [[ "$password" == "$again" && ${#password} -ge 12 ]] && break; echo "Too short or not the same."; done
  # shellcheck source=/dev/null
  if (set -a; . "$settings"; set +a; clinic="$clinic" name="$name" email="$email" password="$password" node -e '
    const e = process.env
    fetch("http://127.0.0.1:3000/api/ehr/auth/bootstrap", { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https" }, body: JSON.stringify({ token: e.EHR_BOOTSTRAP_TOKEN, facilityName: e.clinic, country: "DE", name: e.name, email: e.email, password: e.password }) })
      .then(async (r) => { if (!r.ok) { console.error((await r.json().catch(() => ({}))).message || r.status); process.exit(1) } })'); then
    sed -i '/^EHR_BOOTSTRAP_TOKEN=/d' "$settings"; systemctl restart selectcare
  else stop "the administrator was not created. Run the script again."; fi
fi

cat <<TEXT

Done: https://$domain/ehr  (the certificate can take a minute; the address must already point to this server)
Now copy DATA_KEY and BACKUP_KEY from $settings to a safe. Without DATA_KEY the patient data are lost.
TEXT
