# The film needs plain .ttf files. The site ships its fonts as variable woff2, so this cuts the three weights it uses,
# with the tight spacing big type wants already built in.
#   pip install fonttools brotli && python art/film/fonts.py OUT_DIR
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

out = sys.argv[1]
for source, weight, tight, name in [('exo-2/files/exo-2-latin-wght-italic', 900, 18, 'exo-black-italic'), ('space-grotesk/files/space-grotesk-latin-wght-normal', 700, 34, 'space-bold'), ('space-grotesk/files/space-grotesk-latin-wght-normal', 500, 8, 'space-medium')]:
    font = TTFont(f'node_modules/@fontsource-variable/{source}.woff2')
    font.flavor = None
    font = instancer.instantiateVariableFont(font, {'wght': weight})
    for record in font['name'].names:
        if record.nameID in (1, 4, 6, 16): record.string = f'BlockTok-{name}'
        if record.nameID in (2, 17): record.string = 'Regular'
    space = font['head'].unitsPerEm * tight // 1000
    for glyph, (wide, left) in font['hmtx'].metrics.items():
        if wide: font['hmtx'].metrics[glyph] = (wide - space, left)
    font.save(f'{out}/{name}.ttf')
