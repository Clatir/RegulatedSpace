#!/usr/bin/env python3
"""A third opinion on an image: what the ntfs-3g driver shows for every file, against the second scanner. Linux, root.

  python3 widok_ntfs3g.py <image> <second.json made with --pliki>

Prints JSON: how many things were compared, what differs, and what cannot be compared and why. `stat` gives the blocks of
one stream only, so each stream is asked for on its own:
  - a file: st_blocks × 512 = clusters of the unnamed $DATA, st_size = its length, st_ino = the number of the record;
  - a stream `file:name`: the same for a named $DATA;
  - a folder: st_blocks × 512 = clusters of its $INDEX_ALLOCATION.
It does not show: data kept in the record (it reports a few bytes as blocks, the scanner 0), $EA, reparse data, attribute
lists, the bitmap of an index, $Extend, files without a folder, and what lies behind a reparse tag it does not know.
"""
import json
import os
import resource
import stat
import subprocess
import sys
import tempfile
import time
from collections import Counter

DATA, INDEX_ALLOCATION = 0x80, 0xA0


def text(name):
    return name.decode('utf-8', 'surrogatepass')


def look(folder, files, cluster):
    """Compares everything below a mounted folder with {path: file of the JSON}."""
    compared, skipped, different, seen, closed = Counter(), Counter(), [], set(), []
    waiting = [('', os.open(folder, os.O_RDONLY))]
    while waiting:
        path, at = waiting.pop()
        for name in os.listdir(at):
            name = os.fsencode(name)
            full = path + '\\' + text(name)
            file = files.get(full)
            seen.add(full)
            try:
                status = os.lstat(name, dir_fd=at)
            except OSError:
                # The scanner must not have it either: a damaged record.
                skipped['rekord nieczytelny także dla sterownika'] += 1
                if file is not None:
                    different.append([full, 'odczyt', 'jest', 'nieczytelny'])
                continue
            if file is None:
                different.append([full, 'nazwa', 'nie ma', 'jest'])
                continue
            check(full, 'rekord', file['rekord'], status.st_ino, compared, different)
            clusters = {(kind, stream): size for kind, stream, size in file['atrybuty']}
            if stat.S_ISDIR(status.st_mode) != file['folder']:
                closed.append(full + '\\')
                skipped['folder albo plik ze znacznikiem, którego sterownik nie zna'] += 1
                continue
            if file['folder']:
                if (INDEX_ALLOCATION, '$I30') in clusters:
                    check(full, 'klastry indeksu', clusters[INDEX_ALLOCATION, '$I30'], status.st_blocks * 512, compared, different)
                waiting.append((full, os.open(name, os.O_RDONLY, dir_fd=at)))
            elif not file['glowna']:
                skipped['dodatkowa nazwa: klastry stoją przy głównej'] += 1
            elif not stat.S_ISREG(status.st_mode):
                skipped['dowiązanie albo znacznik, którego sterownik nie zna'] += 1
                continue
            else:
                check(full, 'długość', file['rozmiar'], status.st_size, compared, different)
                if (DATA, '') in clusters:
                    check(full, 'klastry danych', clusters[DATA, ''], status.st_blocks * 512, compared, different)
                else:
                    skipped['dane w rekordzie'] += 1
            for (kind, stream), size in clusters.items():
                if kind == DATA and stream:
                    status = os.stat(name + b':' + stream.encode('utf-8', 'surrogatepass'), dir_fd=at)
                    if size < status.st_blocks * 512 == -(-status.st_size // cluster) * cluster:
                        skipped['rzadki strumień: sterownik podaje jego długość zamiast klastrów'] += 1
                    else:
                        check(full + ':' + stream, 'klastry strumienia', size, status.st_blocks * 512, compared, different)
        os.close(at)
    for path in files.keys() - seen:
        if path.startswith('\\(bez folderu)\\'):
            skipped['plik bez folderu'] += 1
        elif path.startswith(tuple(closed)):
            skipped['zawartość folderu ze znacznikiem, którego sterownik nie zna'] += 1
        else:
            different.append([path, 'nazwa', 'jest', 'nie ma'])
    return compared, skipped, different


def check(path, what, ours, theirs, compared, different):
    compared[what] += 1
    if ours != theirs:
        different.append([path, what, ours, theirs])


def main(argv):
    image, result = argv
    with open(result, encoding='ascii') as f:
        result = json.load(f)
    files = {f['sciezka']: f for f in result['pliki']}
    # One open folder for each level that still waits: some images are very deep.
    resource.setrlimit(resource.RLIMIT_NOFILE, (resource.getrlimit(resource.RLIMIT_NOFILE)[1],) * 2)
    folder = tempfile.mkdtemp(prefix='rs-ntfs-')
    subprocess.run(['ntfs-3g', '-o', 'ro,streams_interface=windows', image, folder], check=True)
    try:
        compared, skipped, different = look(folder, files, result['wolumin']['klaster'])
    finally:
        for attempt in range(50):
            # After a failure folders are still open; -l lets the driver end together with this process.
            if subprocess.run(['umount', *(['-l'] if attempt == 49 else []), folder], stderr=subprocess.DEVNULL).returncode == 0:
                break
            time.sleep(0.1)
        os.rmdir(folder)
    print(json.dumps({'porownane': compared, 'nieporownywalne': skipped, 'rozne': different[:50], 'roznic': len(different)}, indent=1))
    return 1 if different else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
