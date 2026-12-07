"""Share the public archive labels across news, records, and the homepage."""

from html import escape
from urllib.parse import urlencode


PAPER_REPRINT = '论文转载'
TAG_GROUPS = {
    '学术论文': {'期刊论文', '期刊录用', '期刊导言', '编辑社论', '会议论文', '会议报告', '会议海报'},
    PAPER_REPRINT: set(),
    '期刊工作': {'期刊服务'},
    '会议服务': set(),
    'MEM项目': set(),
    '政府与企业服务': set(),
    '协会与校内服务': {'社会服务', '青年教职工交流', '校园志愿服务'},
    '活动交流': {'学术交流', '学术讲座', '学术会议', '会议预告'},
    '研究项目': {'教学改革', '项目获批'},
    '教学荣誉': {'教学获奖'},
    '学术荣誉': {'科研获奖', '学术影响', '人才计划'},
    '榜单发布': set(),
    '证书日期': set(),
    '专利软著': {'软件著作权', '发明专利', '知识产权'},
    '竞赛指导': set(),
    '研究生培养': {'研究生暑期学校'},
    '教学培训': set(),
    '教学报道': set(),
    '课程实验': set(),
    '教学资源': {'课程建设', '教材出版'},
    '社会影响': set(),
    '专家引用': set(),
    '著作与其他成果': {'学术专著', '书籍章节', '学位论文', '研究工具'},
}
TAGS = {kind: label for label, kinds in TAG_GROUPS.items() for kind in kinds | {label}}
RESEARCH_CITATION_TYPES = {'社会影响', '专家引用'}
SERVICE_TAGS = {'期刊工作', '会议服务', 'MEM项目', '政府与企业服务', '协会与校内服务'}


def archive_tag(row):
    return row.get('archive_tag') or TAGS[row['subcategory']]


def tag_link(label, page, css_class):
    filters = {'tag': label}
    if label in SERVICE_TAGS:
        filters['category'] = 'service'
    href = page + '?' + urlencode(filters)
    return (f'<a class="{css_class}" data-archive-tag="{escape(label)}" '
            f'href="{escape(href)}">{escape(label)}</a>')
