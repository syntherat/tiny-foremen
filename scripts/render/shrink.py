# Shrink rendered pictures in place: 256 colours (with alpha) instead of millions. The kits are
# flat-shaded, so it looks the same and is about 7 times smaller. Run by scripts/copy-rendered.ts.
#
#   python3 scripts/render/shrink.py [--fine] <picture.png> ...
#
# --fine: for a sheet with many people on it, whose skin and clothes need more than 256 colours: 64 shades of
# each of red, green and blue instead, and nothing left under what can't be seen. About half the size.

import sys
from PIL import Image

def fine(picture):
    *colours, alpha = picture.split()
    alpha = alpha.point(lambda v: 0 if v < 8 else 255 if v > 247 else (v & 0xF0) + 8)
    less = Image.merge('RGBA', [c.point(lambda v: (v & 0xFC) + 2) for c in colours] + [alpha])
    return Image.composite(less, Image.new('RGBA', less.size), alpha.point(lambda v: 255 if v else 0))


for path in [a for a in sys.argv[1:] if a != '--fine']:
    if '--fine' in sys.argv:
        fine(Image.open(path).convert('RGBA')).save(path, 'PNG', optimize=True)
        continue
    Image.open(path).convert('RGBA').quantize(256, method=Image.Quantize.FASTOCTREE).save(path, 'PNG', optimize=True)
