#!/usr/bin/env bash
# One-time setup: Docker Engine in this WSL distro, for the bench sandbox.
#   sudo bash bench/docker/install-docker.sh
# Ubuntu's own packages (docker.io, docker-buildx), the daemon under systemd
# (this distro runs it), and your account in the `docker` group so the harness
# runs docker without sudo. Membership of that group is root-equivalent on
# this distro; it is what using Docker without sudo means.
set -euo pipefail
if [ "$(id -u)" != 0 ]; then echo "run it with sudo: sudo bash $0" >&2; exit 1; fi
user="${SUDO_USER:?run it with sudo from your own account, not as root}"
apt-get update
apt-get install -y docker.io docker-buildx
systemctl enable --now docker
usermod -aG docker "$user"
docker version --format 'docker {{.Server.Version}} is running'
echo "done: $user is in the docker group. Close this shell and open a new one (or: wsl --shutdown, then reopen) before running docker without sudo."
