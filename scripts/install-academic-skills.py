#!/usr/bin/env python3
"""Install the two academic skill sets for DeepSeek Harness on macOS or Linux."""

import argparse
import errno
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory


READING = "voidful/academic-skills"
WRITING = "Imbad0202/academic-research-skills"
REVISIONS = {
    READING: "71e9c42c60636602e87985f4306d134a3b63809e",
    WRITING: "97ae9e7961b6efd1faf6b3b9161c8460fa3dccd0",
}
READING_SKILLS = {
    "academic-research": ".",
    "experiment-design": "experiment-design",
    "idea-generation": "idea-generation",
    "paper-reading": "paper-reading",
    "paper-review": "paper-review",
    "paper-writing": "paper-writing",
    "professor-fit-analyzer": "professor-fit-analyser",
    "proof-writer": "proof-writer",
}
WRITING_SKILLS = (
    "academic-paper", "academic-paper-reviewer", "academic-pipeline", "deep-research", "sr-screener",
)


def git(directory, *args):
    return subprocess.check_output(
        ["git", "-c", "core.hooksPath=/dev/null", "-C", str(directory), *args], text=True
    ).strip()


def checkout(library, repository):
    dest = library / repository
    url = f"https://github.com/{repository}.git"
    revision = REVISIONS[repository]
    if not os.path.lexists(dest):
        dest.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=dest.parent) as tmp:
            clone = Path(tmp) / "checkout"
            clone.mkdir()
            git(clone, "init", "--quiet")
            git(clone, "remote", "add", "origin", url)
            git(clone, "fetch", "--quiet", "--no-tags", "--depth=1", "origin", revision)
            git(clone, "checkout", "--quiet", "--detach", revision)
            try:
                clone.rename(dest)
            except OSError as error:
                if error.errno not in (errno.EEXIST, errno.ENOTEMPTY):
                    raise
    if (dest.is_symlink() or not (dest / ".git").is_dir()
            or git(dest, "config", "--get", "remote.origin.url") != url
            or git(dest, "rev-parse", "HEAD") != revision
            or git(dest, "status", "--porcelain", "--untracked-files=all", "--ignored")):
        raise ValueError(f"Expected an unmodified checkout of {repository} at {revision} in {dest}")
    return dest


def install(home, project):
    root = home / "skills"
    reading = checkout(home / "skill-sources", READING)
    writing = checkout(home / "skill-sources", WRITING)
    links = {root / name: reading / folder for name, folder in READING_SKILLS.items()}
    for name in WRITING_SKILLS:
        src, bundle = writing / name, root / name
        if bundle.is_symlink() or (bundle.exists() and not bundle.is_dir()):
            raise ValueError(f"Existing skill conflicts with installation: {bundle}")
        # ARS uses both skill-local resources and paths relative to its repository.
        for target in src.iterdir():
            links[bundle / target.name] = target
        for sibling in ("shared", "scripts", "tools", "docs", *WRITING_SKILLS):
            links.setdefault(bundle / sibling, writing / sibling)

    # Check conflicts before exposing any new skills. A repeated run reuses the links.
    if project:
        local = project / ".dsh" / "skills"
        if local.resolve() != root.resolve():
            for name in (*READING_SKILLS, *WRITING_SKILLS):
                links[local / name] = root / name

    for dest, target in links.items():
        if os.path.lexists(dest) and not (dest.is_symlink() and dest.resolve() == target.resolve()):
            raise ValueError(f"Existing entry conflicts with installation: {dest}")
    for dest, target in links.items():
        dest.parent.mkdir(parents=True, exist_ok=True)
        try:
            dest.symlink_to(os.path.relpath(target, dest.parent), target_is_directory=target.is_dir())
        except FileExistsError:
            if not dest.is_symlink() or dest.resolve() != target.resolve():
                raise
    print(f"Installed {len(READING_SKILLS) + len(WRITING_SKILLS)} skills in {root}")
    if project:
        print(f"Registered project skills in {project / '.dsh' / 'skills'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, help="also register in an existing project directory")
    args = parser.parse_args()
    project = args.project.expanduser().resolve() if args.project is not None else None
    if project is not None and not project.is_dir():
        parser.error("the project directory must already exist")
    home = Path(os.environ.get("DSH_HOME") or Path.home() / ".dsh").expanduser().resolve()
    os.umask(0o077)
    try:
        install(home, project)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Installation failed: {error}\n")
