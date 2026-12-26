"""Render the historical news section from reviewed public records."""
from collections import defaultdict
from html import escape, unescape
import re

from archive_labels import PAPER_REPRINT, RESEARCH_CITATION_TYPES, archive_tag, tag_link
from build_facts import CATEGORIES, load_records, source_links
from competition_awards import award_alias_markup, grouped_awards, order_source_links, ordered_sources
from conference_schedule import (CONFERENCE_TYPES, conference_description, conference_lead,
                                 conference_record, conference_sources,
                                 load_conference_events, load_conference_profiles, news_date_html)


HISTORY = '2020-and-earlier'
LAST_HISTORICAL_YEAR = '2020'
JOURNAL_TYPES = {'期刊论文', '期刊录用', '期刊导言', '编辑社论'}
PAPER_TYPES = JOURNAL_TYPES | CONFERENCE_TYPES | {'学术专著', '书籍章节', '学位论文'}
ORAL_ACCEPTANCE = '录用，并作分会场报告'
ENTRY = re.compile(r'<li id="([a-z0-9-]+)"[^>]*>.*?</li>', re.S)
YEAR_ENTRIES = re.compile(
    r'(<section class="block" id="news-(\d{4})" data-news-year="\2">'
    r'\s*<h2>\2 年</h2>\s*<ul class="entries">)(.*?)(</ul>\s*</section>)', re.S)
ENTRY_DATE = re.compile(r'<time datetime="([\d-]+)">')
HEADLINE = re.compile(r'(<a\b[^>]*class="entry-title"[^>]*>)([^<]+)(</a>)')
DATE_LABEL = re.compile(r'<(?:a|small) class="news-date-label"[^>]*>[^<]+</(?:a|small)>')
BASE_CATEGORY = re.compile(r'(<a\b[^>]*class="category"[^>]*>)[^<]+</a>')
IMPACT_LINKS = re.compile(r'<p class="source-address impact-links">.*?</p>', re.S)
TIME = r'<time datetime="[^"]+">[^<]+</time>'
ENTRY_DATES = re.compile(TIME + rf'(?:<br>{TIME})*')
AWARD_ENTRY = re.compile(r'<li id="award-([a-z0-9-]+)"[^>]*>.*?</li>', re.S)
AWARD_TITLE = re.compile(r'(<a\b[^>]*class="award-title"[^>]*>)([^<]+)(</a>)')


def category_label(row):
    category = CATEGORIES[row['category']][0]
    label = archive_tag(row)
    return category if category == label else f'{category} · {label}'


def conference_copy(row, venue, event, description=''):
    title = row['title']
    detail = row['detail']
    award_note = ''
    if ' · ' in detail:
        authors, *notes = detail.split(' · ')
        authors = authors.replace(',,', ',')
        award_note = ''.join('该论文' + note.rstrip('。') + '。' for note in notes if note.startswith('入围'))
    else:
        match = re.search(r'([^。]+)合著的论文', detail)
        if not match:
            raise ValueError(f'Conference entry has no authors: {row["id"]}')
        authors = match[1]
        award = re.match(r'获[^。]*奖[^。]*。', detail[match.end():])
        if award:
            award_note = '该论文' + award[0]
    authors = re.sub(r'\s*[,，与]\s*', '、', authors)
    lead = conference_lead(event)
    if '分会导言' in detail:
        return (f'分会导言《{title}》收录于 {venue} 论文集',
                f'{lead}{authors}撰写的分会导言《{title}》收录于大会论文集。{description}')
    status = '录用为海报' if row['subcategory'] == '会议海报' else ORAL_ACCEPTANCE
    return (f'论文《{title}》获{venue}{status}',
            f'{lead}{authors}合著的论文《{title}》获大会{status}。{description}{award_note}')


def render_record(row, paper, event, *, archive_year):
    rid = row['id']
    category = row['category']
    kind = row['subcategory']
    label = archive_tag(row)
    date = row['date']
    title = row['title']
    detail = row['detail']
    if kind in JOURNAL_TYPES and paper:
        journal = re.search(r'<p class="paper-meta"><em>([^<]+)</em>', paper)
        if journal and kind != '期刊录用':
            title = f'论文《{title}》发表于《{unescape(journal[1])}》'
    if kind in CONFERENCE_TYPES and paper:
        venue = re.search(r'<p class="paper-meta"><em>([^<]+)</em>', paper)
        if venue:
            title, detail = conference_copy(row, unescape(venue[1]), event)
    target = f'facts.html#record-{rid}'
    related = ''
    reprint = kind == PAPER_REPRINT
    linked_research = category == 'research' and kind in RESEARCH_CITATION_TYPES
    if linked_research:
        target = f'research.html#research-{rid}'
    if linked_research or reprint:
        related = source_links(row['sources'], css_class='source')
    elif paper:
        related = f'<a class="source" href="research.html#paper-{rid}">查看科研论文列表</a>'
    elif category == 'research' and kind == '研究项目':
        related = f'<a class="source" href="research.html#project-{rid}">查看科研项目</a>'
    elif kind == '竞赛指导':
        related = source_links(ordered_sources(row['sources']), css_class='source')
        related += f' <a class="source" href="teaching.html#award-{rid}">查看该项目奖项</a>'
    elif kind == '教学获奖' or (label == '学术荣誉'
                             and any(src['url'].startswith('assets/') for src in row['sources'])):
        related = source_links(row['sources'], css_class='source')
    certificates = [src for src in row['sources']
                    if src['url'].startswith('assets/') and f'href="{escape(src["url"])}"' not in related]
    if certificates:
        related = ' '.join(filter(None, [related, source_links(certificates, css_class='source')]))
    links = f'<p class="source-address">{related}</p>' if related else ''
    generated = ' data-generated-impact' if linked_research else ''
    if reprint:
        generated = ' data-generated-reprint'
    displayed_date = (row['date_label'] if linked_research or reprint else None) or date.replace('-', '.')
    return (
        f'<li id="{rid}" data-category="{category}" data-year="{archive_year}"{generated}>'
        f'<div><time datetime="{date}">{escape(displayed_date)}</time>'
        f'{tag_link(label, "news.html", "news-date-label")}</div>'
        f'<div><a class="category" href="facts.html?category={category}">{escape(category_label(row))}</a>'
        f'<a class="entry-title" href="{target}">{escape(title)}</a>'
        f'<p>{escape(detail)}</p>{links}</div></li>'
    )


def build_news(site, papers):
    path = site / 'news.html'
    source = path.read_text(encoding='utf-8')
    source = ENTRY.sub(lambda m: '' if re.search(r' data-generated-(?:impact|reprint)>', m[0]) else m[0], source)
    section_id = f'news-{HISTORY}'
    section_opening = f'<section class="block" id="{section_id}" data-news-year="{HISTORY}">'
    preview = '<section class="block" id="news-2027"'
    records = load_records(site)
    events = load_conference_events()
    profiles = load_conference_profiles(events)
    rows = sorted(
        (row for row in records if row['date'] and row['date'][:4] <= LAST_HISTORICAL_YEAR),
        key=lambda row: row['date'],
        reverse=True,
    )
    entries = '\n'.join(render_record(row, papers.get(f'paper-{row["id"]}'), events.get(row['id']),
                                      archive_year=HISTORY)
                        for row in rows)
    section = (f'{section_opening}<h2>2020及以前</h2>'
               f'<ul class="entries">\n{entries}\n</ul></section>\n')
    end = source.index(preview)
    start = source.index(section_opening) if section_opening in source else end
    updated = source[:start] + section + source[end:]
    by_id = {row['id']: row for row in records}
    citations = sorted((row for row in records if row['category'] == 'research'
                        and row['subcategory'] in RESEARCH_CITATION_TYPES),
                       key=lambda row: row['date'], reverse=True)
    reprints = [row for row in records if row['subcategory'] == PAPER_REPRINT]
    existing_ids = {entry[1] for entry in ENTRY.finditer(updated)}
    updated = merge_generated_news(updated, (row for row in (*citations, *reprints)
                                             if row['id'] not in existing_ids))
    years = re.findall(r'<section\b[^>]*data-news-year="([^"\s]+)"[^>]*>\s*<h2>([^<]+)</h2>', updated)
    year_options = ['<option value="all">全部年份</option>']
    for year, heading in years:
        label = re.sub(r' 年$', '', heading).replace(' 年会议预告', ' 预告')
        year_options.append(f'<option value="{year}">{label}</option>')
    updated = re.sub(r'(<select data-year-filter[^>]*>).*?(</select>)',
                     lambda m: m[1] + ''.join(year_options) + m[2],
                     updated, count=1, flags=re.S)
    updated = updated.replace('href="facts.html?category=', 'href="news.html?category=')
    project_ids = {row['id'] for row in records
                   if row['category'] == 'research' and row['subcategory'] == '研究项目'}
    updated = link_projects(updated, project_ids)
    updated = format_entries(updated, by_id, events, profiles, include_certificates=True)
    updated = link_impact_news(updated, citations)
    updated = merge_competition_news(updated, grouped_awards(by_id))
    updated = sort_year_entries(updated)
    path.write_text(updated, encoding='utf-8')
    home = site / 'index.html'
    home.write_text(format_entries(home.read_text(encoding='utf-8'), by_id, events, profiles), encoding='utf-8')
    sync_competition_pages(site, by_id)


def merge_generated_news(source, records):
    for row in records:
        year = row['date'][:4]
        if year <= LAST_HISTORICAL_YEAR:
            continue
        opening = f'<section class="block" id="news-{year}" data-news-year="{year}">'
        start = source.index(opening)
        position = source.index('</ul>', start)
        entry = render_record(row, None, None, archive_year=year)
        source = source[:position] + entry + source[position:]
    return source


def sort_year_entries(source):
    # Regroup dated news across the ordinary annual sections before sorting.
    # Historical records and future conference previews have their own sections.
    sections = list(YEAR_ENTRIES.finditer(source))
    buckets = {section[2]: [] for section in sections}
    for section in sections:
        for entry in ENTRY.finditer(section[3]):
            date = ENTRY_DATE.search(entry[0])[1]
            year = date[:4] if date[:4] in buckets else section[2]
            content = entry[0]
            if year == date[:4]:
                opening, body = content.split('>', 1)
                opening = re.sub(r'data-year="[^"]+"', f'data-year="{year}"', opening)
                content = opening + '>' + body
            buckets[year].append((date, content))

    def sort_section(section):
        ordered = [content for _, content in sorted(buckets[section[2]], key=lambda item: item[0], reverse=True)]
        # Keep unrelated sections' markup untouched if the order is already right.
        if ordered == [entry[0] for entry in ENTRY.finditer(section[3])]:
            return section[0]
        return section[1] + '\n' + '\n'.join(ordered) + '\n' + section[4]

    return YEAR_ENTRIES.sub(sort_section, source)


def link_impact_news(source, impacts):
    by_paper = defaultdict(list)
    for row in impacts:
        for paper_id in row.get('cited_papers', ()):
            by_paper[paper_id].append(
                f'<a class="source" href="research.html#research-{row["id"]}">{escape(row["title"])}</a>'
            )

    def link_paper(match):
        links = by_paper.get(match[1])
        if not links:
            return match[0]
        end = match[0].rindex('</div></li>')
        return (match[0][:end] + '<p class="source-address impact-links">' + ' '.join(links)
                + '</p>' + match[0][end:])

    return ENTRY.sub(link_paper, IMPACT_LINKS.sub('', source))


def merge_competition_news(source, groups):
    by_member = {rid: lead for lead, group in groups.items() for rid in (lead, *group['aliases'])}
    shown = set()

    def replace(match):
        lead = by_member.get(match[1])
        if not lead:
            return match[0]
        if lead in shown:
            return ''
        shown.add(lead)
        row = groups[lead]
        date = row['date']
        tag = tag_link(archive_tag(row), 'news.html', 'news-date-label')
        sources = source_links(row['sources'], css_class='source')
        aliases = award_alias_markup(row['aliases'])
        return (f'<li id="{lead}" data-category="teaching" data-year="{date[:4]}">'
                f'<div>{aliases}<time datetime="{date}">{date.replace("-", ".")}</time>{tag}</div>'
                f'<div><a class="category" href="news.html?category=teaching">{category_label(row)}</a>'
                f'<a class="entry-title" href="teaching.html#award-{lead}">{escape(row["title"])}</a>'
                f'<p>{escape(row["detail"])}</p><p class="source-address">{sources} '
                f'<a class="source" href="teaching.html#award-{lead}">查看团队奖项</a></p></div></li>')

    return ENTRY.sub(replace, source)


def sync_competition_pages(site, by_id):
    def update_award(match):
        entry = match[0]
        row = by_id.get(match[1])
        if not row or row['subcategory'] != '竞赛指导':
            return entry
        if 'class="award-project-links"' not in entry:
            entry = update_award_copy(entry, row, AWARD_TITLE)
        return order_source_links(entry)

    for page in ('teaching.html', 'honors.html'):
        path = site / page
        source = path.read_text(encoding='utf-8')
        path.write_text(AWARD_ENTRY.sub(update_award, source), encoding='utf-8')


def update_award_copy(entry, row, heading):
    match = heading.search(entry)
    if not match:
        raise ValueError(f'Competition entry has no heading: {row["id"]}')
    title = f'{match[1]}{escape(row["title"])}{match[3]}'
    body = re.sub(r'^\s*<p>.*?</p>', '', entry[match.end():], count=1, flags=re.S)
    return entry[:match.start()] + title + f'<p>{escape(row["detail"])}</p>' + body


def format_entries(source, by_id, events, profiles, *, include_certificates=False):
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
        if 'news_title' in row:
            title = escape(row['news_title'])
            entry = HEADLINE.sub(lambda link: f'{link[1]}{title}{link[3]}', entry, count=1)
        label = archive_tag(row)
        entry = DATE_LABEL.sub(lambda _: tag_link(label, 'news.html', 'news-date-label'), entry, count=1)
        profile = profiles.get(rid)
        sources = conference_sources(row['sources'], profile)
        entry = add_public_sources(entry, sources, include_certificates=include_certificates)
        if row['subcategory'] == '竞赛指导':
            date = row['date']
            date_html = f'<time datetime="{escape(date)}">{escape(date.replace("-", "."))}</time>'
            entry = ENTRY_DATES.sub(date_html, update_award_copy(entry, row, HEADLINE), count=1)
            return order_source_links(entry)
        if not profile:
            return entry
        old_headline = HEADLINE.search(entry)
        if not old_headline:
            raise ValueError(f'Conference entry has no headline: {rid}')
        if row['subcategory'] not in CONFERENCE_TYPES:
            body_start = old_headline.end()
            detail = escape(conference_record(row, profile)['detail'])
            body, updated = re.subn(r'^\s*<p>.*?</p>', lambda _: f'<p>{detail}</p>',
                                    entry[body_start:], count=1, flags=re.S)
            if updated != 1:
                raise ValueError(f'Conference role has no main paragraph: {rid}')
            return entry[:body_start] + body
        event = events[rid]
        if '分会导言' in row['detail']:
            pattern = re.escape(f'分会导言《{row["title"]}》收录于') + r'\s*(.+?)\s*论文集'
        else:
            pattern = re.escape(f'论文《{row["title"]}》获') + r'\s*(.+?)\s*录用.*'
        venue = re.fullmatch(pattern, unescape(old_headline[2]))
        if not venue:
            raise ValueError(f'Conference entry has no recognizable venue: {rid}')
        title, detail = conference_copy(row, venue[1], event, conference_description(row, profile))
        body_start = old_headline.end()
        headline = f'{old_headline[1]}{escape(title)}{old_headline[3]}'
        body = entry[body_start:]
        detail = f'<p>{escape(detail)}</p>'
        body = re.sub(r'^\s*<p>.*?</p>', '', body, count=1, flags=re.S)
        url = escape(event['source'])
        if f'href="{url}"' not in body:
            link = source_links([{'label': '会议时间与地点', 'url': event['source']}], css_class='source')
            if '<p class="source-address">' in body:
                opening = '<p class="source-address">'
                body = body.replace(opening, opening + link + ' ', 1)
            else:
                body = f'<p class="source-address">{link}</p>' + body
        entry = entry[:old_headline.start()] + headline + detail + body
        return ENTRY_DATES.sub(news_date_html(event), entry, count=1)

    return ENTRY.sub(format_entry, source)


def add_public_sources(entry, public_sources, *, include_certificates):
    existing = {unescape(url) for url in re.findall(r'\bhref="([^"]+)"', entry)}
    local_paths = {url.partition('?')[0] for url in existing if url.startswith('assets/')}
    sources = []
    for src in public_sources:
        url = src['url']
        if url.startswith(('https://', 'http://')) and url not in existing:
            sources.append(src)
        elif (include_certificates and url.startswith('assets/') and url not in local_paths
              and any(word in src['label'] for word in ('证书', '入选凭证'))):
            sources.append(src)
    if not sources:
        return entry
    links = source_links(sources, css_class='source')
    opening = '<p class="source-address">'
    start = entry.find(opening)
    if start != -1:
        end = entry.index('</p>', start)
        return entry[:end] + ' ' + links + entry[end:]
    end = entry.rindex('</div></li>')
    return entry[:end] + f'{opening}{links}</p>' + entry[end:]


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
