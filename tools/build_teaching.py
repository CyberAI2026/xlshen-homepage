"""Generate the totals shown with the student competition records."""
from html.parser import HTMLParser
import re


STUDENT_RESULTS = re.compile(r'<section\b[^>]*\bid="students"[^>]*>.*?</section>', re.S)
SUMMARY = re.compile(r'<p id="competition-summary">.*?</p>', re.S)
LEVELS = {'hubei', 'national'}
RANKS = {'special', 'first', 'second', 'third', 'gold', 'silver', 'bronze'}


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
    path.write_text(source[:section.start()] + rendered + source[section.end():], encoding='utf-8')
