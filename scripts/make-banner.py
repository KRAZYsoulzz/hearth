#!/usr/bin/env python3
"""
Generate responsive WebP banners and manifest for Hilltop Hearth weekly banners.

Outputs:
  - public/banner/week-NN.webp (1800px wide, < 200KB)
  - public/banner/week-NN-900.webp (900px wide, < 200KB)
  - src/banner/manifest.json
"""

import json
import os
import re
import sys
from PIL import Image

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..'))
OUTPUT_DIR = os.path.join(REPO_ROOT, 'public', 'banner')
MANIFEST_PATH = os.path.join(REPO_ROOT, 'src', 'banner', 'manifest.json')
DEFAULT_WEEKLY_DIR = '/workspace/hearth-scene/weekly'

MAX_SIZE_BYTES = 195 * 1024  # Under 200 KB

MONTH_MAP = {
    'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
    'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12
}


def parse_weekly_filename(filename: str, current_year: int = 2026, prev_start_month: int | None = None):
    """
    Parse filename like 'Week 01 (Oct 25-31) - Halloween Week Pumpkin Carving.jpg'
    """
    m = re.match(r'^(?:.*?-\s*)?Week\s+(\d+)\s*\(([^)]+)\)\s*-\s*(.+?)\.jpe?g$', filename, re.IGNORECASE)
    if not m:
        return None
    week_num, date_range_str, title = m.groups()
    file_key = f"{os.environ.get('BANNER_PREFIX', '')}week-{int(week_num):02d}"

    rm = re.match(r'^([A-Za-z]+)\s+(\d+)\s*-\s*([A-Za-z]+)?\s*(\d+)$', date_range_str.strip())
    if not rm:
        raise ValueError(f"Cannot parse date range: '{date_range_str}' in '{filename}'")

    start_m_str, start_d_str, end_m_str, end_d_str = rm.groups()
    start_m = MONTH_MAP[start_m_str[:3].lower()]
    start_d = int(start_d_str)
    end_m = MONTH_MAP[end_m_str[:3].lower()] if end_m_str else start_m
    end_d = int(end_d_str)

    year = current_year
    if prev_start_month is not None and start_m < prev_start_month:
        year += 1

    start_year = year
    end_year = year + 1 if end_m < start_m else year

    start_date = f"{start_year:04d}-{start_m:02d}-{start_d:02d}"
    end_date = f"{end_year:04d}-{end_m:02d}-{end_d:02d}"

    return {
        'start': start_date,
        'end': end_date,
        'file': file_key,
        'title': title.strip(),
        '_year': year,
        '_start_month': start_m,
    }


def save_webp_under_limit(img: Image.Image, target_path: str, target_w: int) -> None:
    orig_w, orig_h = img.size
    target_h = round(orig_h * (target_w / orig_w))
    resized = img.resize((target_w, target_h), Image.Resampling.LANCZOS)

    quality = 85
    while quality >= 30:
        resized.save(target_path, 'WEBP', quality=quality, method=6)
        if os.path.getsize(target_path) < MAX_SIZE_BYTES:
            break
        quality -= 5

    final_size_kb = os.path.getsize(target_path) / 1024
    if final_size_kb >= 200:
        print(f"Warning: {os.path.basename(target_path)} is {final_size_kb:.1f} KB, exceeding 200KB limit!", file=sys.stderr)
    else:
        print(f"Generated {os.path.basename(target_path)}: {target_w}x{target_h}, {final_size_kb:.1f} KB (quality={quality})")


def convert_image(source_path: str, file_key: str, output_dir: str = OUTPUT_DIR) -> None:
    os.makedirs(output_dir, exist_ok=True)
    with Image.open(source_path) as raw_img:
        if raw_img.mode in ('RGBA', 'LA'):
            img = raw_img
        elif raw_img.mode != 'RGB':
            img = raw_img.convert('RGB')
        else:
            img = raw_img

        # 1800w variant
        save_webp_under_limit(img, os.path.join(output_dir, f"{file_key}.webp"), 1800)
        # 900w variant
        save_webp_under_limit(img, os.path.join(output_dir, f"{file_key}-900.webp"), 900)


def process_weekly_dir(weekly_dir: str, output_dir: str = OUTPUT_DIR, manifest_path: str = MANIFEST_PATH) -> None:
    if not os.path.isdir(weekly_dir):
        print(f"Error: Directory not found at '{weekly_dir}'", file=sys.stderr)
        sys.exit(1)

    filenames = sorted(os.listdir(weekly_dir))
    entries = []
    curr_year = 2026
    prev_m = None

    for fname in filenames:
        if not fname.lower().endswith(('.jpg', '.jpeg', '.webp', '.png')):
            continue
        parsed = parse_weekly_filename(fname, curr_year, prev_m)
        if not parsed:
            continue
        curr_year = parsed['_year']
        prev_m = parsed['_start_month']

        src_path = os.path.join(weekly_dir, fname)
        print(f"\nProcessing '{fname}' -> file '{parsed['file']}' ({parsed['start']} to {parsed['end']})...")
        convert_image(src_path, parsed['file'], output_dir)

        entries.append({
            'start': parsed['start'],
            'end': parsed['end'],
            'file': parsed['file'],
            'title': parsed['title']
        })

    os.makedirs(os.path.dirname(manifest_path), exist_ok=True)
    household_id = os.environ.get('BANNER_HOUSEHOLD', 'f81ab9b2-0de0-4451-afc1-ce767859de41')
    sets = {}
    if os.path.exists(manifest_path):
        try:
            loaded = json.load(open(manifest_path, encoding='utf-8'))
            if isinstance(loaded, dict):
                sets = loaded
        except Exception:
            sets = {}
    sets[household_id] = entries
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(sets, f, indent=2)
        f.write('\n')

    print(f"\nWrote manifest with {len(entries)} entries to {manifest_path}")


def main():
    target = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_WEEKLY_DIR

    if os.path.isdir(target):
        process_weekly_dir(target)
    elif os.path.isfile(target):
        fname = os.path.basename(target)
        parsed = parse_weekly_filename(fname)
        file_key = parsed['file'] if parsed else os.path.splitext(fname)[0]
        convert_image(target, file_key)
    else:
        print(f"Error: Target '{target}' is neither a file nor a directory", file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
