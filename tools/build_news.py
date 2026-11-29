"""Render the historical news section from reviewed public records."""
from html import escape, unescape
import re

from archive_labels import TAGS, tag_link
from build_facts import CATEGORIES, load_records


HISTORY = '2020-and-earlier'
LAST_HISTORICAL_YEAR = '2020'
JOURNAL_TYPES = {'期刊论文', '期刊录用', '期刊导言'}
CONFERENCE_TYPES = {'会议论文', '会议报告', '会议海报'}
PAPER_TYPES = JOURNAL_TYPES | CONFERENCE_TYPES | {'学术专著', '书籍章节', '学位论文'}
ORAL_ACCEPTANCE = '录用，并作分会场报告'
ENTRY = re.compile(r'<li id="([a-z0-9-]+)"[^>]*>.*?</li>', re.S)
HEADLINE = re.compile(r'(<a\b[^>]*class="entry-title"[^>]*>)([^<]+)(</a>)')
DATE_LABEL = re.compile(r'<(?:a|small) class="news-date-label"[^>]*>[^<]+</(?:a|small)>')
BASE_CATEGORY = re.compile(r'(<a\b[^>]*class="category"[^>]*>)[^<]+</a>')


def category_label(row):
    category = CATEGORIES[row['category']][0]
    label = TAGS[row['subcategory']]
    return category if category == label else f'{category} · {label}'


def conference_copy(row, venue):
    title = row['title']
    detail = row['detail']
    if '分会导言' in detail:
        return f'分会导言《{title}》收录于 {venue} 论文集', detail
    status = '录用为海报' if row['subcategory'] == '会议海报' else ORAL_ACCEPTANCE
    headline = f'论文《{title}》获{venue}{status}'
    if ' · ' in detail:
        authors = detail.split(' · ', 1)[0]
        authors = authors.replace(',,', ',')
        detail = f'{authors}合著的论文获{venue}{status}。'
    return headline, detail


def historical_record(row, paper):
    rid = row['id']
    category = row['category']
    kind = row['subcategory']
    label = TAGS[kind]
    date = row['date']
    title = row['title']
    detail = row['detail']
    if kind in JOURNAL_TYPES and paper:
        journal = re.search(r'<p class="paper-meta"><em>([^<]+)</em>', paper)
        if journal and kind != '期刊录用':
            prefix = '专刊导言' if kind == '期刊导言' else '论文'
            title = f'{prefix}《{title}》发表于《{unescape(journal[1])}》'
    if kind in CONFERENCE_TYPES and paper:
        venue = re.search(r'<p class="paper-meta"><em>([^<]+)</em>', paper)
        if venue:
            title, detail = conference_copy(row, unescape(venue[1]))
    target = f'facts.html#record-{rid}'
    related = ''
    if paper:
        related = f'<a class="source" href="research.html#paper-{rid}">查看科研论文列表</a>'
    elif category == 'research' and kind == '研究项目':
        related = f'<a class="source" href="research.html#project-{rid}">查看科研项目</a>'
    links = f'<p class="source-address">{related}</p>' if related else ''
    return (
        f'<li id="{rid}" data-category="{category}" data-year="{HISTORY}">'
        f'<div><time datetime="{date}">{date.replace("-", ".")}</time>'
        f'{tag_link(label, "news.html", "news-date-label")}</div>'
        f'<div><a class="category" href="facts.html?category={category}">{escape(category_label(row))}</a>'
        f'<a class="entry-title" href="{target}">{escape(title)}</a>'
        f'<p>{escape(detail)}</p>{links}</div></li>'
    )


def build_news(site, papers):
    path = site / 'news.html'
    source = path.read_text(encoding='utf-8')
    section_id = f'news-{HISTORY}'
    section_opening = f'<section class="block" id="{section_id}" data-news-year="{HISTORY}">'
    preview = '<section class="block" id="news-2027"'
    records = load_records(site)
    rows = sorted(
        (row for row in records if row['date'] and row['date'][:4] <= LAST_HISTORICAL_YEAR),
        key=lambda row: row['date'],
        reverse=True,
    )
    entries = '\n'.join(historical_record(row, papers.get(f'paper-{row["id"]}')) for row in rows)
    section = (f'{section_opening}<h2>2020及以前</h2>'
               f'<ul class="entries">\n{entries}\n</ul></section>\n')
    end = source.index(preview)
    start = source.index(section_opening) if section_opening in source else end
    updated = source[:start] + section + source[end:]
    if f'data-jump-year="{HISTORY}"' not in updated:
        anchor = updated.index('<a href="#news-2027"')
        updated = (updated[:anchor] +
                   f'<a href="#{section_id}" data-jump-year="{HISTORY}">2020及以前</a>'
                   + updated[anchor:])
    by_id = {row['id']: row for row in records}
    project_ids = {row['id'] for row in records
                   if row['category'] == 'research' and row['subcategory'] == '研究项目'}
    updated = link_projects(updated, project_ids)
    path.write_text(format_entries(updated, by_id), encoding='utf-8')
    home = site / 'index.html'
    home.write_text(format_entries(home.read_text(encoding='utf-8'), by_id), encoding='utf-8')


def format_entries(source, by_id):
    def format_entry(match):
        rid, entry = match.group(1), match.group(0)
        row = by_id.get(rid)
        if not row:
            return entry
        category = row['category']
        entry = re.sub(r'data-category="[a-z]+"', f'data-category="{category}"', entry, count=1)

        def breadcrumb(link):
            opening = re.sub(r'\?category=[a-z]+', f'?category={category}', link[1])
            return f'{opening}{escape(category_label(row))}</a>'

        entry = BASE_CATEGORY.sub(breadcrumb, entry, count=1)
        label = TAGS[row['subcategory']]
        entry = DATE_LABEL.sub(lambda _: tag_link(label, 'news.html', 'news-date-label'), entry, count=1)
        if row['subcategory'] not in CONFERENCE_TYPES or '分会导言' in row['detail']:
            return entry
        old_headline = HEADLINE.search(entry)
        if not old_headline:
            raise ValueError(f'Conference entry has no headline: {rid}')
        prefix = re.escape(f'论文《{row["title"]}》获')
        venue = re.fullmatch(prefix + r'\s*(.+?)\s*录用.*', unescape(old_headline[2]))
        if not venue:
            raise ValueError(f'Conference entry has no recognizable venue: {rid}')
        title, detail = conference_copy(row, venue[1])
        body_start = old_headline.end()
        headline = f'{old_headline[1]}{escape(title)}{old_headline[3]}'
        body = entry[body_start:]
        detail = f'<p>{escape(detail)}</p>'
        body = re.sub(r'^\s*<p>.*?</p>', '', body, count=1, flags=re.S)
        return entry[:old_headline.start()] + headline + detail + body

    return ENTRY.sub(format_entry, source)


def link_projects(source, project_ids):
    def link_project(match):
        rid, entry = match.group(1), match.group(0)
        if rid not in project_ids or f'href="research.html#project-{rid}"' in entry:
            return entry
        link = f'<a class="source" href="research.html#project-{rid}">查看科研项目</a>'
        if '<p class="source-address">' in entry:
            end = entry.rindex('</p>')
            return entry[:end] + ' ' + link + entry[end:]
        end = entry.rindex('</div></li>')
        return entry[:end] + f'<p class="source-address">{link}</p>' + entry[end:]

    return ENTRY.sub(link_project, source)
