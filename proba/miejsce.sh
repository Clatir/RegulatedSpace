#!/usr/bin/env bash
# Room and tools on ubuntu-latest: what the runner's image brings and this run does not need goes away.
set -euo pipefail
df -h / /mnt || true; free -g; nproc; ls -la /dev/kvm
sudo rm -rf /usr/share/dotnet /usr/local/lib/android /opt/ghc /opt/hostedtoolcache /usr/share/swift /usr/lib/jvm /opt/microsoft /opt/google /usr/local/share/powershell &
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq qemu-system-x86 qemu-utils ovmf wimtools genisoimage cabextract aria2 samba smbclient python3-pil ffmpeg attr >/dev/null
wait
sudo chmod 666 /dev/kvm
qemu-system-x86_64 --version | head -1
df -h / /mnt || true
d=/proba
if [ "$(df --output=avail /mnt | tail -1)" -gt "$(df --output=avail / | tail -1)" ]; then d=/mnt/proba; fi
sudo mkdir -p "$d"
sudo chown "$USER" "$d"
echo "DYSKI=$d" >>"$GITHUB_ENV"
