#!/usr/bin/env bash
# The network share of machine A: Samba on the machine under it, seen from Windows as \\nas\dane (10.0.2.2). A stand-in for a
# small NAS: files on ext4, no recycle bin of its own. Usage: samba.sh <folder>
set -euo pipefail
d=${1:?}
if [ -f "$d/nas.tar" ]; then tar -C "$d" --xattrs --acls -xf "$d/nas.tar"; fi
id nas >/dev/null 2>&1 || useradd -M nas
mkdir -p "$d/nas"
chown nas "$d/nas"
chmod 755 "$d" "$d/nas"
cat >/etc/samba/smb.conf <<C
[global]
  server string = NAS
  netbios name = NAS
  security = user
  map to guest = Never
  server signing = mandatory
  vfs objects = acl_xattr streams_xattr
  ea support = yes
  store dos attributes = yes
  map archive = no
  map hidden = no
  map system = no
  map readonly = no
[dane]
  path = $d/nas
  read only = no
  valid users = nas
C
printf 'nas12345\nnas12345\n' | smbpasswd -s -a nas
systemctl restart smbd
testparm -s 2>/dev/null | tail -5
