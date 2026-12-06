"""Group public service records by the work performed."""
from collections import defaultdict
from html import escape

from build_facts import load_records, source_links
from build_research import group_records


SECTIONS = (
    ('editorial-work', '期刊建设与编审'),
    ('conference-organization', '学术会议组织'),
    ('campus-service', '协会与校内服务'),
    ('mem-program', 'MEM项目建设'),
    ('public-industry-service', '政府与企业服务'),
    ('activity-exchange', '活动交流'),
)

RECORD_SECTIONS = {
    '期刊工作': 'editorial-work',
    '会议服务': 'conference-organization',
    '学术服务': 'conference-organization',
    '学术会议': 'conference-organization',
    '社会服务': 'campus-service',
    '青年教职工交流': 'campus-service',
    '校园志愿服务': 'campus-service',
    '学术交流': 'activity-exchange',
    '学术讲座': 'activity-exchange',
    '活动交流': 'activity-exchange',
}

MEM_RECORDS = {
    'whu-mem-open-day-2026',
    'mem-offline-admissions-briefing-2026',
    'mem-welcome-2026',
    'mem-national-presentation-2026',
    'mem-xian-alumni-2026',
    'mem-alumni-advisors-2026',
    'fact-9d6e7dbd36d1e4',
    'whu-mem-committee-2025',
    'sim-mem-director-2024',
}

# The projects also appear in the research catalog under their original IDs.
COMMISSIONED_PROJECTS = {
    'hubei-livestream-governance-2021',
    'early-project-ningdong-project-management',
    'early-project-target-cascading',
    'early-project-hubei-electricity',
}

SECTION_OVERRIDES = {
    'ami-university-journal-seminar-2026': 'editorial-work',
    'early-emerald-associate-editor-2020': 'editorial-work',
    'early-emerald-reviewer-2019': 'editorial-work',
    'china-intelligence-annual-conference-2025': 'conference-organization',
    'early-surrey-cooperation-platform': 'campus-service',
    **dict.fromkeys(MEM_RECORDS, 'mem-program'),
    **dict.fromkeys(COMMISSIONED_PROJECTS, 'public-industry-service'),
}

ALTERNATE_IDS = {'management-science-editor-2016': 'early-management-science-associate-editor-2016'}


def service_entry(row):
    rid = row['id']
    title = escape(row['title'])
    destination = f'research.html#project-{rid}' if rid in COMMISSIONED_PROJECTS else f'news.html#{rid}'
    links = source_links(row['sources'], css_class='source')
    alternate = f'<span id="{ALTERNATE_IDS[rid]}"></span>' if rid in ALTERNATE_IDS else ''
    detail = f'<p>{escape(row["detail"])}</p>' if row['detail'].rstrip('。') != row['title'] else ''
    return (f'<li id="{rid}">{alternate}<a class="award-title" href="{destination}">{title}</a>'
            f'{detail}{links}</li>')


def build_service(site):
    sections = defaultdict(list)
    alternate_ids = set(ALTERNATE_IDS.values())
    for row in load_records(site):
        rid = row['id']
        section = SECTION_OVERRIDES.get(rid)
        if (row['category'] != 'service' and not section) or rid in alternate_ids:
            continue
        section = section or RECORD_SECTIONS.get(row['subcategory'], 'activity-exchange')
        sections[section].append((row['date'] or '', service_entry(row)))

    nav = ['<nav id="academic-records" class="actions archive-jumps" aria-label="社会服务栏目快速跳转">']
    blocks = []
    for section, title in SECTIONS:
        if not sections[section]:
            continue
        nav.append(f'  <a class="button secondary" href="#{section}" target="_self">{title}</a>')
        records = ''.join(group_records(sections[section], heading_id=None, list_class='records sourced'))
        blocks.append(f'<section class="block" id="{section}"><h2>{title}</h2>\n{records}</section>')
    nav.append('  <a class="button secondary" href="news.html?category=service">服务动态</a>')
    nav.append('</nav>')

    path = site / 'service.html'
    head, main = path.read_text(encoding='utf-8').split('<main id="main">', 1)
    _, footer = main.split('</main>', 1)
    intro = ('<main id="main"><div class="wrap inner"><h1>社会服务</h1>\n'
             '<a class="category-entry" href="facts.html?category=service">查看社会服务记录与来源 →</a>\n')
    body = '\n'.join(nav + blocks)
    path.write_text(f'{head}{intro}{body}\n</div></main>{footer}', encoding='utf-8')
