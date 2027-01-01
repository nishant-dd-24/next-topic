#!/usr/bin/env python3
"""Searches the whole history for keys, private names, wrong files and wrong authors.

Usage: scan_repo.py [--forbidden FILE]
FILE is the private list on the laptop, one name a line. GitHub's machines run without it, because the list
in a public place would itself give the names away. A list that holds only the word "none" means that the owner
wants no list. Uses nothing outside Python's own library.
"""
import argparse
import pathlib
import re
import subprocess
import sys

SECRETS = {
    "GitHub token": rb"(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}",
    "OpenRouter key": rb"sk-or-v1-[0-9a-f]{40,}",
    "Google key": rb"AIza[0-9A-Za-z_\-]{35}|(?<![0-9A-Za-z_\-])AQ\.[0-9A-Za-z_\-]{40,}",
    "other AI key": rb"sk-(?:ant|proj)-[A-Za-z0-9_\-]{20,}",
    "private key": rb"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----",
    "path on the laptop": rb"/home/[a-z][a-z0-9_-]*/",
}
FILES = re.compile(
    r"(^|/)(\.env[^/]*|[^/]*\.(p12|jks|keystore|pem|apk|aab)|DESIGN-PROPOSAL[^/]*|BUILD-PLAN[^/]*|RISKS\.md|look-\d[^/]*|local\.properties|forbidden\.txt)$",
    re.I,
)
MESSAGE = re.compile(r"^\s*co-authored-by:|(generated|made|written|created) (with|by) .*(claude|codex|gemini|copilot|gpt|cursor|\bAI\b)|\U0001F916", re.I | re.M)
AUTHOR = re.compile(r"^\d+\+[A-Za-z0-9-]+@users\.noreply\.github\.com$|^noreply@github\.com$")


def git(*args, data=None):
    return subprocess.run(["git", *args], input=data, capture_output=True, check=True, timeout=120).stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--forbidden")
    args = parser.parse_args()
    forbidden = []
    if args.forbidden:
        for line in pathlib.Path(args.forbidden).read_text(encoding="utf-8").splitlines():
            if line.strip() and not line.startswith("#"):
                forbidden.append(line.strip().lower().encode())
        if forbidden == [b"none"]:
            print("The owner wants no list of private names: only keys, files, mail addresses and authors are searched")
            forbidden = []
        elif not forbidden:
            print("STOP: the list of private names is empty")
            return 1
        if any(len(word) < 5 for word in forbidden):
            print("STOP: a private name in the list is shorter than 5 letters. It would be found in every picture by accident")
            return 1

    problems = []
    objects = {}
    for line in git("rev-list", "--all", "--objects").decode("utf-8", "replace").splitlines():
        sha, _, path = line.partition(" ")
        if path:
            objects.setdefault(sha, path)
    checked = git("cat-file", "--batch-check=%(objectname) %(objecttype)", data="\n".join(objects).encode()).decode()
    blobs = [line.split()[0] for line in checked.splitlines() if line.endswith(" blob")]
    for path in sorted(set(objects.values())):
        if FILES.search(path):
            problems.append("file that doesn't belong here: " + path)
        for number, word in enumerate(forbidden, 1):
            if word in path.lower().encode():
                problems.append("private name, line %d of the list, in a file name" % number)
    for sha in blobs:
        data = git("cat-file", "blob", sha)
        low = data.lower()
        for label, pattern in SECRETS.items():
            if re.search(pattern, data):
                problems.append("%s in %s (%s)" % (label, objects[sha], sha[:10]))
        for number, word in enumerate(forbidden, 1):
            if word in low:
                problems.append("private name, line %d of the list, in %s (%s)" % (number, objects[sha], sha[:10]))
    commits = 0
    for entry in git("log", "--all", "--format=%H%x1f%ae%x1f%ce%x1f%B%x1e").decode("utf-8", "replace").split("\x1e"):
        if not entry.strip():
            continue
        commits += 1
        sha, author, committer, message = entry.strip("\n").split("\x1f")
        for mail in {author, committer}:
            if not AUTHOR.match(mail):
                problems.append("commit %s shows a mail address that isn't GitHub's no-reply address" % sha[:10])
        if MESSAGE.search(message):
            problems.append("commit %s names a co-author or an AI" % sha[:10])
        for number, word in enumerate(forbidden, 1):
            if word in message.lower().encode():
                problems.append("private name, line %d of the list, in the message of %s" % (number, sha[:10]))

    for each in problems[:50]:
        print("FAIL  " + each)
    print("%d commits and %d files searched, %d problems" % (commits, len(blobs), len(problems)))
    if commits == 0 or not blobs:
        print("STOP: nothing was searched")
        return 1
    if problems:
        print("STOP: don't push. A key that was ever committed counts as stolen: cancel it at the service first.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
