#!/usr/bin/env python3
"""Refuses an .apk that must not be signed. Usage: check_apk.py FILE --commit SHA --code N --name X.Y.Z [--forbidden FILE]

Prints one line for each check and ends with 0 only if all of them passed.
Reads the compiled manifest itself, because Ubuntu's aapt can't read files made by newer Android tools.
Uses nothing outside Python's own library.
"""
import argparse
import json
import pathlib
import re
import struct
import sys
import zipfile

APP_ID = "app.nexttopic.personal"
MIN_SDK = 33
TARGET_SDK = 36
PERMISSIONS = {"android.permission.INTERNET", APP_ID + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"}
PAGE = "assets/public/index.html"
CONFIG = "assets/capacitor.config.json"
MAX_BYTES = 15_000_000

# Shapes of real secrets. The false ones used in tests all contain the word FALSE-KEY.
SECRETS = {
    "GitHub token": rb"(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}",
    "OpenRouter key": rb"sk-or-v1-[0-9a-f]{40,}",
    "Google key": rb"AIza[0-9A-Za-z_\-]{35}|(?<![0-9A-Za-z_\-])AQ\.[0-9A-Za-z_\-]{40,}",
    "other AI key": rb"sk-(?:ant|proj)-[A-Za-z0-9_\-]{20,}",
    "private key": rb"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----",
    "path on the laptop": rb"/home/[a-z][a-z0-9_-]*/",
    "page with made-up lessons": rb"made-up-lessons",
    "source map": rb"sourceMappingURL=(?!data:,)[^\s\"']+\.map",
}


# Android's own numbers for the attributes that are checked (android.R.attr).
ATTR = {
    0x01010003: "name", 0x0101000F: "debuggable", 0x0101020C: "minSdkVersion", 0x0101021B: "versionCode",
    0x0101021C: "versionName", 0x01010270: "targetSdkVersion", 0x01010272: "testOnly", 0x01010280: "allowBackup",
    0x010104EC: "usesCleartextTraffic", 0x0101063E: "dataExtractionRules",
}


def read_manifest(data):
    """Returns [(tag, {attribute: value})] of a compiled AndroidManifest.xml. True and false come back as such."""
    kind, header, size = struct.unpack_from("<HHI", data, 0)
    if kind != 0x0003 or size > len(data):
        raise SystemExit("STOP: the manifest has an unknown form")
    texts, ids, tags = [], [], []
    at = header
    while at + 8 <= size:
        kind, header, length = struct.unpack_from("<HHI", data, at)
        if length < 8 or at + length > size:
            raise SystemExit("STOP: the manifest is damaged")
        if kind == 0x0001:  # all texts
            count, _, flags, start, _ = struct.unpack_from("<5I", data, at + 8)
            for index in range(count):
                pos = at + start + struct.unpack_from("<I", data, at + header + 4 * index)[0]
                if flags & 0x100:  # UTF-8: length in letters, then in bytes
                    pos += 2 if data[pos] & 0x80 else 1
                    n = data[pos]
                    pos += 1
                    if n & 0x80:
                        n = (n & 0x7F) << 8 | data[pos]
                        pos += 1
                    texts.append(data[pos:pos + n].decode("utf-8", "replace"))
                else:
                    n = struct.unpack_from("<H", data, pos)[0]
                    pos += 2
                    if n & 0x8000:
                        n = (n & 0x7FFF) << 16 | struct.unpack_from("<H", data, pos)[0]
                        pos += 2
                    texts.append(data[pos:pos + 2 * n].decode("utf-16-le", "replace"))
        elif kind == 0x0180:  # numbers of the attributes
            ids = list(struct.unpack_from("<%dI" % ((length - header) // 4), data, at + header))
        elif kind == 0x0102:  # an opening tag
            body = at + header
            _, name, first, step, count = struct.unpack_from("<IIHHH", data, body)
            found = {}
            for index in range(count):
                _, key, raw, _, _, form, value = struct.unpack_from("<IIIHBBI", data, body + first + step * index)
                number = ids[key] if key < len(ids) else 0
                label = ATTR.get(number, texts[key])
                if form == 0x03:
                    found[label] = texts[value]
                elif form == 0x12:
                    found[label] = value != 0
                elif form == 0x01:
                    found[label] = "@%08x" % value
                else:
                    found[label] = value
            tags.append((texts[name], found))
        at += length
    return tags


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("apk")
    parser.add_argument("--commit", required=True)
    parser.add_argument("--code", required=True, type=int)
    parser.add_argument("--name", required=True)
    parser.add_argument("--forbidden", help="private list, one name a line, kept outside the repository")
    args = parser.parse_args()

    failed = []

    def check(label, ok, seen=""):
        print(("ok    " if ok else "FAIL  ") + label + ("" if ok or seen == "" else "  -> " + str(seen)[:200]))
        if not ok:
            failed.append(label)

    with zipfile.ZipFile(args.apk) as archive:
        tags = read_manifest(archive.read("AndroidManifest.xml"))
    root = tags[0][1]
    sdk = {k: v for tag, found in tags if tag == "uses-sdk" for k, v in found.items()}
    application = next((found for tag, found in tags if tag == "application"), {})
    asked = {str(found.get("name")) for tag, found in tags if tag.startswith("uses-permission")}
    check("identifier is " + APP_ID, root.get("package") == APP_ID, root.get("package"))
    check("version number is %d" % args.code, root.get("versionCode") == args.code, root.get("versionCode"))
    check("version name is " + args.name, root.get("versionName") == args.name, root.get("versionName"))
    check("smallest Android is %d" % MIN_SDK, sdk.get("minSdkVersion") == MIN_SDK, sdk.get("minSdkVersion"))
    check("built for Android API %d" % TARGET_SDK, sdk.get("targetSdkVersion") == TARGET_SDK, sdk.get("targetSdkVersion"))
    check("asks for internet access only", asked <= PERMISSIONS and "android.permission.INTERNET" in asked, sorted(asked))
    check("not a test version", application.get("debuggable", False) is False and application.get("testOnly", False) is False)
    check("Android backup is off", application.get("allowBackup") is False, application.get("allowBackup", "not set"))
    check("backup rules are named", str(application.get("dataExtractionRules", "")).startswith("@"))
    check("no unencrypted connections", application.get("usesCleartextTraffic") is False, application.get("usesCleartextTraffic", "not set"))

    with zipfile.ZipFile(args.apk) as archive:
        names = archive.namelist()
        check("no name twice", len(names) == len(set(names)))
        check("page is inside", PAGE in names)
        config = json.loads(archive.read(CONFIG)) if CONFIG in names else {}
        check("logging is off", config.get("loggingBehavior") == "none", config.get("loggingBehavior"))
        android = config.get("android", {})
        check("page can't be debugged", android.get("webContentsDebuggingEnabled") is False, android)
        server = config.get("server", {})
        check("loads nothing from outside", "url" not in server and not server.get("allowNavigation") and not server.get("cleartext"), server)
        check("inner address unchanged", server.get("hostname", "localhost") == "localhost" and server.get("androidScheme", "https") == "https", server)
        check("Capacitor doesn't take over requests", not config.get("plugins", {}).get("CapacitorHttp", {}).get("enabled"))
        scripts = b"".join(archive.read(n) for n in names if n.startswith("assets/public/") and n.endswith(".js"))
        check("page belongs to commit " + args.commit[:12], args.commit.encode() in scripts)
        check("no source maps", not any(n.endswith(".map") for n in names))
        forbidden = []
        if args.forbidden:
            for line in pathlib.Path(args.forbidden).read_text(encoding="utf-8").splitlines():
                if line.strip() and not line.startswith("#"):
                    forbidden.append(line.strip().lower().encode())
            check("list of private names isn't empty, and none is shorter than 5 letters", forbidden == [b"none"] or (bool(forbidden) and all(len(w) >= 5 for w in forbidden)))
            forbidden = [] if forbidden == [b"none"] else forbidden
        for name in names:
            data = archive.read(name)
            for label, pattern in SECRETS.items():
                if re.search(pattern, data):
                    check("no " + label + " in " + name, False)
            low = data.lower() + name.lower().encode()
            for number, word in enumerate(forbidden, 1):
                if word in low or word.decode().encode("utf-16-le") in low:
                    check("private name, line %d of the list, in %s" % (number, name), False)
    size = pathlib.Path(args.apk).stat().st_size
    check("smaller than 15 MB", size < MAX_BYTES, size)

    if failed:
        print("\nSTOP: %d of the checks failed. Don't sign this file." % len(failed))
        return 1
    print("\nAll checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
