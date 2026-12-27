"""Pictures of the Android app from the drawn head and logo (icon.png and logo.png of logo.py):
    python art/android.py <folder with icon.png and logo.png> [folder for the picture of the store]"""
import os
import sys

from PIL import Image, ImageDraw

from logo import app_icon, burst, put_head

RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'android', 'app', 'src', 'main', 'res')
DENSITY = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def save(img, kind, density, name):
    d = os.path.join(RES, f'{kind}-{density}')
    os.makedirs(d, exist_ok=True)
    img.save(os.path.join(d, name), quality=90, method=6)


def rounded(img, part=0.2):
    m = Image.new('L', (img.width * 4,) * 2)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, m.width - 1, m.height - 1), m.width * part, fill=255)
    img = img.convert('RGBA')
    img.putalpha(m.resize(img.size, Image.LANCZOS))
    return img


if __name__ == '__main__':
    src = sys.argv[1]
    head, logo = (Image.open(os.path.join(src, f'{n}.png')).convert('RGBA') for n in ('icon', 'logo'))
    logo = logo.crop(logo.getbbox())
    back, front = burst(864).convert('RGB'), put_head(Image.new('RGBA', (864, 864)), head, 0.6)  # (launchers show the inner 72 of 108)
    whole = rounded(app_icon(head, 512))
    for d, k in DENSITY.items():
        size = lambda dp: (round(dp * k),) * 2
        save(back.resize(size(108), Image.LANCZOS), 'mipmap', d, 'ic_back.webp')
        save(front.resize(size(108), Image.LANCZOS), 'mipmap', d, 'ic_front.webp')
        save(whole.resize(size(48), Image.LANCZOS), 'mipmap', d, 'ic_launcher.webp')
        w = min(round(280 * k), logo.width)
        save(logo.resize((w, round(logo.height * w / logo.width)), Image.LANCZOS), 'drawable', d, 'splash.webp')
    if len(sys.argv) > 2:
        app_icon(head, 512).save(os.path.join(sys.argv[2], 'icon-512.png'), optimize=True)
