import sys
from PIL import Image
src, dst, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.frombytes("RGBA", (w, h), open(src, "rb").read()[: w * h * 4])
scale = int(sys.argv[5]) if len(sys.argv) > 5 else 1
if scale > 1: im = im.resize((w * scale, h * scale), Image.NEAREST)
im.save(dst)
