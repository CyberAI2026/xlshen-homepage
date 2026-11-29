"""Build the competition summary and the teaching research list."""
from html import escape
from html.parser import HTMLParser
import re

from build_facts import load_records
from build_research import PAPER_LIST, replace_section


STUDENT_RESULTS = re.compile(r'<section\b[^>]*\bid="students"[^>]*>.*?</section>', re.S)
SUMMARY = re.compile(r'<p id="competition-summary">.*?</p>', re.S)
LEVELS = {'hubei', 'national'}
RANKS = {'special', 'first', 'second', 'third', 'gold', 'silver', 'bronze'}
TEACHING_PAPERS = {
    'pub-20f9616100bedf': '研究大学生如何在冲突与负面情绪的影响下产生网络失范行为，以及儒家价值观的调节作用。',
    'teaching-digital-human-paper': '研究虚拟数字人教师的特征如何影响在线学习效果。',
    'pub-39d2a0baefd7e3': '采用序贯混合研究方法，研究在线学习平台如何通过免费增值模式维持运营。',
    'pub-08720bde9652a3': '研究虚拟世界中的协作学习，以及学生参与小组学习的集体意愿。',
    'pub-c179416a2bc395': '结合自我决定理论和关系质量理论，研究学生在大规模开放在线课程中的学习投入。',
    'pub-8960b2ab15d69d': '研究学生采纳维基百科信息时，信任和信息有用性发挥的作用。',
    'pub-533a5b2cb5de71': '以大学生使用即时通信工具讨论课程和小组项目为情境，研究协作技术的群体采纳。',
    'pub-6479cff0b5088e': '以使用 QQ 群开展团队协作的大学生为对象，研究社会影响和使用经验对共同使用意愿的作用。',
    'pub-439b6bfffc78b1': '以大学生为对象，研究社交网络支持的团队协作中集体参与意愿的性别差异。',
    'pub-21f2a01f808ceb': '研究学生使用即时通信工具开展小组项目讨论的集体意愿。',
}
TEACHING_PAPER_AWARDS = ('luojia-teaching-forum-paper-2025', 'early-teaching-paper-2013')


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
    path.write_text(replace_section(source, 'teaching-research', lambda _: teaching_research(site)),
                    encoding='utf-8')


def teaching_research(site):
    by_id = {row['id']: row for row in load_records(site)}
    research = (site / 'research.html').read_text(encoding='utf-8')
    papers = {entry[1]: entry[0] for entry in PAPER_LIST.finditer(research)}

    publications = []
    for rid in sorted(TEACHING_PAPERS, key=lambda rid: by_id[rid]['date'], reverse=True):
        row = by_id[rid]
        anchor = 'teaching-study-eait' if rid == 'pub-39d2a0baefd7e3' else f'teaching-study-{rid}'
        item = papers[rid].replace(f'id="paper-{rid}"', f'id="{anchor}"', 1)
        item = item.replace('<p class="paper-meta">', f'<p class="paper-meta">{row["date"][:4]} · ', 1)
        item = item.replace('<p class="source-address">',
                            f'<p>{escape(TEACHING_PAPERS[rid])}</p><p class="source-address">', 1)
        link = f'<a class="source" href="research.html#paper-{rid}">查看科研论文条目</a>'
        end = item.rindex('</p>')
        publications.append(item[:end] + ' ' + link + item[end:])

    awards = []
    for rid in TEACHING_PAPER_AWARDS:
        row = by_id[rid]
        awards.append(f'<li id="teaching-paper-award-{rid}">'
                      f'<a class="award-title" href="facts.html#record-{rid}">{escape(row["title"])}</a>'
                      f'<p>{row["date"][:4]} 年 · {escape(row["detail"])}</p>'
                      f'<p class="source-address"><a class="source" href="news.html#{rid}">查看获奖动态</a></p></li>')

    return ('<section class="block" id="teaching-research"><h2>教学研究</h2>\n'
            '<h3>发表论文</h3><ul class="records">\n' + '\n'.join(publications) + '\n</ul>\n'
            '<h3>教学论文获奖</h3><ul class="records">\n' + '\n'.join(awards) + '\n</ul>\n')
