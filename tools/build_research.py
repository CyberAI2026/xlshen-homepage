"""Keep publications, projects, and awards ordered by their recorded dates."""
from collections import Counter, defaultdict
from html import escape
import re

from build_facts import load_records, source_links


SECTION_END = '</section>'
PAPER_LIST = re.compile(r'<li id="paper-([a-z0-9-]+)"[^>]*>.*?</li>', re.S)
PUBLICATION_SUMMARY = re.compile(r'(<p id="publication-summary">).*?(</p>)')
APA_TEST_DOI = re.compile(r'https://doi\.org/10\.1037/t\d+-\d+', re.I)
PROJECT_LEAD_ROLES = {'主持', '共同主持', '子课题负责人', '担任子课题负责人'}
PROJECT_ROLES = PROJECT_LEAD_ROLES | {'团队带头人', '参与'}
RESEARCH_HONOR_TYPES = {'科研获奖', '榜单发布', '学术影响', '人才计划'}
RESEARCH_HONOR_RECORDS = {
    'cnki-top5-2025',          # 中国知网高被引学者证书
    'fact-a8fd1a62c7dc08',    # iConference 论文奖提名
    'fact-b14ca893e6550e',    # 爱思唯尔2022年度“中国高被引学者”
    'early-emerald-associate-editor-2020',
    'early-emerald-reviewer-2019',
}
CONFERENCE_HONOR = re.compile(r'^[^。]*合著的论文获(?P<award>[^。]*奖(?:提名)?)。')


def replace_section(source, section_id, render):
    start = source.index(f'<section class="block" id="{section_id}">')
    end = source.index(SECTION_END, start)
    return source[:start] + render(source[start:end]) + source[end:]


def group_records(entries, *, heading_id, list_class):
    years = defaultdict(list)
    for date, entry in sorted(entries, key=lambda pair: pair[0], reverse=True):
        years[date[:4]].append(entry)
    for year, items in years.items():
        attrs = f' id="{heading_id}{year}"' if heading_id else ''
        yield f'<h3 class="record-year"{attrs}>{year} 年</h3>'
        yield f'<ul class="{list_class}">\n' + '\n'.join(items) + '\n</ul>\n'


def build_research(site):
    by_id = {row['id']: row for row in load_records(site)}
    path = site / 'research.html'
    source = path.read_text(encoding='utf-8')

    def publications(section):
        groups = []
        accepted_count = 0
        for paper in PAPER_LIST.finditer(section):
            rid = paper[1]
            row = by_id.get(rid)
            if not row or not row['date']:
                raise ValueError(f'Missing publication date: {rid}')
            entry = paper[0]
            if f'href="news.html#{rid}"' not in entry:
                link = f'<a class="source" href="news.html#{rid}">查看新闻动态</a>'
                if '<p class="source-address">' in entry:
                    end = entry.rindex('</p>')
                    entry = entry[:end] + ' ' + link + entry[end:]
                else:
                    entry = entry[:-len('</li>')] + f'<p class="source-address">{link}</p></li>'
            groups.append((row['date'], entry))
            if row['subcategory'] == '期刊录用':
                accepted_count += 1
        if not groups or len(groups) != section.count('<li id="paper-'):
            raise ValueError('Could not read the research publication list')
        years = sorted({date[:4] for date, _ in groups}, reverse=True)
        nav = ''.join(f'<a href="#pub-{year}">{year}</a>' for year in years)
        head = section.split('<nav class="year-links"', 1)[0]
        summary = f'自 {years[-1]} 年至今，本页累计收录各类论文与著作 <strong>{len(groups)} 项</strong>'
        if accepted_count:
            summary += f'，其中 {accepted_count} 项已录用待刊'
        head, summary_count = PUBLICATION_SUMMARY.subn(rf'\g<1>{summary}。\g<2>', head)
        if summary_count != 1:
            raise ValueError('Expected one publication summary above the year links')
        return (head + f'<nav class="year-links" aria-label="按年份跳转">{nav}</nav>\n'
                + '\n'.join(group_records(groups, heading_id='pub-', list_class='publication-list')))

    def projects(section):
        groups = []
        roles = Counter()
        for row in by_id.values():
            if row['category'] != 'research' or row['subcategory'] != '研究项目':
                continue
            rid = row['id']
            role = row['role']
            if role not in PROJECT_ROLES:
                raise ValueError(f'Missing or unrecognized research project role for {rid}: {role}')
            roles[role] += 1
            title = escape(row['title'])
            detail = escape(row['detail'])
            entry = (f'<li id="project-{rid}"><a class="award-title" href="facts.html#record-{rid}">{title}</a>'
                     f'<p>{detail}</p><p class="source-address">'
                     f'<a class="source" href="news.html#{rid}">查看新闻动态</a></p></li>')
            groups.append((row['date'], entry))
        leads = sum(roles[role] for role in PROJECT_LEAD_ROLES)
        summary = (f'<p id="research-project-summary">本页共收录科研项目 <strong>{len(groups)} 项</strong>，'
                   f'其中主持或负责 <strong>{leads} 项</strong>（含项目负责人、子课题负责人和共同课题负责人），'
                   f'共同担任研究团队带头人 <strong>{roles["团队带头人"]} 项</strong>，'
                   f'参与 <strong>{roles["参与"]} 项</strong>。</p>\n')
        return (section.split('</h2>', 1)[0] + '</h2>\n'
                + summary
                + '\n'.join(group_records(groups, heading_id='project-year-', list_class='records sourced')))

    def awards(section):
        groups = []
        for row in by_id.values():
            if row['category'] != 'research':
                continue
            rid = row['id']
            kind = row['subcategory']
            title, detail = row['title'], row['detail']
            if kind == '会议论文' and (honor := CONFERENCE_HONOR.match(detail)):
                title = f'论文《{title}》获{honor["award"]}'
                detail = honor[0]
            elif kind not in RESEARCH_HONOR_TYPES and rid not in RESEARCH_HONOR_RECORDS:
                continue
            certificates = source_links([src for src in row['sources'] if src['url'].startswith('assets/')],
                                        css_class='source')
            if certificates:
                certificates += ' '
            entry = (f'<li id="research-{rid}"><a class="award-title" href="facts.html#record-{rid}">'
                     f'{escape(title)}</a><p>{escape(detail)}</p>{certificates}'
                     f'<a class="source" href="news.html#{rid}">查看新闻动态</a></li>')
            groups.append((row['date'], entry))
        return (section.split('</h2>', 1)[0] + '</h2>\n'
                + '<p>科研成果奖与提名、学术影响力榜单及人才计划入选记录。</p>\n'
                + '\n'.join(group_records(groups, heading_id=None, list_class='records sourced'))
                + '<p><a href="honors.html">查看荣誉与获奖</a></p>\n')

    def social_impact(section):
        groups = []
        measures = []
        for row in by_id.values():
            if row['category'] != 'research' or row['subcategory'] != '社会影响':
                continue
            rid = row['id']
            sources = source_links(row['sources'], css_class='source')
            is_measure = any(APA_TEST_DOI.fullmatch(src['url']) for src in row['sources'])
            paper_links = ''
            if is_measure:
                paper_links = ''.join(
                    f' <a class="source" href="news.html#{paper}">原论文动态</a>'
                    for paper in row.get('cited_papers', ())
                )
            entry = (f'<li id="research-{rid}">'
                     f'<a class="award-title" href="facts.html#record-{rid}">{escape(row["title"])}</a>'
                     f'<p>{escape(row["detail"])}</p>{sources} '
                     f'<a class="source" href="news.html#{rid}">查看新闻动态</a>{paper_links}</li>')
            if is_measure:
                measures.append((row['date'], entry))
            else:
                groups.append((row['date'], entry))
        measure_block = ''
        if measures:
            items = '\n'.join(entry for _, entry in sorted(measures, key=lambda pair: pair[0], reverse=True))
            measure_block = ('<h3 id="research-measures">测量工具</h3>\n'
                             '<p>以下工具收录于美国心理学会 APA PsycTests，按条目著录年份排列。</p>\n'
                             f'<ul class="records sourced">\n{items}\n</ul>\n')
        return ('<section class="block" id="research-communication"><h2 id="social-impact">社会影响</h2>\n'
                + '\n'.join(group_records(groups, heading_id=None, list_class='records sourced'))
                + measure_block)

    source = replace_section(source, 'papers', publications)
    source = replace_section(source, 'academic-records', projects)
    source = replace_section(source, 'research-awards', awards)
    source = replace_section(source, 'research-communication', social_impact)
    social_jump = '<a class="button secondary" href="#social-impact" target="_self">社会影响</a>'
    measure_jump = '<a class="button secondary" href="#research-measures" target="_self">测量工具</a>'
    source = source.replace('\n  ' + measure_jump, '')
    if 'id="research-measures"' in source:
        source = source.replace(social_jump, social_jump + '\n  ' + measure_jump, 1)
    path.write_text(source, encoding='utf-8')
