"""Set the tab behavior for links in the released HTML."""

from html import escape
from html.parser import HTMLParser
from pathlib import PurePosixPath
import re
from urllib.parse import urlsplit


PREVIEWABLE = {'.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif'}
SITE_HOSTS = {'xlshen.cn', 'www.xlshen.cn'}


class LinkTargets(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=False)
        self.line_starts = [0] + [m.end() for m in re.finditer('\n', source)]
        self.edits = []

    def handle_starttag(self, tag, attrs):
        if tag != 'a':
            return
        attrs = dict(attrs)
        href = attrs.get('href')
        if not href:
            return
        url = urlsplit(href)
        if url.scheme not in ('', 'http', 'https'):
            return

        old_attrs = attrs.copy()
        # Next to inline certificate and image links, a bare download marker came
        # from the catalog generator. Links with a filename remain downloads.
        if 'download' in attrs and not attrs['download'] and PurePosixPath(url.path).suffix.lower() in PREVIEWABLE:
            attrs.pop('download')

        external = bool(url.netloc) and (url.hostname or '').rstrip('.') not in SITE_HOSTS
        rel = (attrs.get('rel') or '').split()
        if external and 'download' not in attrs:
            attrs['target'] = '_blank'
            if 'noopener' not in rel:
                attrs['rel'] = ' '.join([*rel, 'noopener'])
        elif not external and (attrs.get('target') or '').lower() not in ('', '_self'):
            attrs.pop('target')
            if 'noopener' in rel:
                rel = [value for value in rel if value != 'noopener']
                if rel:
                    attrs['rel'] = ' '.join(rel)
                else:
                    attrs.pop('rel')

        if attrs == old_attrs:
            return

        original = self.get_starttag_text()
        attributes = [name if value is None else f'{name}="{escape(value, quote=True)}"'
                      for name, value in attrs.items()]
        updated = '<a ' + ' '.join(attributes) + '>'
        line, column = self.getpos()
        offset = self.line_starts[line - 1] + column
        self.edits.append((offset, len(original), updated))


def set_link_targets(files):
    for path in files.values():
        if path.suffix != '.html':
            continue
        source = path.read_text(encoding='utf-8')
        parser = LinkTargets(source)
        parser.feed(source)
        parser.close()
        if parser.edits:
            parts = []
            start = 0
            for offset, length, updated in parser.edits:
                parts.extend((source[start:offset], updated))
                start = offset + length
            parts.append(source[start:])
            path.write_text(''.join(parts), encoding='utf-8')
