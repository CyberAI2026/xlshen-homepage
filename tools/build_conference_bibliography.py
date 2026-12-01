"""Supply APA conference reference data from reviewed records and proceedings."""

from datetime import date
import json
from pathlib import Path
import re

from build_facts import load_records, safe_link
from conference_schedule import date_range, load_conference_events


CATALOG = re.compile(r'(<script type="application/json" id="qa-conference-bibliography">).*?(</script>)', re.S)
MONTHS = ('January', 'February', 'March', 'April', 'May', 'June', 'July',
          'August', 'September', 'October', 'November', 'December')
PLACES = {
    '北京': '北京，中国', '天津': '天津，中国', '江苏南京': '南京，江苏，中国',
    '吉林长春': '长春，吉林，中国', '四川成都': '成都，四川，中国',
    '江西南昌': '南昌，江西，中国', '浙江杭州': '杭州，浙江，中国',
    '湖北武汉': '武汉，湖北，中国', '湖南长沙': '长沙，湖南，中国',
    '福建厦门': '厦门，福建，中国', '陕西西安': '西安，陕西，中国',
    '黑龙江哈尔滨': '哈尔滨，黑龙江，中国', '香港大学': '香港，中国',
    '德国慕尼黑': '慕尼黑，德国', '新西兰奥克兰': '奥克兰，新西兰',
    '日本东京': '东京，日本', '泰国曼谷': '曼谷，泰国', '瑞士圣加仑': '圣加仑，瑞士',
    '美国亚利桑那州菲尼克斯': '菲尼克斯，亚利桑那州，美国',
    '美国夏威夷岛威可洛亚': '威可洛亚，夏威夷州，美国',
    '美国夏威夷州檀香山': '檀香山，夏威夷州，美国',
    '美国夏威夷州毛伊岛': '毛伊岛，夏威夷州，美国',
    '美国夏威夷州考艾岛科洛阿': '科洛阿，夏威夷州，美国',
    '美国布卢明顿': '布卢明顿，印第安纳州，美国',
    '美国得克萨斯州沃思堡': '沃思堡，得克萨斯州，美国',
    '西班牙巴塞罗那': '巴塞罗那，西班牙', '韩国济州岛': '济州岛，韩国',
}


def english_date_range(session):
    start = date.fromisoformat(session['start'])
    end = date.fromisoformat(session['end'])
    begins = f'{MONTHS[start.month - 1]} {start.day}'
    if start == end:
        return begins
    ends = str(end.day) if end.month == start.month else f'{MONTHS[end.month - 1]} {end.day}'
    return f'{begins}–{ends}'


def presentation(row, event):
    chinese = re.search(r'[\u3400-\u9fff]', row['title'])
    sessions = event['sessions']
    dates = [date_range(s, include_year=False) if chinese else english_date_range(s) for s in sessions]
    places = dict.fromkeys(PLACES.get(s['place'], s['place']) for s in sessions)
    poster = row['subcategory'] == '会议海报'
    return {
        'type': 'presentation',
        'date': '年' + '、'.join(dates) if chinese else ', ' + '; '.join(dates),
        'venue': event['name'],
        'location': '；'.join(places),
        'label': ('墙报展示' if poster else '会议报告') if chinese
                 else ('Poster presentation' if poster else 'Paper presentation'),
        'url': f'research.html#paper-{row["id"]}',
    }


def build_conference_bibliography(site):
    events = load_conference_events()
    publications = json.loads(Path(__file__).with_name('conference_publications.json').read_text(encoding='utf-8'))
    if publications.keys() - events.keys():
        raise ValueError('Published conference references must match a conference record')
    for rid, publication in publications.items():
        if (publication['type'] not in {'journal', 'proceedings'}
                or not publication['venue'] or not isinstance(publication['year'], int)
                or not safe_link(publication['url'], site)):
            raise ValueError(f'Invalid conference publication: {rid}')
    references = {
        row['id']: publications.get(row['id']) or presentation(row, events[row['id']])
        for row in load_records(site) if row['id'] in events
    }
    data = json.dumps(references, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    page = site / 'research-qa.html'
    html, found = CATALOG.subn(lambda entry: entry[1] + data + entry[2], page.read_text(encoding='utf-8'))
    if found != 1:
        raise ValueError('Expected one conference reference catalog on the Q&A page')
    page.write_text(html, encoding='utf-8')
