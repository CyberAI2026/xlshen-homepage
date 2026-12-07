"""Read verified conference schedules and format date ranges."""

from datetime import date
from html import escape
import json
from pathlib import Path
import re


CONFERENCE_TYPES = {'会议论文', '会议报告', '会议海报'}


def load_conference_events():
    events = {}
    for event in json.loads(Path(__file__).with_name('conference_events.json').read_text(encoding='utf-8')):
        for rid in event['records']:
            if rid in events:
                raise ValueError(f'Multiple conference schedules for {rid}')
            events[rid] = event
    return events


def load_conference_profiles(events=None):
    profiles = json.loads(Path(__file__).with_name('conference_profiles.json').read_text(encoding='utf-8'))
    if events is None:
        events = load_conference_events()
    by_record = {rid: profiles[event['profile']] for rid, event in events.items()}
    for profile in profiles.values():
        for rid in profile.get('service_records', ()):
            if rid in by_record:
                raise ValueError(f'Multiple conference profiles for {rid}')
            by_record[rid] = profile
    return by_record


def conference_sources(sources, profile):
    if not profile or any(source['url'] == profile['url'] for source in sources):
        return sources
    return [*sources, {'label': '会议简介', 'url': profile['url']}]


def conference_description(row, profile):
    abbreviation = profile.get('abbreviation')
    if not abbreviation:
        return '该会议' + profile['description']
    year = (row['date'] or '')[:4]
    # A role spanning several editions refers to the conference series.
    if year and not re.search(rf'{year}\s*[—–-]\s*\d{{4}}', row['title']):
        abbreviation += f' {year}'
    return f'{abbreviation} {profile.get("kind", "会议")}{profile["description"]}'


def conference_record(row, profile):
    if not profile:
        return row
    detail = row['detail']
    if detail and not detail.endswith(('。', '！', '？')):
        detail += '。'
    return {**row, 'detail': detail + conference_description(row, profile),
            'sources': conference_sources(row['sources'], profile)}


def date_range(session, *, numeric=False, include_year=True):
    start = date.fromisoformat(session['start'])
    end = date.fromisoformat(session['end'])
    if end < start:
        raise ValueError(f'Invalid conference date range: {session}')
    if numeric:
        label = start.strftime('%Y.%m.%d')
        if end == start:
            return label
        end_format = '%Y.%m.%d' if end.year != start.year else '%m.%d' if end.month != start.month else '%d'
        return label + '–' + end.strftime(end_format)
    label = f'{start.year}年' if include_year else ''
    label += f'{start.month}月{start.day}日'
    if end == start:
        return label
    suffix = f'{end.year}年' if end.year != start.year else ''
    if suffix or end.month != start.month:
        suffix += f'{end.month}月'
    return f'{label}至{suffix}{end.day}日'


def archive_date(event):
    return '、'.join(date_range(s, include_year=i == 0) for i, s in enumerate(event['sessions']))


def news_date_html(event):
    return '<br>'.join(f'<time datetime="{escape(s["start"])}">{date_range(s, numeric=True)}</time>'
                       for s in event['sessions'])


def conference_lead(event):
    sessions = event['sessions']
    first = sessions[0]
    place = '线上' if first['place'] == '线上' else f'在{first["place"]}'
    lead = f'{date_range(first)}，{event["name"]}{place}举行'
    for session in sessions[1:]:
        lead += f'，{date_range(session, include_year=False)}在{session["place"]}举行线下会议'
    return lead + '。'
