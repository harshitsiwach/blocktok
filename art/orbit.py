"""Rebuild the original menu matte with Python, Pillow and NumPy."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "client/public/orbit.webp"
W, H = 2880, 1620
R = np.random.default_rng(708)
x, y = np.meshgrid(np.arange(W, dtype="f") / W, np.arange(H, dtype="f") / H)


def rgb(code):
    return np.frombuffer(bytes.fromhex(code), dtype="uint8").astype("f")


def mix(a, b, t):
    return a + np.clip(t, 0, 1)[..., None] * (b - a)


def noise(nx, ny):
    patch = Image.fromarray(R.standard_normal((int(ny), int(nx)), dtype="f"))
    return np.asarray(patch.resize((W, H), Image.Resampling.BICUBIC))


def clouds(nx, ny, steps=7, fade=.53):
    return sum(noise(nx << i, ny << i) * fade ** i for i in range(steps))


def glow(dx, dy, height, width=None):
    return np.exp(-((dx / (width or height)) ** 2 + (dy / height) ** 2))


def add(img, color, strength):
    img += rgb(color) * strength[..., None]


def ramp(v, stops):
    colors = [rgb(k) for k in stops.values()]
    return np.stack([np.interp(v, list(stops), curve) for curve in zip(*colors)], 2).astype("f")


def sky():
    img = ramp(y, {0: "040922", .18: "0c1040", .34: "282074", .53: "7541aa",
                   .62: "de629a", .7: "ffa175", 1: "354680"})
    gas = clouds(6, 7, 9, .66)
    billow = clouds(12, 21, 7, .64)
    veil = y + .7 * x - .8 + gas * .048
    add(img, "331962", np.exp(-(veil * 5) ** 2) * (1.1 + billow * .3))
    add(img, "5243bc", np.exp(-(veil * 13) ** 2) * np.maximum(0, .8 + billow * .45))
    add(img, "aa3681", np.exp(-((veil - .17) * 10) ** 2) * np.maximum(0, .9 - billow * .4))
    add(img, "2d63ca", np.exp(-((veil + .14) * 11) ** 2) * np.maximum(0, .8 - billow * .4))
    add(img, "1e3d8c", glow(x - .01, y - .42, .31, .22))
    img *= (.82 + .18 * np.tanh(billow * .32 + gas * .3))[..., None]
    stars = Image.new("RGB", (W, H))
    pen = ImageDraw.Draw(stars)
    for i in range(13600):
        a, b = R.random(), R.random() ** 1.2 * .71
        if i > 8000:
            b = .8 - a * .7 + R.normal() * .082
        u, v = int(a * W), int(b * H)
        k = R.random() ** 6
        lum = (.13 + k * .95) * max(.05, min(1, 2.3 - b * 3))
        color = tuple(int(min(255, m * lum)) for m in R.choice([[188, 198, 255], [255, 217, 205], [146, 208, 255]]))
        if k < .78:
            pen.point((u, v), color)
        else:
            pen.ellipse((u-1, v-1, u, v), color)
        if i < 50:
            pen.ellipse((u-2, v-2, u+2, v+2), "white")
            pen.line((u-6, v, u+6, v), (153, 205, 255))
            pen.line((u, v-7, u, v+7), (153, 205, 255))
    for a, b, length in [(.068,.31,154), (.428,.274,124), (.035,.56,340), (.869,.51,218),
                         (.45,.455,280), (.18,.13,77), (.908,.283,128), (.43,.112,48), (.936,.413,273)]:
        for t in range(length):
            u, v = a * W + t, b * H - t * .42
            l = (1 - t / length) ** 2
            pen.line((u, v, u+1, v), (int(166*l), int(192*l), int(255*l)), 2 if t < 12 else 1)
    img += np.asarray(stars)
    img += np.asarray(stars.filter(ImageFilter.GaussianBlur(4))).astype("f") * 2.5
    return img


def planet(img):
    dx, dy = (x-.738) * W/H, y-.357
    radius = .282
    r = np.hypot(dx, dy) / radius
    # The ellipse and the bands on the planet share an axis.
    rot = .33
    u = dx * np.cos(rot) - dy * np.sin(rot)
    v = dy * np.cos(rot) + dx * np.sin(rot)
    ring_r = np.hypot(u, v / .172) / radius
    inner = np.clip((ring_r - 1.208) * 30, 0, 1)
    edge = np.clip((2.46 - ring_r) * 9, 0, 1)
    gaps = np.interp(ring_r, [1.21, 1.48, 1.486, 1.65, 1.66, 1.681, 1.69, 1.93, 1.94,
                              1.975, 1.98, 2.31, 2.319, 2.33, 2.34, 2.44],
                     [.03, .27, .78, .92, .1, .06, .76, 1, .035, .01, .6, .2, .08, .08, .45, .18])
    striation = np.interp(ring_r, np.linspace(1, 2.5, 690), R.random(690))
    rings = inner * edge * gaps * (.52 + .53 * striation)
    rings += .57 * np.exp(-abs(ring_r - 2.53) * 430) + .48 * np.exp(-abs(ring_r - 1.39) * 230)
    ring_color = mix(rgb("ff9978"), rgb("a480fd"), (u + .18) * 3)
    add(img, "913478", np.exp(-abs(1 - r) * 5) * .84)
    add(img, "fc7457", np.exp(-abs(1 - r) * 28) * 1.17)
    img += ring_color * (rings * (v < 0))[..., None] * .73
    z = np.sqrt(np.maximum(0, 1 - r * r))
    latitude = (v / radius * .983 - z * .172) + .01 * clouds(32, 33, 6, .55)
    texture = np.interp(latitude, np.linspace(-1, 1, 860), R.standard_normal(860)) * .23
    for bands, a in [(13, .65), (27, .36), (60, .24), (151, .26)]:
        texture += np.interp(latitude, np.linspace(-1, 1, bands), R.standard_normal(bands)) * a
    texture = texture.astype("f") * .55 + .19 * clouds(11, 92, 5, .66)
    sunlight = (dy * .8 - dx * .6) / radius
    light = .52 + .47 * sunlight - .37 * z + texture * .07
    globe = ramp(light, {-.3: "091442", 0: "261960", .17: "502080", .39: "953390",
                         .56: "e04f8d", .76: "ff8378", 1: "ffd092"})
    add(globe, "fa7243", np.exp(-z * 8) * (1 + sunlight * .6))
    add(globe, "f9cb92", np.exp(-z * 33) * 1.2)
    add(globe, "ff5543", np.exp(-((sunlight - .94) ** 2) * 20) * .37)
    img = mix(img, globe, (1 - r) * 460)
    img += ring_color * (rings * (v >= 0))[..., None] * .86
    add(img, "ff9480", np.exp(-abs(ring_r - 1.92) * 4.5) * .11)
    # Satellite with a thin blue crescent.
    sx, sy = (x-.487) * W/H, y-.212
    d = np.hypot(sx, sy) / .043
    shade = np.sqrt(np.maximum(0, 1 - d * d))
    light = np.maximum(0, ((sx + sy) * 14 - shade) * 1.25)
    moon = mix(rgb("221857"), rgb("f4b2ff"), light + np.exp(-shade * 10) * .8)
    img = mix(img, moon, (1-d) * 74)
    add(img, "8e9aff", np.exp(-abs(d-1) * 6) * .36)
    return img


def mountains(img):
    # Nested ridges and a scattering of near vertical basalt spires.
    for i in range(6):
        t = i / 5
        top = .624 + .086 * t
        px = x[0]
        ridge = sum(np.interp(px, np.linspace(0, 1, 26 << j), R.normal(size=26 << j)) *
                    .54 ** j for j in range(8)) * .018
        for _ in range(34):
            a = R.random()
            width = R.uniform(.008, .063) * (t + .55)
            ridge += R.uniform(.023, .118) * np.maximum(0, 1 - abs((px - a) / width)) ** 1.5
        amp = .26 + .78 * np.clip((abs(px-.606) - .09) * 3, 0, 1)
        ridge = (ridge + .022 - .06 * t) * amp
        if i in (2, 4, 5):
            for a, width, h in [[.96 + (i-4) * .029, .12, .235], [.065 - (i-4)*.05, .13, .184]]:
                ridge += h * np.maximum(0, 1 - abs((px-a) / width)) ** 1.45
        ridge -= .23 * t**3 * np.maximum(0, 1 - abs((px-.59)*2.55))
        ridge = ridge.astype("f")
        dy = y - top + ridge
        shadow = np.interp(px, px + .005 * np.sign(.61 - px), ridge) - ridge
        lit = np.clip(-shadow * 62, 0, 1)
        base = mix(rgb("af579c"), rgb("060e2f"), np.array(1-(1-t)**2))
        stone = clouds(87, 29, 5, .61)
        surface = base + rgb("6d5995") * (np.clip(.19 + .4 * stone, 0, 1) *
                                                np.exp(-abs(dy) * 21) * lit)[..., None]
        add(surface, "ff7560", np.exp(-abs(dy) * 150) * lit * .59)
        add(surface, "af509c", (1 - t) * np.clip((y-.55) * 5, 0, 1))
        add(surface, "ed4127", glow(x - .612, y - .654, .13, .25) * (1-t) * .93)
        img = mix(img, surface, dy * H)
    return img


def ocean(img):
    horizon = .706
    d = np.maximum(0, y - horizon)
    ripples = clouds(16, 240, 3, .83)
    reflection_y = horizon - d * (.94 + .31 * ripples)
    reflection_x = x + .017 * d * clouds(32, 530, 2)
    reflection = img[(reflection_y * H).astype(int).clip(0, H-1),
                     (reflection_x * W).astype(int).clip(0, W-1)]
    water = mix(reflection, rgb("0e1644"), .19 + d * 2.8 - ripples * .09)
    add(water, "7280ef", np.maximum(0, ripples-1.12) * (.06 + .2 * glow(x - .66, d, .32, .31)))
    add(water, "ff823e", np.maximum(0, ripples-.46) * glow(x - .608, d, .25, .135))
    return mix(img, water, (y - horizon) * H)


def render():
    img = planet(sky())
    haze = clouds(9, 95, 5)
    add(img, "fa615b", np.maximum(0, haze) * glow(x - .62, y - .547, .082, .56) * .49)
    img = mountains(img)
    for height, width, amount in [(.22,.31,.32), (.091,.18,.5), (.009,.23,.61), (.036,.022,2)]:
        add(img, "ff8b32", glow(x-.604, y-.624, height, width) * amount)
    img = ocean(img)
    img *= (1 - .5 * glow(x - .182, y - .36, .46, .28))[..., None]
    img = mix(img, rgb("050c23"), (y-.755) * 3.78)
    img += R.normal(size=(H, W, 1)).astype("f") * 1.44
    Image.fromarray(img.clip(0, 255).astype("uint8")).save(OUT, quality=94, method=6)


if __name__ == "__main__":
    render()
