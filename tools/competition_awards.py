"""Combine awards announced together for one team and one competition stage."""
from html import escape


AWARD_GROUPS = (
    (
        ('fact-ec293fd07ed681', 'sanchuang-shiji-national-innovation-2025',
         'sanchuang-shiji-national-creativity-2025', 'sanchuang-shiji-national-instructor-2025'),
        '单击此处添加标题', '时迹：AI赋能的AR四维时空折叠文旅平台', '贺超城、沈校亮',
        '常规赛全国总决赛', '一等奖、最佳创新奖和最佳创意奖', '优秀指导教师奖',
    ),
    (
        ('fact-9adbd6a8a7a3c1', 'excellent-sanchuang-instructor-2025'),
        '虚假寿司', '绿墨绘新途，智启新篇章——比亚迪映鉴新能源车企新征程', '沈校亮、王楠',
        '商务大数据分析实战赛全国总决赛', '一等奖', '优秀指导教师奖',
    ),
    (
        ('sanchuang-shiji-hubei-2025', 'sanchuang-shiji-hubei-instructor-2025'),
        '单击此处添加标题', '时迹：AI赋能的AR四维时空折叠文旅平台', '贺超城、沈校亮',
        '常规赛湖北赛区', '特等奖', '最佳指导教师奖',
    ),
    (
        ('sanchuang-byd-hubei-2025', 'sanchuang-byd-hubei-instructor-2025'),
        '虚假寿司', '绿墨绘新途，智启新篇章——比亚迪映鉴新能源车企新征程', '沈校亮、王楠',
        '商务大数据分析实战赛湖北赛区', '一等奖', '优秀指导教师奖',
    ),
)


def grouped_awards(by_id):
    groups = {}
    for ids, team, work, advisors, stage, awards, instructor_award in AWARD_GROUPS:
        lead = by_id[ids[0]]
        records = [by_id[rid] for rid in ids]
        if any(row['date'] != lead['date'] or row['subcategory'] != '竞赛指导' for row in records):
            raise ValueError(f'Grouped competition awards must share a date: {ids[0]}')
        sources = {}
        for row in records:
            for source in row['sources']:
                sources.setdefault(source['url'], source)
        result = f'获第十五届三创赛{stage}{awards}'
        group = f'“{team}”团队'
        groups[lead['id']] = {
            **lead,
            'aliases': ids[1:],
            'title': f'指导{group}{result}',
            'detail': f'{advisors}共同指导的{group}凭作品《{work}》{result}。沈校亮获{instructor_award}。',
            'brief': f'{advisors}共同指导的{group}{result}，沈校亮获{instructor_award}。',
            'sources': list(sources.values()),
        }
    return groups


def award_alias_markup(ids):
    return ''.join(f'<span id="{escape(rid)}" data-news-alias></span>' for rid in ids)
