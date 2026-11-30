#!/usr/bin/env python3
"""Build public retrieval metadata from a private paper manifest and PDF archive."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata
from urllib.parse import urlsplit
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
HEADINGS = re.compile(r'^\s*(?:references|works cited|bibliography|参\s*考\s*文\s*献)\s*$', re.I | re.M)


def normalize(value):
    value = unicodedata.normalize('NFKC', value).casefold()
    return re.sub(r'\s+', ' ', value).strip()


def term_pattern(alias):
    term = normalize(alias)
    start = r'(?<![a-z0-9])' if term[:1].isascii() else ''
    end = r'(?![a-z0-9])' if term[-1:].isascii() else ''
    return re.compile(start + re.escape(term) + end)


def ocr_pages(content, language_data):
    with tempfile.TemporaryDirectory(prefix='qa-corpus-ocr-') as work:
        pdf = Path(work) / 'source.pdf'
        pdf.write_bytes(content)
        subprocess.run(['pdftoppm', '-r', '188', '-gray', '-png', str(pdf), str(Path(work) / 'page')],
                       check=True, capture_output=True, timeout=90)
        pages = sorted(Path(work).glob('page-*.png'))

        def recognize(page):
            result = subprocess.run(
                ['tesseract', str(page), 'stdout', '--tessdata-dir', str(language_data), '-l', 'chi_sim',
                 '--psm', '3'], check=True, capture_output=True, timeout=90)
            return result.stdout.decode('utf-8', errors='replace')

        with ThreadPoolExecutor(max_workers=4) as pool:
            return list(pool.map(recognize, pages))


def extract_pages(blob, ocr_language_data):
    result = subprocess.run(['pdftotext', '-q', '-', '-'], input=blob, check=True, capture_output=True,
                            timeout=40)
    pages = result.stdout.decode('utf-8', errors='replace').rstrip('\f').split('\f')
    if sum(len(normalize(page)) for page in pages) < 550:
        if not ocr_language_data:
            raise ValueError('An image-based PDF requires OCR. Supply --ocr-language-data.')
        pages = ocr_pages(blob, ocr_language_data)
    if not any(len(normalize(page)) >= 180 for page in pages):
        raise ValueError('No usable text found after extraction')
    return pages


def find_concepts(row, pages, patterns):
    title = normalize(row['title'])
    first = normalize(' '.join(pages[:2]))
    text = '\n'.join(pages)
    end = HEADINGS.search(text)
    body = normalize(text[:end.start()] if end else text)
    scores = []
    for concept, terms in patterns:
        title_hits = sum(bool(term.search(title)) for term in terms)
        first_hits = sum(bool(term.search(first)) for term in terms)
        body_hits = sum(min(4, len(term.findall(body))) for term in terms)
        if not title_hits and (first_hits + body_hits < 3 or not first_hits and body_hits < 5):
            continue
        score = 30 * title_hits + 5 * min(3, first_hits) + min(10, body_hits)
        scores.append((score, concept))
    scores.sort(key=lambda match: (-match[0], match[1]))
    return [concept for _, concept in scores[:8]]


def build(manifest, archive_path, concepts, ocr_language_data):
    rows = json.loads(manifest.read_text(encoding='utf-8'))
    patterns = [(concept['id'], [term_pattern(alias) for alias in concept['aliases']])
                for concept in concepts]
    public = []
    seen = set()
    with ZipFile(archive_path) as archive:
        for row in rows:
            rid = row['id']
            if rid in seen:
                raise ValueError(f'Duplicate paper: {rid}')
            seen.add(rid)
            pages = []
            if row.get('pdf'):
                blob = archive.read(row['pdf'])
                if sha256(blob).hexdigest() != row['sha256']:
                    raise ValueError(f'PDF checksum mismatch: {rid}')
                try:
                    pages = extract_pages(blob, ocr_language_data)
                except (ValueError, subprocess.SubprocessError) as problem:
                    raise ValueError(f'Cannot index {rid}: {problem}') from problem

            article_url = f'research.html#paper-{rid}'
            declared_url = row.get('source_url', '')
            doi = row.get('doi', '')
            result = {
                'id': rid, 'title': row['title'], 'authors': row.get('authors', ''), 'year': row['year'],
                'doi': doi, 'venue': row.get('venue', ''),
                'url': 'https://doi.org/' + doi if doi else (
                    declared_url if urlsplit(declared_url).scheme == 'https' else article_url),
                'articleUrl': article_url, 'keywords': [row.get('category', '')],
                'concepts': find_concepts(row, pages, patterns),
                'availability': 'full-text' if pages else 'metadata-only',
            }
            if pages:
                result['indexedPages'] = len(pages)
            public.append(result)
    return {'version': 1, 'concepts': concepts, 'papers': public}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--ocr-language-data', type=Path)
    args = parser.parse_args()
    concepts = json.loads(Path(__file__).with_name('qa-concepts.json').read_text(encoding='utf-8'))
    result = build(args.manifest, args.archive, concepts, args.ocr_language_data)
    import argparse
    parser = argparse.ArgumentParser(description='Build the private research index outside the public site.')
    parser.add_argument('destination', type=Path)
    destination = parser.parse_args().destination.resolve()
    if (ROOT / 'site').resolve() in destination.parents:
        parser.error('Choose a private destination outside site/')
    destination.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    papers = result['papers']
    indexed = sum(paper['availability'] == 'full-text' for paper in papers)
    print(f'Indexed {len(papers)} papers, including {indexed} available full texts.')


if __name__ == '__main__':
    main()
