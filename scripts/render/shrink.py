# Shrink rendered pictures in place: 256 colours (with alpha) instead of millions. The kits are
# flat-shaded, so it looks the same and is about 7 times smaller. Run by scripts/copy-rendered.ts.
#
#   python3 scripts/render/shrink.py <picture.png> ...

import sys
from PIL import Image

for path in sys.argv[1:]:
    Image.open(path).convert('RGBA').quantize(256, method=Image.Quantize.FASTOCTREE).save(path, 'PNG', optimize=True)
