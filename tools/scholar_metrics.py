#!/usr/bin/env python3
"""Refresh only the public statistics on Xiao-Liang Shen's Google Scholar profile."""
import argparse
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.error import URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

AUTHOR = "AXHR1g8AAAAJ"
ORIGIN = "https://scholar.google.com"
PROFILE_PATH = "/citations?user=" + AUTHOR
AGENT = "xlshen-metrics"
BEIJING = timezone(timedelta(hours=8))
VOID = set("area base br col embed hr img input link meta param source track wbr".split())


def robots_allows(contents):
    groups, agents, rules = [], [], []
    for line in contents.splitlines():
        name, sep, value = line.split("#", 1)[0].partition(":")
        if not sep:
            continue
        key, value = name.strip().lower(), value.strip()
        if key == "user-agent":
            if rules:
                groups.append((agents, rules))
                agents, rules = [], []
            agents.append(value.lower())
        elif key in ("allow", "disallow") and agents and value:
            rules.append((key, value))
    groups.append((agents, rules))
    custom = any(AGENT in names for names, _ in groups)
    matches = []
    for names, group in groups:
        if (AGENT if custom else "*") not in names:
            continue
        for key, path in group:
            pattern = re.escape(path.rstrip("$")).replace(r"\*", ".*")
            if re.match(pattern + ("$" if path.endswith("$") else ""), PROFILE_PATH):
                matches.append((len(path.rstrip("$").replace("*", "")), key == "allow"))
    # The site currently explicitly permits this profile URL; fail closed if
    # the rules disappear, cannot be read or no longer grant this exception.
    return max(matches, default=(0, False))[1]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(path, limit):
    request = Request(ORIGIN + path, headers={
        "User-Agent": AGENT + "/1.0 (+https://xlshen.cn/research.html)",
        "Accept-Language": "en-US,en;q=0.8",
    })
    with build_opener(NoRedirect).open(request, timeout=20) as response:
        body = response.read(limit + 1)
        if len(body) > limit:
            raise ValueError("response exceeds expected size")
        charset = response.headers.get_content_charset()
        if charset:
            return body.decode(charset)
        try:
            return body.decode("utf-8-sig")
        except UnicodeDecodeError:
            if path == "/robots.txt":
                raise
            return body.decode("windows-1252")


def integer(value):
    value = value.strip().replace(",", "").replace("\u202f", "").replace("\xa0", "")
    if not re.fullmatch(r"[0-9]{1,10}", value):
        raise ValueError("invalid numeric metric")
    return int(value)


class ProfileParser(HTMLParser):
    """Read the source's metrics table and explicitly indexed annual bars."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.name = ""
        self.metrics = []
        self.labels = []
        self.bars = []

    def handle_starttag(self, tag, attributes):
        if tag in VOID:
            return
        attrs = dict(attributes)
        el = {"tag": tag, "attrs": attrs, "class": attrs.get("class", "").split(), "text": []}
        if tag == "tr":
            el["cells"] = []
        self.stack.append(el)

    def handle_data(self, data):
        for el in self.stack:
            if el["tag"] in ("th", "td") or el["attrs"].get("id") == "gsc_prf_in" or any(
                    c in el["class"] for c in ("gsc_g_t", "gsc_g_al")):
                el["text"].append(data)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i]["tag"] == tag:
                break
        else:
            return
        el, self.stack = self.stack[i], self.stack[:i]
        text = "".join(el["text"]).strip()
        if el["attrs"].get("id") == "gsc_prf_in":
            self.name = text
        if tag in ("th", "td") and any(p["attrs"].get("id") == "gsc_rsb_st" for p in self.stack):
            row = next((p for p in reversed(self.stack) if p["tag"] == "tr"), None)
            if row is not None:
                row["cells"].append(text)
        if tag == "tr" and any(p["attrs"].get("id") == "gsc_rsb_st" for p in self.stack):
            self.metrics.append(el["cells"])
        if "gsc_g_t" in el["class"]:
            self.labels.append(integer(text))
        if "gsc_g_al" in el["class"]:
            anchor = next((p for p in reversed(self.stack) if "gsc_g_a" in p["class"]), None)
            if anchor:
                self.bars.append((anchor["attrs"], integer(text)))


def extract(source, checked):
    doc = ProfileParser()
    doc.feed(source)
    doc.close()
    compact_name = re.sub(r"[^a-z\u4e00-\u9fff]", "", doc.name.casefold())
    if not any(n in compact_name for n in ("xiaoliangshen", "shenxiaoliang", "沈校亮")):
        raise ValueError("expected author identity is missing")
    rows = [row for row in doc.metrics if len(row) == 3]
    header = next((r for r in rows if re.search(r"(?:19|20)\d{2}", r[2])), None)
    citations = next((r for r in rows if r[0].lower() in ("citations", "引用次数", "引用量", "被引用次数")), None)
    hindex = next((r for r in rows if re.sub(r"[-‐‑–\s]", "", r[0].casefold()) in ("hindex", "h指数")), None)
    if not all((header, citations, hindex)):
        raise ValueError("missing summary or recent-window label")
    since = int(re.search(r"(?:19|20)\d{2}", header[2])[0])
    total, recent, h = integer(citations[1]), integer(citations[2]), integer(hindex[1])
    years = doc.labels
    if (not 1900 < since <= checked.year or not 0 < h <= total or recent > total or not years or
            years != list(range(years[0], years[-1] + 1)) or not 1900 < years[0] <= since or
            not checked.year - 1 <= years[-1] <= checked.year or not doc.bars):
        raise ValueError("incomplete citation table or yearly axis")
    counts = {}
    for attrs, number in doc.bars:
        query = parse_qs(urlsplit(attrs.get("href", "")).query)
        year = query.get("as_ylo", [""])[0]
        if year and year == query.get("as_yhi", [""])[0] and re.fullmatch(r"\d{4}", year):
            year = int(year)
        else:
            position = re.search(r"\bz-index\s*:\s*(\d+)\b", attrs.get("style", ""))
            if not position or not 0 < int(position[1]) <= len(years):
                raise ValueError("cannot tie a bar to its year")
            year = years[-int(position[1])]
        if year in counts or year not in years or number > total:
            raise ValueError("duplicate or inconsistent yearly value")
        counts[year] = number
    # Missing bars in the HTML are ambiguous. Keep the last complete snapshot
    # rather than inventing zeroes on a partial response.
    if set(counts) != set(years):
        raise ValueError("missing annual bars")
    return {"profile": AUTHOR, "checked": checked.isoformat(), "total": total,
            "since": since, "recent": recent, "hIndex": h,
            "annual": [[year, counts[year]] for year in years]}


def save(path, snapshot):
    if path.exists():
        previous = json.loads(path.read_text(encoding="utf-8"))
        if snapshot["checked"] < previous["checked"]:
            raise ValueError("snapshot is older than the last verified data")
        # Keep years that have aged out of Scholar's current graph. Flag their
        # previous verification dates so the website can label them accurately.
        cutoff = snapshot["annual"][0][0]
        older = [v for v in previous["annual"] if v[0] < cutoff]
        if older:
            snapshot["annual"] = older + snapshot["annual"]
            snapshot["archived"] = {str(y): previous.get("archived", {}).get(str(y), previous["checked"])
                                    for y, _ in older}
    data = json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.chmod(0o644)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", required=True, type=Path)
    p.add_argument("--html", type=Path, help="import a saved author profile instead of fetching")
    p.add_argument("--as-of", type=date.fromisoformat, help="actual observation date of the saved profile")
    args = p.parse_args()
    today = datetime.now(BEIJING).date()
    if bool(args.html) != bool(args.as_of) or (args.as_of and args.as_of > today):
        p.error("--html and its actual, non-future --as-of date must be supplied together")
    try:
        if args.html:
            source = args.html.read_text(encoding="utf-8")
        else:
            print("Checking Google Scholar robots.txt", flush=True)
            if not robots_allows(fetch("/robots.txt", 256_000)):
                raise ValueError("robots.txt does not permit the profile request")
            print("Reading the public Google Scholar author profile", flush=True)
            source = fetch(PROFILE_PATH, 3_000_000)
        data = extract(source, args.as_of or today)
        save(args.output, data)
        print("Verified", data["checked"], "citations", data["total"], "h-index", data["hIndex"])
    except (URLError, OSError, ValueError, LookupError) as error:
        print("Snapshot retained:", error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
