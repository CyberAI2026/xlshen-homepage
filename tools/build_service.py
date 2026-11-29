"""Order the annual service entries by their dates in the archive."""
import re

from build_facts import load_records
from build_research import group_records, replace_section


ENTRY = re.compile(r'<li id="([a-z0-9-]+)"[^>]*>.*?</li>', re.S)


def build_service(site):
    by_id = {row['id']: row for row in load_records(site) if row['category'] == 'service'}
    path = site / 'service.html'

    def annual_records(section):
        entries = []
        seen = set()
        for entry in ENTRY.finditer(section):
            rid = entry[1]
            row = by_id.get(rid)
            if not row or not row['date'] or rid in seen:
                raise ValueError(f'Service entry must have a unique dated archive record: {rid}')
            entries.append((row['date'], entry[0]))
            seen.add(rid)
        if not entries or len(entries) != section.count('<li'):
            raise ValueError('Could not read the annual service records')
        heading = section.split('</h2>', 1)[0] + '</h2>\n'
        return heading + '\n'.join(group_records(entries, heading_id=None, list_class='records sourced'))

    source = path.read_text(encoding='utf-8')
    path.write_text(replace_section(source, 'academic-records', annual_records), encoding='utf-8')
