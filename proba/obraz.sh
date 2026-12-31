#!/usr/bin/env bash
# The disks of a machine that was shut down, packed for the next job. Usage: obraz.sh <folder with disks>
set -euo pipefail
d=${1:?}
mkdir -p "$d/obraz"
tar -C "$d" --xattrs --acls -cf "$d/obraz/nas.tar" nas
# The disc is no longer needed, and its place is.
rm -f "${d:?}/win.iso"
for n in vars d c; do
  time qemu-img convert -m 8 -W -c -O qcow2 -o compression_type=zstd "$d/$n.qcow2" "$d/obraz/$n.qcow2"
  rm -f "${d:?}/${n:?}.qcow2"
done
chmod -R a+rX "$d/obraz"
ls -la "$d/obraz"
df -h "$d"
