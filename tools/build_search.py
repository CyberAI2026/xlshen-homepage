"""Index the public homepage records and named sections for on-site search."""

from dataclasses import dataclass, field
from html.parser import HTMLParser
import json
from pathlib import Path
import re

from build_facts import CATEGORIES, load_records
from archive_labels import archive_tag


PAGES = {
    'about.html': '关于我',
    'research.html': '科研',
    'teaching.html': '教学',
    'service.html': '社会服务',
    'honors.html': '荣誉与奖励',
    'news.html': '新闻动态',
    'facts.html': '成果与活动',
    'course-lab.html': '课程实验',
    'information-reception-lab.html': '信息接收者分布实验室',
    'research-qa.html': '科研 AI 问答实验室',
}
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param',
        'source', 'track', 'wbr'}
SKIP_TEXT = {'aside', 'button', 'footer', 'header', 'nav', 'noscript', 'script', 'select', 'style',
             'template'}
SKIP_CLASSES = {'source-address', 'source-url'}
ID = re.compile(r'[A-Za-z0-9_:-]+\Z')


@dataclass
class Element:
    tag: str
    attrs: dict = field(default_factory=dict)
    parts: list = field(default_factory=list)

    def elements(self):
        yield self
        for part in self.parts:
            if isinstance(part, Element):
                yield from part.elements()

    def text(self, exclude=()):
        if (self.tag in SKIP_TEXT or self.tag in exclude or
                SKIP_CLASSES.intersection(self.attrs.get('class', '').split())):
            return ''
        return ' '.join(' '.join(part.text(exclude) if isinstance(part, Element) else part
                                 for part in self.parts).split())

    def heading(self, tag):
        return next((node for node in self.elements() if node.tag == tag), Element(tag))

    def by_class(self, name):
        return next((node.text() for node in self.elements()
                     if name in node.attrs.get('class', '').split()), '')


class MainParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.root = Element('main')
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Element(tag, dict(attrs))
        self.stack[-1].parts.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].parts.append(Element(tag, dict(attrs)))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1].parts.append(data)


def read_main(path):
    source = path.read_text(encoding='utf-8')
    bounds = re.search(r'<main\b[^>]*>(.*?)</main>', source, re.S | re.I)
    if not bounds:
        raise ValueError(f'Missing main element in {path.name}')
    parser = MainParser()
    parser.feed(bounds[1])
    parser.close()
    return parser.root


def record_target(row, anchors):
    rid = row['id']
    if rid == 'teaching-reception-lab':
        return 'information-reception-lab.html', 'home'
    candidates = [
        ('research.html', f'paper-{rid}'),
        ('research.html', f'project-{rid}'),
        ('research.html', f'research-{rid}'),
        ('teaching.html', f'award-{rid}'),
        ('teaching.html', rid),
        ('teaching.html', f'project-{rid}'),
        ('service.html', rid),
        ('honors.html', f'award-{rid}'),
        ('honors.html', rid),
        ('news.html', rid),
        ('facts.html', f'record-{rid}'),
    ]
    return next((page, anchor) for page, anchor in candidates if anchor in anchors[page])


def record_entry(row, anchors):
    page, anchor = record_target(row, anchors)
    node = anchors[page][anchor]
    news = anchors['news.html'].get(row['id'], Element('li'))
    title = node.by_class('paper-title') or row['title']
    kind = archive_tag(row) if archive_tag(row) == '学会与校内服务' else row['subcategory']
    label = ' · '.join([CATEGORIES[row['category']][0], kind])
    keywords = [row['subcategory'] if kind != row['subcategory'] else '',
                row['role'], news.by_class('entry-title'), node.by_class('paper-authors'),
                node.by_class('paper-meta')]
    for source in row['sources']:
        keywords.append(source.get('label'))
        if 'doi.org/' in source['url']:
            keywords.append(source['url'].split('doi.org/', 1)[1])
    return {
        'title': title,
        'url': f'{page}#{anchor}',
        'label': label,
        'date': row['date_label'] or row['date'] or '',
        'summary': row['detail'],
        'keywords': ' '.join(dict.fromkeys(word for word in keywords if word and word not in title)),
    }


def page_entries(page, main, profile_aliases):
    label = PAGES[page]
    title = main.heading('h1').text() or label
    contents = main.by_class('lead') or main.text(exclude={'section', 'h1', 'h2', 'ul', 'ol'})
    keywords = label
    if page == 'about.html':
        contents = main.by_class('profile-intro')
        keywords = f'{label} {profile_aliases} 个人简介'
    if page != 'information-reception-lab.html':
        yield {'title': title, 'url': page, 'label': '栏目', 'summary': contents[:800],
               'keywords': keywords}

    if page in {'facts.html', 'news.html'}:
        return
    for node in main.elements():
        if node.tag != 'section':
            continue
        heading = node.heading('h2')
        anchor = node.attrs.get('id') or heading.attrs.get('id')
        title = heading.text()
        if page == 'information-reception-lab.html' and anchor == 'home':
            title = label
        if anchor and title:
            contents = node.text(exclude={'ul', 'ol'}) if page != 'about.html' else node.text()
            yield {'title': title, 'url': f'{page}#{anchor}', 'label': label,
                   'summary': contents[:800]}


def build_search(site):
    mains = {page: read_main(site / page) for page in PAGES}
    home = read_main(site / 'index.html')
    profile_aliases = ' '.join((home.heading('h1').text(), home.by_class('name-en')))
    anchors = {page: {node.attrs['id']: node for node in main.elements() if node.attrs.get('id')}
               for page, main in mains.items()}
    entries = {entry['url']: entry for page, main in mains.items()
               for entry in page_entries(page, main, profile_aliases)}
    records = sorted(load_records(site), key=lambda row: row['date'] or '', reverse=True)
    for row in records:
        entry = record_entry(row, anchors)
        if entry['url'] in entries:
            overall = entries[entry['url']]
            entry['keywords'] = ' '.join((entry['keywords'], overall['title'], overall['summary']))
        entries[entry['url']] = entry

    for url in entries:
        page, separator, anchor = url.partition('#')
        if page not in PAGES or separator and (not ID.fullmatch(anchor) or anchor not in anchors[page]):
            raise ValueError(f'Invalid search destination: {url}')
    index = json.dumps(list(entries.values()), ensure_ascii=False, separators=(',', ':')) + '\n'
    (site / 'assets/site-search-index.json').write_text(index, encoding='utf-8')


if __name__ == '__main__':
    build_search(Path(__file__).resolve().parents[1] / 'site')
