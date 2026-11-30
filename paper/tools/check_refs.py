#!/usr/bin/env python3
"""Deterministic reference checker for the mapping_curiosity paper.

Offline checks (always run, no network, same result every time):
  - every \\cite key in paper/*.tex exists in refs.bib
  - no duplicate keys in refs.bib
  - every entry has the required fields for its type
  - every entry has a DOI or a URL; DOIs are well-formed (10.xxxx/...), no "https://doi.org/" prefix
  - warns about bib entries that are never cited

Online checks (--online): resolve each DOI via https://doi.org and each URL with an HTTP request.

Exit code 0 = clean, 1 = errors. Standard library only.
"""
import re
import sys
import pathlib
import urllib.parse
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
PAPER = HERE.parent
BIB = PAPER / "refs.bib"

REQUIRED = {
    "article": ["author", "title", "journal", "year"],
    "inproceedings": ["author", "title", "booktitle", "year"],
    "book": ["author", "title", "publisher", "year"],
    "misc": ["author", "title", "year"],
}
DOI_RE = re.compile(r"^10\.\d{4,9}/\S+$")


def parse_bib(text):
    entries, errors = {}, []
    for m in re.finditer(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", text):
        etype, key = m.group(1).lower(), m.group(2)
        # grab the body up to the matching closing brace
        depth, i = 1, m.end()
        while i < len(text) and depth:
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        body = text[m.end(): i - 1]
        fields = {}
        for fm in re.finditer(r"(\w+)\s*=\s*\{((?:[^{}]|\{[^{}]*\})*)\}", body):
            fields[fm.group(1).lower()] = fm.group(2).strip()
        if key in entries:
            errors.append(f"duplicate key: {key}")
        entries[key] = (etype, fields)
    return entries, errors


def cited_keys():
    keys = {}
    for tex in sorted(PAPER.glob("*.tex")):
        for m in re.finditer(r"\\cite[pt]?\*?(?:\[[^\]]*\])?\{([^}]*)\}", tex.read_text()):
            for k in m.group(1).split(","):
                keys.setdefault(k.strip(), tex.name)
    return keys


def doi_exists(doi):
    """Ask the DOI registry itself (no publisher involved): responseCode 1 means the DOI is registered."""
    import json
    url = f"https://doi.org/api/handles/{urllib.parse.quote(doi)}"
    req = urllib.request.Request(url, headers={"User-Agent": "mapping-curiosity-refcheck/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r).get("responseCode") == 1
    except urllib.error.HTTPError as e:
        return False if e.code == 404 else None
    except Exception:
        return None


def check_online(entries):
    errors = []
    for key, (_, f) in sorted(entries.items()):
        if "doi" in f:
            ok = doi_exists(f["doi"])
            if ok is True:
                print(f"  ok  {key} -> DOI registered")
            elif ok is False:
                errors.append(f"{key}: DOI {f['doi']} is not registered at doi.org")
            else:
                errors.append(f"{key}: could not query doi.org for {f['doi']}")
            continue
        target = f.get("url")
        if not target:
            continue
        req = urllib.request.Request(target, method="HEAD", headers={"User-Agent": "mapping-curiosity-refcheck/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                code = r.status
        except urllib.error.HTTPError as e:
            code = e.code
        except Exception as e:  # network errors
            errors.append(f"{key}: could not reach {target} ({e.__class__.__name__})")
            continue
        # publishers often block HEAD or bots (403/405/418/429) even when the DOI resolves
        if code >= 400 and code not in (403, 405, 418, 429):
            errors.append(f"{key}: {target} returned HTTP {code}")
        else:
            print(f"  ok  {key} -> {code}")
    return errors


def main():
    online = "--online" in sys.argv
    entries, errors = parse_bib(BIB.read_text())
    warnings = []
    for key, (etype, f) in sorted(entries.items()):
        for field in REQUIRED.get(etype, ["author", "title", "year"]):
            if not f.get(field):
                errors.append(f"{key}: missing field '{field}'")
        if not f.get("doi") and not f.get("url"):
            errors.append(f"{key}: needs a doi or url")
        if f.get("doi") and not DOI_RE.match(f["doi"]):
            errors.append(f"{key}: malformed doi '{f['doi']}' (use the bare 10.xxxx/... form)")
        if f.get("year") and not re.fullmatch(r"\d{4}", f["year"]):
            errors.append(f"{key}: year should be four digits")
    cited = cited_keys()
    for k, src in sorted(cited.items()):
        if k not in entries:
            errors.append(f"{src}: \\cite{{{k}}} has no entry in refs.bib")
    for k in sorted(set(entries) - set(cited)):
        warnings.append(f"{k}: in refs.bib but never cited")
    if online:
        print("Resolving DOIs and URLs...")
        errors += check_online(entries)
    for w in warnings:
        print("warning:", w)
    for e in errors:
        print("ERROR:", e)
    print(f"{len(entries)} entries, {len(cited)} cited keys, {len(errors)} errors, {len(warnings)} warnings")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
