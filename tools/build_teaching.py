"""Build the teaching page's competition summary, projects, honors, and activities."""
from html import escape
from html.parser import HTMLParser
import re

from build_facts import load_records, source_links
from build_research import PAPER_LIST, group_records, replace_section


STUDENT_RESULTS = re.compile(r'<section\b[^>]*\bid="students"[^>]*>.*?</section>', re.S)
SUMMARY = re.compile(r'<p id="competition-summary">.*?</p>', re.S)
LEVELS = {'hubei', 'national'}
RANKS = {'special', 'first', 'second', 'third', 'gold', 'silver', 'bronze'}
TEACHING_PAPERS = {
    'teaching-digital-human-paper': '研究虚拟数字人教师的特征如何影响在线学习效果。',
    'pub-39d2a0baefd7e3': '采用序贯混合研究方法，研究在线学习平台如何通过免费增值模式维持运营。',
    'pub-08720bde9652a3': '研究虚拟世界中的协作学习，以及学生参与小组学习的集体意愿。',
    'pub-c179416a2bc395': '结合自我决定理论和关系质量理论，研究学生在大规模开放在线课程中的学习投入。',
    'pub-8960b2ab15d69d': '研究学生采纳维基百科信息时，信任和信息有用性发挥的作用。',
    'pub-21f2a01f808ceb': '研究学生使用即时通信工具开展小组项目讨论的集体意愿。',
}
TEACHING_PAPER_AWARDS = {
    'pub-8960b2ab15d69d': ('early-teaching-paper-2013', '本论文获武汉大学2013年度优秀教学研究论文一等奖。'),
}
TEACHING_ACTIVITIES = (
    'liu-linyao-phd-defence-2026',
    'mem-class-two-mentor-2026',
    'ai-faculty-training-2026',
    'cp-cup-experience-sharing-2026',
    'mem-assessor-training-2026',
    'hubei-life-market-research-video-2025',
    'sim-information-analysis-summer-school-2025',
    'sim-class-mentor-visit-2024',
    'sim-dongfang-dahua-visit-2024',
    'media-shidaofengfan-2023',
    'student-innovation-online-class-2022',
    'summer-teacher-training-2022',
    'faculty-curriculum-2021',
    'ems-li-yangjun-research-2019',
    'ems-research-mentor-profile-2017',
    'ems-undergraduate-teaching-roundtable-2013',
)
ACTIVITY_DATE_RANGES = {
    'mem-assessor-training-2026': '2026年7月3日至4日',
    'sim-dongfang-dahua-visit-2024': '6月25日至26日',
    'summer-teacher-training-2022': '2022年7月20日至8月31日',
}


class CompetitionAwards(HTMLParser):
    def __init__(self):
        super().__init__()
        self.awards = {}

    def handle_starttag(self, tag, attrs):
        if tag != 'li':
            return
        attrs = dict(attrs)
        team = attrs.get('data-competition-team')
        level = attrs.get('data-competition-level')
        rank = attrs.get('data-competition-rank')
        if team is None and level is None and rank is None:
            return
        award = attrs.get('id', '')
        if not award.startswith('award-') or not team or level not in LEVELS or rank not in RANKS:
            raise ValueError(f'Invalid competition award metadata: {award}')
        if award in self.awards:
            raise ValueError(f'Duplicate competition award: {award}')
        self.awards[award] = (team, level, rank)


def build_teaching(site):
    path = site / 'teaching.html'
    source = path.read_text(encoding='utf-8')
    section = STUDENT_RESULTS.search(source)
    if not section:
        raise ValueError('Missing student competition section')
    parser = CompetitionAwards()
    parser.feed(section[0])
    parser.close()
    awards = parser.awards.values()
    teams = {team for team, _, _ in awards}
    national_first = sum(level == 'national' and rank == 'first' for _, level, rank in awards)
    line = (f'<p id="competition-summary">本页累计收录指导 <strong>{len(teams)} 支学生团队</strong>'
            f'在湖北省赛和国赛获等级奖 <strong>{len(awards)} 次</strong>的记录，'
            f'其中国赛一等奖 <strong>{national_first} 次</strong>。</p>')
    rendered, count = SUMMARY.subn(line, section[0])
    if count != 1:
        raise ValueError('Expected one summary in the competition section')
    source = source[:section.start()] + rendered + source[section.end():]
    by_id = {row['id']: row for row in load_records(site)}
    source = replace_section(source, 'teaching-projects', lambda _: teaching_projects(by_id))
    source = replace_section(source, 'teaching-research', lambda _: teaching_research(site, by_id))
    honors = (row for row in by_id.values() if row['category'] == 'teaching' and row['date']
              and row['subcategory'] in {'教学获奖', '教学荣誉'})
    activities = (by_id[rid] for rid in TEACHING_ACTIVITIES)
    source = replace_section(source, 'teaching-honors',
                             lambda _: teaching_timeline('teaching-honors', '教学荣誉', honors))
    source = replace_section(source, 'academic-records',
                             lambda _: teaching_timeline('academic-records', '教学动态', activities))
    path.write_text(source, encoding='utf-8')


def teaching_projects(by_id):
    entries = []
    for row in by_id.values():
        if (row['category'] != 'teaching' or row['subcategory'] not in {'研究项目', '教学改革'}
                or row['role'] == '指导教师'):
            continue
        rid = row['id']
        title = escape(row['title'])
        detail = escape(row['detail'])
        links = source_links(row['sources'], css_class='source')
        news_link = f'<a class="source" href="news.html#{rid}">查看新闻动态</a>'
        entry = (f'<li id="{rid}"><a class="award-title" href="facts.html#record-{rid}">{title}</a>'
                 f'<p>{detail}</p><p class="source-address">{" ".join(filter(None, (links, news_link)))}</p></li>')
        entries.append((row['date'], entry))
    return ('<section class="block" id="teaching-projects"><h2>教改项目</h2>\n'
            + '\n'.join(group_records(entries, heading_id=None, list_class='records sourced')))


def teaching_research(site, by_id):
    research = (site / 'research.html').read_text(encoding='utf-8')
    papers = {entry[1]: entry[0] for entry in PAPER_LIST.finditer(research)}

    publications = []
    for rid in TEACHING_PAPERS:
        row = by_id[rid]
        anchor = 'teaching-study-eait' if rid == 'pub-39d2a0baefd7e3' else f'teaching-study-{rid}'
        item = papers[rid].replace(f'id="paper-{rid}"', f'id="{anchor}"', 1)
        notes = f'<p>{escape(TEACHING_PAPERS[rid])}</p>'
        link = f'<a class="source" href="research.html#paper-{rid}">查看科研论文条目</a>'
        if rid in TEACHING_PAPER_AWARDS:
            award_id, award_note = TEACHING_PAPER_AWARDS[rid]
            notes += f'<p>{escape(award_note)}</p>'
            link += ' ' + source_links(by_id[award_id]['sources'], css_class='source')
        item = item.replace('<p class="source-address">', notes + '<p class="source-address">', 1)
        end = item.rindex('</p>')
        publications.append((row['date'], item[:end] + ' ' + link + item[end:]))

    rid = 'luojia-teaching-forum-paper-2025'
    row = by_id[rid]
    authors, work = row['detail'].split('撰写的《', 1)
    title, award = work.rsplit('》', 1)
    publications.append((row['date'],
                         f'<li id="teaching-paper-award-{rid}">'
                         f'<a class="paper-title" href="facts.html#record-{rid}">{escape(title)}</a>'
                         f'<p class="paper-authors">{escape(authors)}</p>'
                         f'<p>本论文{escape(award)}</p>'
                         f'<p class="source-address"><a class="source" href="news.html#{rid}">查看获奖动态</a></p></li>'))

    return ('<section class="block" id="teaching-research"><h2>教学研究</h2>\n'
            + '\n'.join(group_records(publications, heading_id=None, list_class='records')))


def teaching_timeline(section_id, title, rows):
    entries = []
    for row in rows:
        rid = row['id']
        date = ACTIVITY_DATE_RANGES.get(rid, row['date_label'])
        if re.fullmatch(r'\d{4}(?:\.\d{2}){0,2}', date):
            date = ''.join(f'{int(part)}{unit}' for part, unit in zip(date.split('.'), '年月日'))
        detail = re.sub(r'^(?:\d{4}年)?\d{1,2}月\d{1,2}日(?:至(?:\d{1,2}月)?\d{1,2}日)?，',
                        '', row['detail'])
        sources = source_links(row['sources'], css_class='source')
        link = f'<a class="source" href="news.html#{rid}">查看动态</a>'
        anchor = 'project-' + rid if rid == 'student-innovation-online-class-2022' else rid
        entry = (f'<li id="{anchor}"><p><time datetime="{row["date"]}">{escape(date)}</time>，'
                 f'{escape(detail)}</p>{sources} {link}</li>')
        entries.append((row['date'], entry))
    return (f'<section class="block" id="{section_id}"><h2>{title}</h2>\n'
            + '\n'.join(group_records(entries, heading_id=None, list_class='records sourced')))
