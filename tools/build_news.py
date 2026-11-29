"""Render the historical news section from reviewed public records."""
from html import escape, unescape
import re

from build_facts import CATEGORIES, load_records


HISTORY = '2020-and-earlier'
LAST_HISTORICAL_YEAR = '2020'
JOURNAL_TYPES = {'期刊论文', '期刊录用', '期刊导言'}
CONFERENCE_TYPES = {'会议论文', '会议报告', '会议海报'}
PAPER_TYPES = JOURNAL_TYPES | CONFERENCE_TYPES | {'学术专著', '书籍章节', '学位论文'}


def historical_record(row, paper):
    rid = row['id']
    category = row['category']
    kind = row['subcategory']
    label = '期刊论文' if kind in JOURNAL_TYPES else '会议论文' if kind in CONFERENCE_TYPES else kind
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
            if '分会导言' in detail:
                title = f'分会导言《{title}》收录于 {unescape(venue[1])} 论文集'
            else:
                status = '录用'
                if kind == '会议海报':
                    status = '录用为海报'
                elif '长论文' in detail and '分论坛报告' in detail:
                    status = '录用为长论文，并作分论坛报告'
                title = f'论文《{title}》获 {unescape(venue[1])} {status}'

    category_label = CATEGORIES[category][0]
    if label != category_label:
        category_label += f' · {label}'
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
        f'<small class="news-date-label">{escape(label)}</small></div>'
        f'<div><a class="category" href="facts.html?category={category}">{escape(category_label)}</a>'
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
    project_ids = {row['id'] for row in records
                   if row['category'] == 'research' and row['subcategory'] == '研究项目'}
    path.write_text(link_projects(updated, project_ids), encoding='utf-8')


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

    return re.sub(r'<li id="([a-z0-9-]+)"[^>]*>.*?</li>', link_project, source, flags=re.S)
