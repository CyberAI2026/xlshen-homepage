#!/usr/bin/env python3
"""Remove identified plaintext certificate versions from a full local homepage mirror."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import re
import struct
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from zlib import crc32


CERTIFICATES = frozenset({
    "dik-outstanding-reviewer-2024.pdf",
    "emerald-information-technology-people-reviewer-2019.pdf",
    "emerald-internet-research-associate-editor-2020.pdf",
    "iconference-finalist-2024.pdf",
    "patent-rcpsp-2021.pdf",
})
DIRECT_RELEASE = "site.zip"
MANIFEST = "release.json"
PART_PATTERN = re.compile(r"release-parts/site\.zip\.part\d{2}\Z")
PART_LENGTH = 8 * 1024 * 1024
ZIP_END = struct.Struct("<4s4H2IH")
ZIP_CENTRAL = struct.Struct("<4s6H3I5H2I")
ZIP_LOCAL = struct.Struct("<4s5H3I2H")
ZIP_DESCRIPTOR = struct.Struct("<3I")
BACKUP_PATTERN = re.compile(r"(refs/heads/homepage-backup/\d{8}T\d{6}Z-\d+-)([0-9a-f]{12})\Z")
PROGRESS_REF = "refs/rewrite-certificates/progress"


def git(*args, data=None, env=None):
    return subprocess.run(
        ["git", *args], input=data, env=env, check=True, stdout=subprocess.PIPE,
    ).stdout


class ObjectReader:
    def __enter__(self):
        self.process = subprocess.Popen(
            ["git", "-c", "core.deltaBaseCacheLimit=256m", "cat-file", "--batch"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        )
        return self

    def __exit__(self, *_):
        self.process.stdin.close()
        self.process.stdout.close()
        self.process.wait()

    def read(self, oid, kind):
        self.process.stdin.write(oid + b"\n")
        self.process.stdin.flush()
        header = self.process.stdout.readline().split()
        if len(header) != 3 or header[:2] != [oid, kind]:
            raise ValueError(f"Unable to read {kind.decode()} {oid.decode()}")
        size = int(header[2])
        data = self.process.stdout.read(size)
        if len(data) != size or self.process.stdout.read(1) != b"\n":
            raise ValueError("Truncated Git object")
        return data


def tree_entries(ref):
    entries = {}
    for item in git("ls-tree", "-r", "-z", ref).split(b"\0")[:-1]:
        metadata, path = item.split(b"\t", 1)
        mode, kind, oid = metadata.split()
        if kind != b"blob":
            raise ValueError(f"Unexpected Git object type {kind!r}")
        entries[path.decode("utf-8")] = (mode, oid)
    return entries


def digest(data):
    return sha256(data).hexdigest()


def safe_certificates(reader, latest):
    protected = set()
    for name in CERTIFICATES:
        _, oid = latest[f"site/assets/{name}"]
        data = reader.read(oid, b"blob")
        encryption = rb"/Encrypt(?=\s|<)\s*(?:<<\s*/Filter\s*/Standard\b|\d+\s+\d+\s+R\b)"
        if not data.startswith(b"%PDF-") or not re.search(encryption, data):
            raise ValueError(f"The latest release fails the encryption check for {name}")
        protected.add(digest(data))
    return protected


def remove_zip_entries(archive, names):
    """Copy the retained members' complete local records and relocate their directory entries."""
    if not names:
        return None
    data = archive.fp.getbuffer()
    offset = archive.start_dir
    central = []
    for info in archive.infolist():
        fields = ZIP_CENTRAL.unpack_from(data, offset)
        size = ZIP_CENTRAL.size + sum(fields[10:13])
        if fields[0] != b"PK\x01\x02" or fields[-1] != info.header_offset or fields[13]:
            raise ValueError("Unexpected ZIP central record")
        central.append((info, offset, size))
        offset += size
    end = ZIP_END.unpack_from(data, offset)
    if (
        end[0] != b"PK\x05\x06" or end[1:5] != (0, 0, len(central), len(central))
        or end[5:7] != (offset - archive.start_dir, archive.start_dir)
        or offset + ZIP_END.size + end[7] != len(data)
    ):
        raise ValueError("Unexpected split, appended or Zip64 archive")

    local_order = sorted((info for info, _, _ in central), key=lambda info: info.header_offset)
    local_offsets = [info.header_offset for info in local_order]
    if not local_offsets or local_offsets[0] != 0 or len(set(local_offsets)) != len(local_offsets):
        raise ValueError("Unexpected ZIP local record positions")
    local_ends = local_offsets[1:] + [archive.start_dir]
    output = BytesIO()
    relocated = {}
    for info, next_offset in zip(local_order, local_ends):
        if info.filename in names:
            continue
        start = info.header_offset
        fields = ZIP_LOCAL.unpack_from(data, start)
        if fields[0] != b"PK\x03\x04" or fields[2:4] != (info.flag_bits, info.compress_type):
            raise ValueError("Unexpected ZIP local record")
        end = start + ZIP_LOCAL.size + fields[9] + fields[10] + info.compress_size
        if info.flag_bits & 8:
            descriptor_values = (info.CRC, info.compress_size, info.file_size)
            if data[end:end + 4] == b"PK\x07\x08" and ZIP_DESCRIPTOR.unpack_from(data, end + 4) == descriptor_values:
                end += 4
            if ZIP_DESCRIPTOR.unpack_from(data, end) != descriptor_values:
                raise ValueError("Unexpected ZIP data descriptor")
            end += ZIP_DESCRIPTOR.size
        if end > next_offset:
            raise ValueError("ZIP local data overlaps the next member")
        relocated[info.filename] = output.tell()
        # Ignore orphaned, no longer listed local records from earlier append-style ZIP edits.
        output.write(data[start:end])

    directory = BytesIO()
    count = 0
    for info, central_start, size in central:
        if info.filename in names:
            continue
        directory.write(data[central_start:central_start + 42])
        directory.write(struct.pack("<I", relocated[info.filename]))
        directory.write(data[central_start + 46:central_start + size])
        count += 1
    directory_start = output.tell()
    output.write(directory.getbuffer())
    output.write(ZIP_END.pack(b"PK\x05\x06", 0, 0, count, count,
                              directory.tell(), directory_start, len(archive.comment)))
    output.write(archive.comment)
    return output.getvalue()


def sanitize_zip(data, protected, unsafe_digests, unsafe_sizes):
    with ZipFile(BytesIO(data)) as archive:
        original_names = archive.namelist()
        if len(original_names) != len(set(original_names)):
            raise ValueError("Unexpected duplicate ZIP entries")
        names = set()
        for info in archive.infolist():
            member = Path(info.filename)
            if member.name.lower() not in CERTIFICATES and (info.file_size, info.CRC) not in unsafe_sizes:
                continue
            contents_sha = digest(archive.read(info))
            if (member.name.lower() in CERTIFICATES or contents_sha in unsafe_digests) and contents_sha not in protected:
                names.add(info.filename)
        updated = remove_zip_entries(archive, names)
    if updated is not None:
        with ZipFile(BytesIO(updated)) as new_archive:
            expected = [name for name in original_names if name not in names]
            if new_archive.namelist() != expected:
                raise ValueError("The rebuilt ZIP has an unexpected member list")
    return updated, len(names)


def write_blob(data):
    return git("-c", "core.compression=1", "hash-object", "-w", "--stdin", data=data).strip()


def replace_tree(tree, changes):
    if not changes:
        return tree
    with TemporaryDirectory() as directory:
        env = os.environ.copy()
        env["GIT_INDEX_FILE"] = str(Path(directory) / "index")
        git("read-tree", tree, env=env)
        records = []
        for path, replacement in changes.items():
            mode, oid = replacement or (b"0", b"0" * 40)
            records.append(mode + b" " + oid + b"\t" + path.encode("utf-8") + b"\0")
        git("update-index", "-z", "--index-info", data=b"".join(records), env=env)
        return git("write-tree", env=env).strip()


def rewrite_commit(original, old_tree, new_tree, mapping):
    headers, message = original.split(b"\n\n", 1)
    groups = re.split(rb"\n(?=[^ ])", headers)
    updated = []
    changed = old_tree != new_tree
    for group in groups:
        field, value = group.split(b" ", 1)
        if field == b"tree":
            value = new_tree
        if field == b"parent":
            rewritten_parent = mapping[value]
            changed |= rewritten_parent != value
            value = rewritten_parent
        updated.append((field, value))
    if not changed:
        return None
    data = b"\n".join(field + b" " + value for field, value in updated
                       if field not in {b"gpgsig", b"gpgsig-sha256", b"mergetag"})
    return git("hash-object", "-t", "commit", "-w", "--stdin", data=data + b"\n\n" + message).strip()


def release_paths(entries):
    parts = sorted(path for path in entries if PART_PATTERN.fullmatch(path))
    if parts and DIRECT_RELEASE in entries:
        raise ValueError("Both tracked release formats exist in the same commit")
    if parts:
        return parts
    return [DIRECT_RELEASE] if DIRECT_RELEASE in entries else []


def archive_replacements(reader, entries, paths, protected, unsafe_digests, unsafe_sizes, cache):
    key = (tuple((path, *entries[path]) for path in paths), entries.get(MANIFEST))
    if key in cache:
        return cache[key]
    contents = [reader.read(entries[path][1], b"blob") for path in paths]
    updated, removed = sanitize_zip(b"".join(contents), protected, unsafe_digests, unsafe_sizes)
    changes = {}
    if updated is not None:
        if paths == [DIRECT_RELEASE]:
            changes[DIRECT_RELEASE] = (entries[DIRECT_RELEASE][0], write_blob(updated))
            manifest = {"file": DIRECT_RELEASE, "sha256": digest(updated)}
        else:
            parts = [updated[offset:offset + PART_LENGTH] for offset in range(0, len(updated), PART_LENGTH)]
            expected_paths = [f"release-parts/site.zip.part{index:02d}" for index in range(1, len(parts) + 1)]
            if expected_paths != paths[:len(parts)]:
                raise ValueError("A historical release had unexpected part paths or part size")
            for path, part in zip(expected_paths, parts):
                changes[path] = (entries[path][0], write_blob(part))
            changes.update((path, None) for path in paths[len(parts):])
            manifest = {
                "file": "site.zip.parts", "size": len(updated),
                "sha256": digest(updated), "parts": [digest(part) for part in parts],
            }
        if MANIFEST not in entries:
            raise ValueError("Targeted data exists in a release without its manifest")
        changes[MANIFEST] = (entries[MANIFEST][0], write_blob((json.dumps(manifest, indent=2) + "\n").encode()))
    cache[key] = (changes, removed)
    return changes, removed


def rewrite_history(main, refs):
    commits = git("rev-list", "--reverse", "--topo-order", *refs.values()).splitlines()
    entries = {oid: tree_entries(oid) for oid in commits}
    mapping = {}
    first_changed = []
    archive_cache = {}
    zip_cache = {}
    raw_files_removed = zip_members_removed = 0
    with ObjectReader() as reader:
        protected = safe_certificates(reader, entries[main])
        possible = {oid for tree in entries.values() for path, (_, oid) in tree.items()
                    if Path(path).name.lower() in CERTIFICATES}
        unsafe = set()
        unsafe_digests = set()
        unsafe_sizes = set()
        for oid in possible:
            data = reader.read(oid, b"blob")
            sha = digest(data)
            if sha not in protected:
                unsafe.add(oid)
                unsafe_digests.add(sha)
                unsafe_sizes.add((len(data), crc32(data)))
        for index, oid in enumerate(commits, start=1):
            original = reader.read(oid, b"commit")
            tree = original.split(b"\n", 1)[0][len(b"tree "):]
            current = entries[oid]
            changes = {path: None for path, (_, item) in current.items() if item in unsafe}
            raw_files_removed += len(changes)
            paths = release_paths(current)
            if paths:
                archive_changes, removed = archive_replacements(
                    reader, current, paths, protected, unsafe_digests, unsafe_sizes, archive_cache,
                )
                changes.update(archive_changes)
                zip_members_removed += removed
            for path, (mode, item) in current.items():
                if path not in paths and path.lower().endswith(".zip"):
                    if item not in zip_cache:
                        data, removed = sanitize_zip(reader.read(item, b"blob"), protected, unsafe_digests, unsafe_sizes)
                        zip_cache[item] = (write_blob(data) if data is not None else None, removed)
                    rewritten, removed = zip_cache[item]
                    if rewritten:
                        changes[path] = (mode, rewritten)
                        zip_members_removed += removed
            if oid == main and changes:
                raise ValueError("Current main does not already contain a safe, intact release")
            new_tree = replace_tree(tree, changes)
            new_commit = rewrite_commit(original, tree, new_tree, mapping)
            mapping[oid] = new_commit or oid
            if changes and not first_changed:
                first_changed.append(oid.decode())
            if index % 24 == 0:
                git("update-ref", PROGRESS_REF, mapping[oid])
                git("-c", "pack.threads=3", "repack", "-d", "-l")
                print(f"Checked {index}/{len(commits)} commits", flush=True)
    return mapping, {
        "commits": len(commits), "changed_commits": sum(old != new for old, new in mapping.items()),
        "raw_files_removed": raw_files_removed, "zip_members_removed": zip_members_removed,
        "old_first_changed_commit": first_changed[0] if first_changed else None,
        "unsafe_blob_ids": sorted(oid.decode() for oid in unsafe),
    }


def build_ref_plan(refs, mapping):
    plan = []
    final_names = set()
    for old_ref, old_oid in sorted(refs.items()):
        new_oid = mapping[old_oid]
        backup = BACKUP_PATTERN.fullmatch(old_ref)
        if old_ref.startswith("refs/heads/homepage-backup/") and (
            not backup or backup[2] != old_oid.decode()[:12]
        ):
            raise ValueError(f"Unrecognized backup branch {old_ref}")
        new_ref = backup[1] + new_oid.decode()[:12] if backup else old_ref
        if new_ref in final_names:
            raise ValueError(f"Two branches would share {new_ref}")
        final_names.add(new_ref)
        plan.append({"old_ref": old_ref, "old_oid": old_oid.decode(),
                     "new_ref": new_ref, "new_oid": new_oid.decode()})
    return plan


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-main", required=True)
    parser.add_argument("--plan", type=Path, required=True)
    args = parser.parse_args()
    if git("rev-parse", "--is-bare-repository").strip() != b"true":
        raise ValueError("Use a new, full bare mirror")
    if git("rev-parse", "--is-shallow-repository").strip() == b"true":
        raise ValueError("A complete mirror is required")
    refs = {name.decode(): oid for oid, name in
            (line.split() for line in git("for-each-ref", "--format=%(objectname) %(refname)").splitlines())}
    if any(not name.startswith("refs/heads/") for name in refs):
        raise ValueError("Unexpected refs must be checked before rewriting")
    main_oid = refs["refs/heads/main"]
    if main_oid.decode() != args.expected_main:
        raise ValueError("Mirrored main does not match the expected release")
    mapping, report = rewrite_history(main_oid, refs)
    plan = build_ref_plan(refs, mapping)
    git("update-ref", PROGRESS_REF, mapping[main_oid])
    git("-c", "pack.threads=3", "repack", "-d", "-l")
    document = {**report, "main_before": main_oid.decode(), "main_after": mapping[main_oid].decode(),
                "ref_plan": plan}
    args.plan.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
    print(f"Commits examined: {report['commits']}; rewritten: {report['changed_commits']}; "
          f"plain certificate files removed: {report['raw_files_removed']}; "
          f"archived certificate entries removed: {report['zip_members_removed']}; "
          f"refs in the plan: {len(plan)}", flush=True)


if __name__ == "__main__":
    main()
