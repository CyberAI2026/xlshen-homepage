#!/usr/bin/env python3
"""Apply the verified homepage history plan to a remote with one leased Git push."""

import argparse
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


def run(args, env=None):
    return subprocess.run(["git", *args], env=env, capture_output=True, check=False)


def remote_refs(remote, env):
    result = run(["ls-remote", "--refs", remote], env)
    if result.returncode:
        raise RuntimeError("Unable to verify the remote's branch state.")
    return {name: oid for oid, name in (line.split() for line in result.stdout.decode().splitlines())}


def publish(remote, document, env):
    plan = document["ref_plan"]
    old = {entry["old_ref"]: entry["old_oid"] for entry in plan}
    new = {entry["new_ref"]: entry["new_oid"] for entry in plan}
    if len(old) != len(plan) or len(new) != len(plan) or "refs/heads/main" not in new:
        raise RuntimeError("The replacement branch plan is incomplete.")
    if remote_refs(remote, env) != old:
        raise RuntimeError("Remote refs changed after the mirror was fetched; replan before pushing.")
    refs = [new[ref] for ref in sorted(new)]
    reachable = run(["rev-list", "--objects", *refs])
    if reachable.returncode:
        raise RuntimeError("Unable to independently verify the replacement history.")
    prohibited = set(document["unsafe_blob_ids"])
    if any(line.split()[0] in prohibited for line in reachable.stdout.decode().splitlines()):
        raise RuntimeError("A plaintext certificate remains reachable in the planned history.")
    trees = [run(["rev-parse", f"{oid}^{{tree}}"]) for oid in (old["refs/heads/main"], new["refs/heads/main"])]
    if any(result.returncode for result in trees) or trees[0].stdout != trees[1].stdout:
        raise RuntimeError("The planned main branch would change current site contents.")

    leases = []
    specifications = []
    for ref in sorted(old.keys() | new.keys()):
        expected = old.get(ref, "")
        desired = new.get(ref, "")
        if expected != desired:
            leases.append(f"--force-with-lease={ref}:{expected}")
            specifications.append(f"{desired}:{ref}")
    if not specifications:
        print(f"All {len(new)} remote refs already match the sanitized mirror.")
        return

    result = run(["push", "--atomic", *leases, remote, *specifications], env)
    if result.returncode:
        diagnostics = (result.stdout + result.stderr).lower()
        if b"workflow" in diagnostics and b"permission" in diagnostics:
            reason = "credentials lack permission to update workflow history"
        elif any(fragment in diagnostics for fragment in (b"protected branch", b"gh006", b"gh013")):
            reason = "a remote branch rule blocked the change"
        elif b"stale info" in diagnostics or b"fetch first" in diagnostics:
            reason = "a branch changed after the preflight verification"
        elif b"authentication failed" in diagnostics or b"could not read username" in diagnostics:
            reason = "the remote did not accept the configured credentials"
        elif b"pack exceeds" in diagnostics or b"maximum allowed size" in diagnostics:
            reason = "the rewritten pack exceeded the remote limit"
        else:
            reason = "the remote did not accept the update"
        raise RuntimeError(f"Atomic push failed: {reason}.")
    if remote_refs(remote, env) != new:
        raise RuntimeError("Push accepted, but the remote refs require another verification.")
    print(f"Verified {len(new)} sanitized public refs in one atomic push.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--remote", required=True)
    parser.add_argument("--plan", type=Path, required=True)
    args = parser.parse_args()
    document = json.loads(args.plan.read_text(encoding="utf-8"))
    env = os.environ.copy()
    with TemporaryDirectory() as directory:
        if env.get("GH_TOKEN"):
            askpass = Path(directory) / "github-askpass"
            askpass.write_text(
                "#!/bin/sh\n"
                'case "$1" in\n'
                '  *Username*) printf "%s\\n" x-access-token ;;\n'
                '  *Password*) printf "%s\\n" "$GH_TOKEN" ;;\n'
                '  *) exit 1 ;;\n'
                'esac\n',
                encoding="utf-8",
            )
            askpass.chmod(0o700)
            env.update(GIT_ASKPASS=str(askpass), GIT_TERMINAL_PROMPT="0", LC_ALL="C")
        publish(args.remote, document, env)


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        raise SystemExit(str(error))
