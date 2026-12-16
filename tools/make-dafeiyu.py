# 从“大肥鱼”三视图生成网页素材（抠图 + 贴纸描边 + 圆形头像 + 图标）。
# 原图：大肥鱼/dafeiyu-chibi-character-sheet.png（只在本机，不上传）
# 运行：python tools/make-dafeiyu.py   → 输出到 img/
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..')
SRC = os.path.join(ROOT, '大肥鱼', 'dafeiyu-chibi-character-sheet.png')
OUT = os.path.join(ROOT, 'img')
LANCZOS = Image.Resampling.LANCZOS if hasattr(Image, 'Resampling') else Image.LANCZOS

# 三视图里每个角度的大致范围（原图 1448×1086）
VIEWS = {
    'front': (40, 0, 545, 625),
    'side': (545, 0, 960, 625),
    'back': (960, 0, 1448, 625),
}


def cutout(img):
    """去掉与边缘相连的白色/浅灰背景（含地面阴影），返回 RGBA。"""
    rgb = np.asarray(img.convert('RGB')).astype(np.int16)
    mn, mx = rgb.min(axis=2), rgb.max(axis=2)
    cand = (mn > 196) & ((mx - mn) < 28)  # 接近白色、低饱和度
    mask = Image.fromarray(np.where(cand, 255, 0).astype(np.uint8)).copy()  # copy：否则 floodfill 改不动
    w, h = mask.size
    seeds = [(x, y) for x in range(0, w, 3) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 3) for x in (0, w - 1)]
    for xy in seeds:
        if mask.getpixel(xy) == 255:
            ImageDraw.floodfill(mask, xy, 100)
    bg = np.asarray(mask) == 100
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    # 收边：先腐蚀 1px 去白边，再轻微羽化
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    out = img.convert('RGBA')
    out.putalpha(alpha)
    return out.crop(out.getbbox())


def sticker(rgba, border=7):
    """贴纸效果：白色描边 + 淡蓝投影。"""
    pad = border * 4
    w, h = rgba.size
    canvas = Image.new('RGBA', (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    a = Image.new('L', canvas.size, 0)
    a.paste(rgba.getchannel('A'), (pad, pad))
    outline = a.filter(ImageFilter.MaxFilter(border * 2 + 1)).filter(ImageFilter.GaussianBlur(1))
    sh = outline.filter(ImageFilter.GaussianBlur(7)).point(lambda v: int(v * .35))
    shadow_layer = Image.new('RGBA', canvas.size, (30, 45, 150, 0))
    shadow_layer.putalpha(sh)
    canvas.alpha_composite(shadow_layer, (0, 6))
    white = Image.new('RGBA', canvas.size, (255, 255, 255, 0))
    white.putalpha(outline)
    canvas.alpha_composite(white)
    canvas.alpha_composite(rgba, (pad, pad))
    return canvas.crop(canvas.getbbox())


def round_bg(size, top=(238, 243, 255), bottom=(190, 207, 255)):
    """圆形头像背景：上浅下深的海蓝渐变 + 几个小泡泡。"""
    grad = np.linspace(0, 1, size)[:, None]
    arr = np.zeros((size, size, 4), np.uint8)
    for i in range(3):
        arr[..., i] = np.broadcast_to((top[i] * (1 - grad) + bottom[i] * grad).astype(np.uint8), (size, size))
    arr[..., 3] = 255
    im = Image.fromarray(arr, 'RGBA')
    d = ImageDraw.Draw(im)
    for cx, cy, r in [(.13, .30, .035), (.08, .44, .02), (.88, .22, .03), (.92, .36, .018)]:
        d.ellipse([(cx - r) * size, (cy - r) * size, (cx + r) * size, (cy + r) * size],
                  fill=(255, 255, 255, 140), outline=(255, 255, 255, 230), width=max(1, size // 128))
    return im


def head_avatar(cut, box, size, y_off=.03):
    """把抠好的头部放进圆形背景里（box 是在抠图坐标里的头部方框）。"""
    head = cut.crop(box)
    bg = round_bg(size)
    s = size / head.width
    head = head.resize((round(head.width * s), round(head.height * s)), LANCZOS)
    bg.alpha_composite(head, ((size - head.width) // 2, round(size * y_off)))
    m = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(m).ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    bg.putalpha(m.resize((size, size), LANCZOS))
    return bg


def head_box(cut, frac=0.66):
    """取上半身正方形（边长 = 高度 × frac，左右居中，顶部对齐）。"""
    w, h = cut.size
    side = int(h * frac)
    x0 = (w - side) // 2
    return (x0, 0, x0 + side, side)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    sheet = Image.open(SRC)
    cuts = {k: cutout(sheet.crop(v)) for k, v in VIEWS.items()}

    # 立绘（贴纸风）
    sticker(cuts['front']).save(os.path.join(OUT, 'dafeiyu.webp'), quality=90, method=6)

    # 头像：正面=平时，侧面=思考中，背面=转身去干饭（出错/繁忙）
    names = {'front': 'avatar', 'side': 'avatar-think', 'back': 'avatar-sorry'}
    for k, n in names.items():
        head_avatar(cuts[k], head_box(cuts[k]), 256).save(os.path.join(OUT, n + '.webp'), quality=90, method=6)

    # 应用图标（方形，不透明）
    icon = head_avatar(cuts['front'], head_box(cuts['front']), 512)
    flat = Image.new('RGB', icon.size, (238, 243, 255))
    flat.paste(icon, mask=icon.getchannel('A'))
    flat.save(os.path.join(OUT, 'icon-512.png'), optimize=True)
    flat.resize((192, 192), LANCZOS).save(os.path.join(OUT, 'icon-192.png'), optimize=True)
    flat.resize((180, 180), LANCZOS).save(os.path.join(OUT, 'apple-touch-icon.png'), optimize=True)
    for f in sorted(os.listdir(OUT)):
        print(f, os.path.getsize(os.path.join(OUT, f)))
