#!/usr/bin/env python3
"""Build the public homepage release. Requires Python 3.8 or newer."""
import hashlib
from html import escape, unescape
import io
import json
from pathlib import Path
import re
import stat
import zipfile

from archive_labels import RESEARCH_CITATION_TYPES, archive_tag, tag_link
from build_conference_bibliography import build_conference_bibliography
from build_facts import build_facts, load_records
from build_links import set_link_targets
from build_news import CONFERENCE_TYPES, HISTORY, LAST_HISTORICAL_YEAR, ORAL_ACCEPTANCE, PAPER_TYPES, build_news
from build_research import build_research
from build_search import build_search
from build_service import build_service
from build_teaching import build_teaching
from competition_awards import award_alias_markup, grouped_awards
from conference_schedule import (archive_date, conference_description, conference_lead, load_conference_events,
                                 load_conference_profiles, news_date_html)


ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    'about.html', 'course-lab.html', 'en.html', 'honors.html', 'index.html',
    'information-reception-lab.html', 'reception-comparison.html',
    'news.html', 'facts.html', 'research.html', 'research-qa.html', 'service.html', 'teaching.html',
}
LAB = re.compile(r'(?:Information_Reception_Lab_V\d+(?:_\d+)*\.html|Reception_Lab_V\d+(?:_\d+)*_Student\.zip)\Z')
PART_BYTES = 8 * 1024**2
ASSET_TYPES = {'.css', '.js', '.json', '.txt', '.xml', '.pdf', '.zip', '.png', '.jpg',
               '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.csv'}
NAME = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,119}\Z')


def archive_entries(path):
    source = path.read_text(encoding='utf-8')
    matches = re.findall(r'<li\s+[^>]*?\bid="([a-z0-9-]+)"[^>]*>(.*?)</li>', source, re.S)
    entries = dict(matches)
    if len(entries) != len(matches):
        raise ValueError(f'Duplicate archive entries in {path.name}')
    return entries


def validate_archive(site):
    records = load_records(site)
    events = load_conference_events()
    if set(events) != {r['id'] for r in records if r['subcategory'] in CONFERENCE_TYPES}:
        raise ValueError('Conference schedules must cover the current conference records')
    profiles = load_conference_profiles(events)
    if set(profiles) != set(events) | {r['id'] for r in records if r['subcategory'] == '会议服务'}:
        raise ValueError('Conference profiles must cover the current conference papers and service records')
    news_path = site / 'news.html'
    news = archive_entries(news_path)
    news_source = news_path.read_text(encoding='utf-8')
    aliases = [alias for entry in news.values()
               for alias in re.findall(r'<span id="([a-z0-9-]+)" data-news-alias></span>', entry)]
    if len(aliases) != len(set(aliases)) or set(aliases) & news.keys():
        raise ValueError('Duplicate news anchors')
    missing_news = {row['id'] for row in records} - news.keys() - set(aliases)
    if missing_news:
        raise ValueError('Records missing from News: ' + ', '.join(sorted(missing_news)))

    research = archive_entries(site / 'research.html')
    facts = archive_entries(site / 'facts.html')
    service = archive_entries(site / 'service.html')
    if 'class="conference-profile"' in news_source:
        raise ValueError('Conference introductions belong in the main paragraph')
    competition_groups = grouped_awards({row['id']: row for row in records})
    competition_aliases = {rid for group in competition_groups.values() for rid in group['aliases']}
    for lead, group in competition_groups.items():
        if award_alias_markup(group['aliases']) not in news.get(lead, ''):
            raise ValueError(f'Keep all competition award anchors in the grouped news item: {lead}')
    for row in records:
        rid = row['id']
        label = archive_tag(row)
        if tag_link(label, 'facts.html', 'fact-tag') not in facts.get(f'record-{rid}', ''):
            raise ValueError(f'Missing record tag link: {rid}')
        if rid in news and tag_link(label, 'news.html', 'news-date-label') not in news[rid]:
            raise ValueError(f'Use the same tag link in news and records: {rid}')
        if rid in profiles:
            description = escape(conference_description(row, profiles[rid]))
            paragraphs = [
                re.search(r'<p>(.*?)</p>', news[rid], re.S),
                re.search(r'<p class="fact-detail">(.*?)</p>', facts[f'record-{rid}'], re.S),
            ]
            if row['subcategory'] == '会议服务':
                paragraphs.append(re.search(r'<p>(.*?)</p>', service[rid], re.S))
            if any(not paragraph or paragraph[1].count(description) != 1 for paragraph in paragraphs):
                raise ValueError(f'Include one conference introduction in the main paragraph: {rid}')
        if row['subcategory'] == '竞赛指导':
            if rid not in competition_aliases:
                title = competition_groups.get(rid, row)['title']
                headline = re.search(r'class="entry-title"[^>]*>([^<]+)</a>', news.get(rid, ''))
                if not title.startswith('指导') or not headline or unescape(headline[1]) != title:
                    raise ValueError(f'Use one competition guidance headline: {rid}')
            if not re.fullmatch(r'\d{4}年\d{1,2}月(?:\d{1,2}日)?', row['date_label'] or ''):
                raise ValueError(f'Use a plain month or date for the competition award: {rid}')
        opening = re.search(r'<li id="' + re.escape(rid) + r'"[^>]*>', news_source)
        if opening and row['date'] and row['date'][:4] <= LAST_HISTORICAL_YEAR:
            if f'data-year="{HISTORY}"' not in opening[0]:
                raise ValueError(f'Place historical news under 2020及以前: {rid}')
        if row['category'] == 'research' and row['subcategory'] == '研究项目':
            check_research_links(research, news, 'project', rid)
        if row['category'] == 'research' and row['subcategory'] in RESEARCH_CITATION_TYPES:
            if f'href="news.html#{rid}"' not in research.get(f'research-{rid}', ''):
                raise ValueError(f'Missing {label} entry in Research: {rid}')
            for paper_id in row.get('cited_papers', ()):
                if (f'paper-{paper_id}' not in research
                        or f'href="research.html#research-{rid}"' not in news.get(paper_id, '')):
                    raise ValueError(f'Missing {label} link in paper news: {rid} / {paper_id}')
        if row['subcategory'] not in PAPER_TYPES:
            continue
        check_research_links(research, news, 'paper', rid)
        if row['subcategory'] in CONFERENCE_TYPES:
            event = events[rid]
            if row['date'] != event['sessions'][0]['start'] or row['date_label'] != archive_date(event):
                raise ValueError(f'Use the same conference date range in all archives: {rid}')
            if news_date_html(event) not in news[rid] or f'<p>{escape(conference_lead(event))}' not in news[rid]:
                raise ValueError(f'Include the conference dates and location in its news entry: {rid}')
        headline = re.search(r'class="entry-title"[^>]*>([^<]+)</a>', news[rid])
        headline_text = unescape(headline[1]) if headline else ''
        if 'news_title' in row:
            if headline_text != row['news_title']:
                raise ValueError(f'Use the editorial news title in its headline: {rid}')
        elif row['title'] not in headline_text:
            raise ValueError(f'Include the full paper title in its news headline: {rid}')
        if row['subcategory'] in CONFERENCE_TYPES:
            if '分会导言' in row['detail']:
                status = '论文集'
            elif row['subcategory'] == '会议海报':
                status = '录用为海报'
            else:
                status = ORAL_ACCEPTANCE
            if not unescape(headline[1]).endswith(status):
                raise ValueError(f'Use the standard conference news wording: {rid}')
        if row['subcategory'] == '期刊录用':
            citations = re.findall(r'《([^》]+)》', row['title'])
            paper = unescape(research[f'paper-{rid}'])
            if len(citations) < 2 or '录用' not in row['title'] or '已录用' not in paper:
                raise ValueError(f'Use the paper title, journal, and acceptance status in both entries: {rid}')
            if not all(citation in paper for citation in citations[:2]):
                raise ValueError(f'The research entry must identify the accepted paper and journal: {rid}')


def check_research_links(research, news, kind, rid):
    anchor = f'{kind}-{rid}'
    if f'href="news.html#{rid}"' not in research.get(anchor, ''):
        raise ValueError(f'Link the research {kind} to its news entry: {rid}')
    if f'href="research.html#{anchor}"' not in news.get(rid, ''):
        raise ValueError(f'Link the news entry to its research {kind}: {rid}')


def public_files(site):
    if site.is_symlink() or not site.is_dir():
        raise ValueError('site/ must be a directory, not a symlink')
    files = {}
    for path in sorted(site.rglob('*')):
        relative = path.relative_to(site)
        if path.is_symlink():
            raise ValueError('Refusing symlink: %s' % relative)
        if path.is_dir() or any(not NAME.fullmatch(part) for part in relative.parts):
            continue
        name = relative.as_posix()
        asset = relative.parts[0] == 'assets' and path.suffix.lower() in ASSET_TYPES
        if name not in PAGES and not LAB.fullmatch(name) and not asset:
            continue
        if not stat.S_ISREG(path.stat().st_mode):
            raise ValueError('Expected a regular file: %s' % name)
        files[name] = path
    missing = (PAGES | {'assets/site.css'}) - set(files)
    if missing:
        raise ValueError('Missing required files: ' + ', '.join(sorted(missing)))
    return files


SEASON_ASSETS = ('assets/season.js', 'assets/season.css')


def add_season_theme(page_name, source):
    """Run the date selection before first paint; load palette overrides last."""
    layout = {'information-reception-lab.html': 'receiver',
              'reception-comparison.html': 'comparison'}.get(page_name)
    if layout and 'data-season-layout=' not in source:
        source = source.replace('<html ', f'<html data-season-layout="{layout}" ', 1)
    if 'src="assets/season.js' not in source:
        charset = re.search(r'<meta\s+charset=[^>]+>', source, re.I)
        if not charset:
            raise ValueError(f'Missing charset declaration in {page_name}')
        source = source[:charset.end()] + '<script src="assets/season.js"></script>' + source[charset.end():]
    if 'href="assets/season.css' not in source:
        source = source.replace('</head>', '<link rel="stylesheet" href="assets/season.css"></head>', 1)
    return source


def add_english_link(page_name, source):
    """Keep the language switch on all Chinese pages, including rebuilt archives."""
    if page_name == 'en.html':
        return source
    # The classroom exercise uses a separate header with collapsible navigation.
    # Keep this link visible outside that menu, also in the offline student copy.
    classroom = page_name == 'reception-comparison.html'
    target = 'https://xlshen.cn/en.html' if classroom else 'en.html'
    link = f'<a class="nav-link" href="{target}" lang="en" hreflang="en">English</a>'
    header = re.search(r'<header\b.*?</header>', source, re.S)
    if not header:
        raise ValueError(f'Missing header in {page_name}')
    if 'hreflang="en"' in header[0]:
        return source
    if classroom:
        insert = header[0].index('</details>') + len('</details>')
    else:
        insert = header[0].index('</nav>', header[0].index('aria-label="主导航"'))
        if '\n' in header[0]:
            link = '  ' + link + '\n    '
    offset = header.start() + insert
    return source[:offset] + link + source[offset:]


def build_offline_lab(site):
    """Keep the existing student download usable without a web server."""
    main = (site / 'information-reception-lab.html').read_text(encoding='utf-8')
    for page in PAGES - {'information-reception-lab.html', 'reception-comparison.html'}:
        main = main.replace(f'href="{page}"', f'href="https://xlshen.cn/{page}"')
    cohort = (site / 'assets/receiver-cohort.json').read_text(encoding='utf-8')
    main = main.replace('</body>', '<script type="application/json" id="offline-cohort">' +
                        cohort + '</script></body>')
    # External scripts still use defer under file://, and execution follows document order.
    with zipfile.ZipFile(site / 'Reception_Lab_V1_9_3_Student.zip', 'w') as archive:
        entry_name = 'Information_Reception_Lab_V1_9_3.html'
        entries = {entry_name: main.encode('utf-8')}
        annex = (site / 'reception-comparison.html').read_text(encoding='utf-8')
        entries['reception-comparison.html'] = annex.replace('information-reception-lab.html', entry_name).encode('utf-8')
        for path in ('assets/site.css', 'assets/receiver-lab.css', 'assets/receiver-lab.js', 'assets/receiver-findings.js',
                     'assets/receiver-followup.js', 'assets/receiver-application.js', *SEASON_ASSETS):
            entries[path] = (site / path).read_bytes()
        for html in (entry_name, 'reception-comparison.html'):
            entries[html] = re.sub(rb'(assets/[^"\s?]+)\?v=[a-z0-9]+', rb'\1', entries[html])
        for name, content in sorted(entries.items()):
            entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            archive.writestr(entry, content, zipfile.ZIP_DEFLATED, compresslevel=9)


def build():
    build_research(ROOT / 'site')
    build_service(ROOT / 'site')
    build_news(ROOT / 'site', archive_entries(ROOT / 'site' / 'research.html'))
    build_teaching(ROOT / 'site')
    build_facts(ROOT / 'site')
    build_conference_bibliography(ROOT / 'site')
    validate_archive(ROOT / 'site')
    build_search(ROOT / 'site')
    files = public_files(ROOT / 'site')
    files['assets/scholar-metrics.json'] = ROOT / 'tools' / 'scholar_baseline.json'
    version_page_assets(files)
    set_link_targets(files)
    build_offline_lab(ROOT / 'site')
    sizes = [path.stat().st_size for path in files.values()]
    if len(files) > 512 or max(sizes) > 12 * 1024**2 or sum(sizes) > 128 * 1024**2:
        raise ValueError("Public files exceed the server file count, individual size or expanded size limit")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as archive:
        for name in sorted(files):
            entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, files[name].read_bytes(), zipfile.ZIP_DEFLATED, compresslevel=9)
    package = buf.getvalue()
    if len(package) > 64 * 1024**2:
        raise ValueError("Release ZIP exceeds the 64 MiB server limit")
    digest = hashlib.sha256(package).hexdigest()
    part_dir = ROOT / 'release-parts'
    part_dir.mkdir(exist_ok=True)
    digests = []
    expected = set()
    for offset in range(0, len(package), PART_BYTES):
        part = package[offset:offset + PART_BYTES]
        name = 'site.zip.part%02d' % (len(digests) + 1)
        expected.add(name)
        (part_dir / name).write_bytes(part)
        digests.append(hashlib.sha256(part).hexdigest())
    for old in part_dir.glob('site.zip.part[0-9][0-9]'):
        if old.name not in expected:
            old.unlink()
    manifest = json.dumps({'file': 'site.zip.parts', 'size': len(package),
                           'sha256': digest, 'parts': digests}, indent=2) + '\n'
    (ROOT / 'site.zip').write_bytes(package)
    (ROOT / 'release.json').write_bytes(manifest.encode('ascii'))
    print('%d files, ZIP SHA-256 %s' % (len(files), digest))


def version_page_assets(files):
    """Refresh browser cache keys for shared code and public certificates."""
    versioned = ['assets/scholar-metrics.js', 'assets/site.css', 'assets/archive.js', 'assets/site-search.css', 'assets/site-search.js',
                 'assets/research-qa.css', 'assets/research-qa.js', 'assets/receiver-lab.css',
                 'assets/receiver-lab.js',
                 'assets/receiver-findings.js', 'assets/receiver-followup.js', 'assets/receiver-application.js', *SEASON_ASSETS]
    versioned.extend(name for name in files
                     if Path(name).parent.as_posix() == 'assets'
                     and Path(name).suffix.lower() in {'.pdf', '.png', '.webp'})
    versions = {name: hashlib.sha256(files[name].read_bytes()).hexdigest()[:12]
                for name in versioned}
    asset_urls = re.compile(
        r'(?P<attr>\b(?:href|src)=)(?P<quote>["\'])(?P<path>' +
        '|'.join(re.escape(name) for name in sorted(versions)) + ')'
        r'(?:\?v=[a-zA-Z0-9_-]+)?(?P=quote)'
    )

    def with_version(match):
        path = match['path']
        quote = match['quote']
        return f"{match['attr']}{quote}{path}?v={versions[path]}{quote}"

    for name in sorted(PAGES):
        page = files[name]
        source = page.read_text(encoding='utf-8')
        themed = add_season_theme(name, source)
        updated = asset_urls.sub(with_version, add_english_link(name, themed))
        if updated != source:
            page.write_text(updated, encoding='utf-8')


if __name__ == '__main__':
    build()
