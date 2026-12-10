#!/usr/bin/env python3
"""Cut the Yusei Magic marker font down to the characters the app uses and write site/fonts/yusei-magic.woff2.

The izakaya wall strips use it. Rerun after adding dishes with new kanji; a character that is missing just falls
back to the phone's own font. Needs `pip install fonttools brotli` and the full font, which is not kept in the repo:
  https://github.com/google/fonts/raw/main/ofl/yuseimagic/YuseiMagic-Regular.ttf   (SIL Open Font License 1.1)

  python3 tools/build-font.py path/to/YuseiMagic-Regular.ttf
"""
import sys
from pathlib import Path
from fontTools import subset

site = Path(__file__).resolve().parent.parent / 'site'
chars = set('0123456789円〆・ー、。！？')
chars.update(chr(c) for c in range(0x3041, 0x3097))   # hiragana
chars.update(chr(c) for c in range(0x30A1, 0x30FB))   # katakana
for f in ('izakaya.js', 'shokkenki.js', 'words.js'):
    chars.update(c for c in (site / f).read_text(encoding='utf-8') if ord(c) >= 0x3000)

out = site / 'fonts' / 'yusei-magic.woff2'
opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = ['*']   # keeps the vertical-writing forms of ー and small kana
font = subset.load_font(sys.argv[1], opts)
s = subset.Subsetter(opts)
s.populate(text=''.join(sorted(chars)))
s.subset(font)
subset.save_font(font, str(out), opts)
print(f'{out.name}: {len(chars)} characters, {out.stat().st_size // 1024} KB')
