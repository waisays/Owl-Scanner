# merge-locale-strings.py - Usage: python3 scripts/merge-locale-strings.py <strings.json>
# Deep-merges new UI strings into src/i18n/locales/<lang>.json. The input file maps a
# language code to a nested object, e.g. {"en": {"auth": {"login": "Log in"}}, "de": {...}}.
# Existing keys are overwritten, everything else is kept; output format matches the repo
# (2-space indent, UTF-8, trailing newline). Run scripts/check-locales.js afterwards.
import json
import os
import sys

LOCALES = os.path.join(os.path.dirname(__file__), '..', 'src', 'i18n', 'locales')


def merge(target, extra):
    for key, value in extra.items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            merge(target[key], value)
        else:
            target[key] = value


with open(sys.argv[1], encoding='utf-8') as f:
    strings = json.load(f)
for lang, extra in strings.items():
    path = os.path.join(LOCALES, f'{lang}.json')
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    merge(data, extra)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    print('merged', lang)
