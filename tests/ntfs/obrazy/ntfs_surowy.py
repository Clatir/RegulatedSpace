"""What a mounted NTFS does not allow: files inside $Extend, attributes of any type, and damage.

`Library` calls libntfs-3g, the library behind the ntfs-3g driver, on an image that is not mounted. `Raw` changes the bytes
of single records. Neither shares any code with the scanners that the images test.
"""
import ctypes
import os
import struct

S_IFREG, S_IFDIR = 0o100000, 0o040000


def utf16(text):
    return text.encode('utf-16-le', 'surrogatepass')


class Library:
    def __init__(self, image):
        self.lib = lib = ctypes.CDLL('libntfs-3g.so.89', use_errno=True)
        p, s, i, u, q = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int, ctypes.c_uint, ctypes.c_int64
        for name, result, arguments in [
            ('ntfs_mount', p, [s, ctypes.c_ulong]), ('ntfs_umount', i, [p, i]), ('ntfs_pathname_to_inode', p, [p, p, s]),
            ('ntfs_create', p, [p, u, s, ctypes.c_uint8, u]), ('ntfs_link', i, [p, p, s, ctypes.c_uint8]), ('ntfs_inode_close', i, [p]),
            ('ntfs_attr_add', i, [p, u, s, ctypes.c_uint8, s, q]), ('ntfs_attr_open', p, [p, u, s, u]), ('ntfs_attr_close', None, [p]),
            ('ntfs_attr_pwrite', q, [p, q, q, s]), ('ntfs_attr_truncate', i, [p, q]), ('ntfs_index_remove', i, [p, p, s, i])
        ]:
            f = getattr(lib, name)
            f.restype, f.argtypes = result, arguments
        self.volume = self.check(lib.ntfs_mount(os.fsencode(image), 0), 'ntfs_mount')

    @staticmethod
    def check(value, what):
        if value is None or isinstance(value, int) and value < 0:
            raise OSError(ctypes.get_errno(), '%s: %s' % (what, os.strerror(ctypes.get_errno())))
        return value

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.check(self.lib.ntfs_umount(self.volume, 0), 'ntfs_umount')

    def open(self, path):
        return self.check(self.lib.ntfs_pathname_to_inode(self.volume, None, path.encode()), path)

    def close(self, inode):
        self.check(self.lib.ntfs_inode_close(inode), 'ntfs_inode_close')

    def create(self, folder, name, is_folder=False):
        parent = self.open(folder)
        inode = self.check(self.lib.ntfs_create(parent, 0, utf16(name), len(utf16(name)) // 2, S_IFDIR if is_folder else S_IFREG), name)
        self.close(inode)
        self.close(parent)
        return (folder.rstrip('/') + '/' + name)

    def link(self, path, folder, name):
        inode, parent = self.open(path), self.open(folder)
        self.check(self.lib.ntfs_link(inode, parent, utf16(name), len(utf16(name)) // 2), name)
        self.close(parent)
        self.close(inode)

    def write(self, path, kind, name, data, at=0):
        """Writes data to an attribute, which is made when the file does not have it. What lies before `at` is a hole."""
        inode, wide = self.open(path), utf16(name) or None
        attribute = self.lib.ntfs_attr_open(inode, kind, wide, len(name))
        if not attribute:
            self.check(self.lib.ntfs_attr_add(inode, kind, wide, len(name), None, 0), 'ntfs_attr_add')
            attribute = self.check(self.lib.ntfs_attr_open(inode, kind, wide, len(name)), 'ntfs_attr_open')
        if at:
            self.check(self.lib.ntfs_attr_truncate(attribute, at), 'ntfs_attr_truncate')
        if data and self.check(self.lib.ntfs_attr_pwrite(attribute, at, len(data), data), 'ntfs_attr_pwrite') != len(data):
            raise OSError('zapisano tylko część atrybutu')
        self.lib.ntfs_attr_close(attribute)
        self.close(inode)

    def forget(self, folder, path, key):
        """Takes a name out of the index of its folder; the file itself does not change."""
        inode, parent = self.open(path), self.open(folder)
        self.check(self.lib.ntfs_index_remove(parent, inode, key, len(key)), 'ntfs_index_remove')
        self.close(parent)
        self.close(inode)


class Raw:
    """Reads and writes single records of an image whose $MFT has no attribute list."""

    def __init__(self, image):
        self.file = open(image, 'r+b')
        boot = self.at(0, 512)
        sector, per_cluster, per_record = struct.unpack_from('<H', boot, 11)[0], boot[13], struct.unpack_from('<b', boot, 64)[0]
        self.cluster = sector * (per_cluster if per_cluster <= 128 else 1 << (256 - per_cluster))
        self.clusters = struct.unpack_from('<Q', boot, 40)[0] * sector // self.cluster
        self.size = per_record * self.cluster if per_record > 0 else 1 << -per_record
        self.start, self.mirror = (n * self.cluster for n in struct.unpack_from('<QQ', boot, 48))
        self.runs = [(0, self.start // self.cluster, 1 << 40)]
        self.runs = self.runs_of(self.read(0), 0x80, '')

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.file.close()

    def at(self, offset, length):
        self.file.seek(offset)
        return self.file.read(length)

    def place(self, number):
        offset = number * self.size
        for vcn, lcn, length in self.runs:
            if vcn * self.cluster <= offset < (vcn + length) * self.cluster:
                return (lcn - vcn) * self.cluster + offset
        raise ValueError('rekordu %d nie ma' % number)

    def read(self, number):
        b = bytearray(self.at(self.place(number), self.size))
        at, count = struct.unpack_from('<HH', b, 4)
        for i in range(1, count):
            b[i * 512 - 2:i * 512] = b[at + 2 * i:at + 2 * i + 2]
        return b

    def write(self, number, b):
        b = bytearray(b)
        at, count = struct.unpack_from('<HH', b, 4)
        for i in range(1, count):
            b[at + 2 * i:at + 2 * i + 2] = b[i * 512 - 2:i * 512]
            b[i * 512 - 2:i * 512] = b[at:at + 2]
        self.write_bytes(self.place(number), b)
        if number < 4:
            self.write_bytes(self.mirror + number * self.size, b)

    def write_bytes(self, offset, b):
        self.file.seek(offset)
        self.file.write(b)

    @staticmethod
    def attributes(b):
        """(type, name, offset, length) of each attribute of a record."""
        at = struct.unpack_from('<H', b, 20)[0]
        while struct.unpack_from('<I', b, at)[0] != 0xFFFFFFFF:
            kind, length = struct.unpack_from('<II', b, at)
            start = at + struct.unpack_from('<H', b, at + 10)[0]
            yield kind, b[start:start + 2 * b[at + 9]].decode('utf-16-le'), at, length
            at += length

    def find(self, b, kind, name=''):
        return next((at, length) for k, n, at, length in self.attributes(b) if (k, n) == (kind, name))

    def runs_of(self, b, kind, name):
        at = self.find(b, kind, name)[0]
        at += struct.unpack_from('<H', b, at + 32)[0]
        out, vcn, lcn = [], 0, 0
        while b[at]:
            n, m = b[at] & 15, b[at] >> 4
            length = int.from_bytes(b[at + 1:at + 1 + n], 'little', signed=True)
            if m:
                lcn += int.from_bytes(b[at + 1 + n:at + 1 + n + m], 'little', signed=True)
                out.append((vcn, lcn, length))
            vcn, at = vcn + length, at + 1 + n + m
        return out

    @staticmethod
    def pack_runs(runs):
        """[(lcn or None, length)] → mapping pairs."""
        def number(n):
            size = 1
            while not -(1 << (8 * size - 1)) <= n < 1 << (8 * size - 1):
                size += 1
            return n.to_bytes(size, 'little', signed=True)

        out, last = b'', 0
        for lcn, length in runs:
            size, offset = number(length), b'' if lcn is None else number(lcn - last)
            out += bytes([len(size) | len(offset) << 4]) + size + offset
            last = last if lcn is None else lcn
        return out + b'\0'

    def replace_runs(self, b, kind, name, runs):
        """The record with new mapping pairs in one attribute; the attributes after it move."""
        at, length = self.find(b, kind, name)
        start = struct.unpack_from('<H', b, at + 32)[0]
        attribute = bytes(b[at:at + start]) + self.pack_runs(runs)
        attribute += bytes(-len(attribute) % 8)
        used = struct.unpack_from('<I', b, 24)[0]
        out = b[:at] + bytearray(attribute) + b[at + length:used]
        struct.pack_into('<I', out, at + 4, len(attribute))
        struct.pack_into('<I', out, 24, len(out))
        if len(out) > self.size:
            raise ValueError('rekord jest za mały')
        return out + bytes(self.size - len(out))

    def list_into_record(self, number):
        """Moves the attribute list of a file from its clusters into the record, where Windows keeps a short one and ntfs-3g
        never does. False: the file has no list, or the record has no room for it."""
        b = self.read(number)
        found = [(at, length) for kind, _, at, length in self.attributes(b) if kind == 0x20 and b[at + 8]]
        if not found:
            return False
        at, length = found[0]
        size = struct.unpack_from('<Q', b, at + 48)[0]
        runs = self.runs_of(b, 0x20, '')
        value = b''.join(self.at(lcn * self.cluster, count * self.cluster) for _, lcn, count in runs)[:size]
        attribute = bytes(b[at:at + 8]) + struct.pack('<BBHHHIHH', 0, 0, 24, 0, struct.unpack_from('<H', b, at + 14)[0], size, 24, 0) + value
        attribute += bytes(-len(attribute) % 8)
        used = struct.unpack_from('<I', b, 24)[0]
        out = b[:at] + bytearray(attribute) + b[at + length:used]
        if len(out) > self.size:
            return False
        struct.pack_into('<I', out, at + 4, len(attribute))
        struct.pack_into('<I', out, 24, len(out))
        self.write(number, out + bytes(self.size - len(out)))
        for _, lcn, count in runs:
            for bit in range(lcn, lcn + count):
                self.set_bit(6, 0x80, bit, 0)
        return True

    def name(self, number, wanted=None):
        """(offset, bytes) of the value of a $FILE_NAME; `wanted` when there are several, because their order in the record
        depends on the times they were made."""
        b = self.read(number)
        for kind, _, at, _ in self.attributes(b):
            if kind == 0x30:
                at += struct.unpack_from('<H', b, at + 20)[0]
                value = bytes(b[at:at + 66 + 2 * b[at + 64]])
                if wanted is None or value[66:] == utf16(wanted):
                    return at, value
        raise ValueError('rekord %d nie ma nazwy %s' % (number, wanted))

    def set_bit(self, number, kind, bit, value):
        """One bit of $MFT:$BITMAP (0, 0xB0) or $Bitmap (6, 0x80)."""
        b = self.read(number)
        at = self.find(b, kind)[0]
        if not b[at + 8]:
            offset = at + struct.unpack_from('<H', b, at + 20)[0] + (bit >> 3)
            b[offset] = b[offset] & ~(1 << (bit & 7)) | value << (bit & 7)
            return self.write(number, b)
        for vcn, lcn, length in self.runs_of(b, kind, ''):
            if vcn * self.cluster <= bit >> 3 < (vcn + length) * self.cluster:
                offset = (lcn - vcn) * self.cluster + (bit >> 3)
                self.write_bytes(offset, bytes([self.at(offset, 1)[0] & ~(1 << (bit & 7)) | value << (bit & 7)]))
