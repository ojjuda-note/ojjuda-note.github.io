#!/usr/bin/env python3
"""Ojjuda phone launcher artwork. Build without fonts, network or graphics packages."""
import argparse
from pathlib import Path
from xml.sax.saxutils import quoteattr

# Stable app identity. Light source, lower edge, and shadow.
BRANDS = {
    'agit': ('라운지', '#FF4655', '#D20A30', '#790321'),
    'pajang': ('소개팅', '#329FFF', '#1261E6', '#0A338C'),
    'park': ('마음', '#20C985', '#008257', '#024833'),
    'focus': ('카메라', '#A25BFF', '#6B2CCB', '#3B146D'),
    'star': ('별밤', '#4158A8', '#1D2C70', '#101737'),
    'lifetime': ('건강노트', '#FFDD50', '#F0B817', '#8C5915'),
    'admin': ('관리자', '#FFAE52', '#EF751F', '#8F390F'),
}
PASTELS = {
    'agit': ('#FFE8EE', '#F3CAD5', '#8D2947'),
    'pajang': ('#E4F4FF', '#BFDDF8', '#174F8A'),
    'park': ('#E6F8EB', '#BFE8CE', '#1A6645'),
    'focus': ('#F0E6FF', '#DDC7F5', '#633792'),
    'star': ('#E7EAFB', '#C4CCE8', '#333D77'),
    'lifetime': ('#FFF7D8', '#F5E4A5', '#74521D'),
    'admin': ('#FFF0DF', '#F7D4B4', '#914119'),
}
HIGHLIGHTS = {
    'm01': ('pajang', 'star'),
    'm02': ('agit', 'focus'),
    'm03': ('park',),
    'm04': ('agit', 'focus'),
    'm05': ('park',),
    'm06': ('pajang', 'park'),
    'm07': ('pajang', 'star'),
    'm08': ('lifetime', 'admin'),
    'm09': ('lifetime', 'admin'),
    'm10': ('agit', 'lifetime', 'admin'),
    'm11': ('lifetime', 'admin'),
    'christmas': ('agit',),
    # Existing holiday overrides retain the same vivid/pastel treatment.
    'newyear': ('pajang', 'star'),
    'seollal': ('agit', 'focus'),
    'chuseok': ('lifetime', 'admin'),
    'm12': ('pajang', 'star'),
    'samil': ('agit', 'pajang'), 'children': ('park', 'lifetime'),
    'buddha': ('focus', 'agit'), 'memorial': ('star',),
    'liberation': ('agit', 'pajang'), 'foundation': ('pajang',),
    'hangeul': ('park',), 'dongji': ('agit', 'star'),
}
MONTHS = tuple('m%02d' % i for i in range(1, 13))
EVENTS = ('newyear', 'seollal', 'samil', 'children', 'buddha', 'memorial',
          'liberation', 'chuseok', 'foundation', 'hangeul', 'dongji', 'christmas')
THEMES = MONTHS + EVENTS
ACCENTS = dict(zip(THEMES, (
    '#FF6300', '#F00060', '#00AB42', '#F52387', '#ED203F', '#FF9200',
    '#0081FF', '#FF4200', '#F29500', '#EA2E00', '#FFAE00', '#007AFF',
    '#006BFF', '#F21850', '#E60029', '#009B38', '#E00091', '#203EBA',
    '#0058DE', '#FF9600', '#0079E9', '#007F5C', '#C30035', '#EB002A',
)))
WHITE, GOLD = '#FFF9E9', '#FFD768'


def oval(x, y, a, b):
    return (f'M{x-a} {y}a{a} {b} 0 1 0 {a*2} 0a{a} {b} 0 1 0 {-2*a} 0Z')


# Original round-ended Hangul strokes, optically spaced on one baseline.
LETTERS = {
    '라': (16, 'M9 19H51V51H10V91H53M76 11V105M77 55H95'),
    '운': (14, oval(50,24,29,16)+'M8 56H92M51 56V76M20 75V105H85'),
    '마': (17, 'M9 21H49V91H9ZM76 11V105M77 54H95'),
    '음': (14, oval(50,23,29,15)+'M8 54H92M20 72H80V105H20Z'),
    '소': (17, 'M50 14Q45 46 13 60M50 14Q55 46 87 60M50 65V100M9 101H91'),
    '개': (14, 'M6 20H33Q33 68 7 93M57 15V101M58 54H85M88 10V105'),
    '팅': (14, 'M54 10H10V54H56M11 32H50M84 8V57'+oval(51,88,31,17)),
    '건': (15, 'M8 17H44Q44 53 10 66M59 39H83M84 9V76M21 78V105H87'),
    '강': (15, 'M8 14H48Q48 46 11 58M76 8V57M77 31H95'+oval(50,88,31,17)),
    '노': (18, 'M19 13V60H83M50 61V99M9 101H91'),
    '밤': (14, 'M8 9V53H45V9M9 31H44M75 8V56M76 31H94M20 72H80V105H20Z'),
    '카': (16, 'M9 20H46Q46 70 11 95M10 53H41M76 11V105M77 53H95'),
    '메': (14, 'M6 22H36V89H6ZM53 55H65M66 14V101M91 9V106'),
    '지': (19, 'M11 23H55M33 25C33 63 25 78 9 92M33 58Q39 79 57 91M86 12V106'),
    '트': (19, 'M84 18H17V72H86M18 45H80M10 101H92'),
    '별': (14, 'M8 9V51H43V9M9 30H42M64 17H86M64 43H86M88 9V53M19 69H83V87H20V105H88'),
    '관': (15, 'M10 15H54V41M26 33V54M5 55H59M77 10V75M79 37H94M19 78V105H88'),
    '리': (17, 'M9 20H56V50H11V89H61M86 12V106'),
    '자': (17, 'M8 23H57M33 27Q32 67 9 91M33 53Q40 78 58 91M77 12V106M79 54H94'),
}


def attrs(**kw):
    return ' '.join(f'android:{k}={quoteattr(str(v))}' for k,v in kw.items())


class Painting:
    def __init__(self):
        self.elements = []

    def path(self, d, fill=None, width=0, alpha=1):
        original_fill = fill
        fill = getattr(self, 'swatches', {}).get(fill, fill)
        values = dict(pathData=d)
        if width:
            values.update(strokeColor=fill, strokeWidth=width, strokeLineCap='round', strokeLineJoin='round')
            if alpha < 1:
                values['strokeAlpha'] = alpha
        elif fill:
            values.update(fillColor=fill)
            edge = getattr(self, 'edges', {}).get(original_fill)
            if edge:
                values.update(strokeColor=edge[0], strokeWidth=edge[1], strokeLineJoin='round')
            if alpha < 1:
                values['fillAlpha'] = alpha
        self.elements.append('<path '+attrs(**values)+'/>')

    def circle(self, x, y, r, fill=WHITE):
        self.path(oval(x,y,r,r), fill)

    def group(self, x, y, sx=1, sy=None, angle=0):
        self.elements.append('<group '+attrs(translateX=x, translateY=y, scaleX=sx,
            scaleY=sx if sy is None else sy, rotation=angle)+'>')

    def end(self):
        self.elements.append('</group>')

    def xml(self, size, dp):
        origin = (size-800)//2
        return ('<vector xmlns:android="http://schemas.android.com/apk/res/android" '
                + attrs(width=f'{dp}dp', height=f'{dp}dp', viewportWidth=size,viewportHeight=size)
                + f'>\n<group android:translateX="{origin}" android:translateY="{origin}">\n'
                + '\n'.join(self.elements)+'\n</group>\n</vector>\n')


def mix(a,b,t):
    return '#'+''.join('%02X' % round(int(a[i:i+2],16)*(1-t)+int(b[i:i+2],16)*t)
                       for i in (1,3,5))


def field(p, light, base):
    # Nested soft highlights also work in launchers that lack gradient support.
    p.path('M-250 -250H1050V1050H-250Z', base)
    for n in range(64):
        p.path(oval(350,135,760-10*n,675-9*n), mix(base,light,(n+1)/64))


def sparkle(p, x, y, scale, color=GOLD):
    p.group(x,y,scale)
    p.path('M0 -42Q4 -5 39 0Q4 4 0 42Q-5 4 -39 0Q-4 -5 0 -42Z',color)
    p.path('M0 -20Q2 -2 18 0Q2 2 0 20Q-2 2 -18 0Q-2 -2 0 -20Z','#FFFFE8')
    p.end()


def lettering(p, title, shade, ink=None):
    n = len(title)
    width, height, y = {2:(526,263,422), 3:(612,216,419), 4:(632,182,416)}[n]
    pitch = width/n
    sx, sy = round(pitch/109,4), round(height/116,4)
    top = int(y-height/2)
    layers = [(15,3,shade,.22),(10,1,shade,.38),(6,0,'#F2CAA4',1),
              (0,0,'#FFF0D1',1),(-2,-1,'#FFF9EB',1),(-4,-4,'#FFFEF7',1)]
    if title == '건강노트':
        layers = [(12,3,shade,.15),(8,1,'#BC851B',.3),(5,0,'#AA7828',1),
                  (0,0,'#68441C',1),(-2,-1,'#4A3118',1),(-4,-4,'#594025',1)]
    if ink:
        layers = [(12,2,shade,.12), (8,1,shade,.16),
                  (4,0,mix(ink,'#FFFFFF',.5),1), (0,0,ink,1),
                  (-2,-1,mix(ink,'#FFFFFF',.02),1), (-4,-4,mix(ink,'#FFFFFF',.07),1)]
    for dy, grow, color, opacity in layers:
        for index, c in enumerate(title):
            weight, strokes = LETTERS[c]
            p.group(round(400-width/2+pitch*(index+.5)-50*sx,2),top+dy,sx,sy)
            p.path(strokes,color,weight+grow,opacity)
            p.end()
    return top, int(y+height/2), pitch


def snow(p, title, top, bottom, pitch):
    # Small drifts rest directly on the upper bars of the wordmark.
    caps = {'라':(30,10,44), '운':(50,3,42), '마':(29,12,43), '소':(50,7,35),
            '개':(19,13,33), '건':(27,10,38), '강':(30,8,40), '노':(20,8,27),
            '카':(28,12,40), '메':(20,14,33), '별':(25,6,41), '관':(32,8,46), '리':(33,13,48)}
    for i,c in enumerate(title[:-1]):
        x,y,w = caps[c]
        p.group(round(400-pitch*len(title)/2+pitch*i+(x+4.5)*pitch/109,1),
                round(top+y*pitch/106,1),round(w*pitch/109/100,3),.9)
        p.path('M-52 7Q-47 -11 -31 -9Q-18 -25 -1 -17Q13 -26 25 -13Q46 -17 52 5Q52 14 38 11Q21 6 6 12Q-8 17 -22 10Q-49 20 -52 7Z','#DFECFF')
        p.path('M-51 4Q-47 -13 -31 -12Q-19 -28 -1 -21Q14 -29 26 -16Q47 -17 51 3Q40 8 21 3Q-1 11 -14 4Q-41 2 -51 4Z','#FFFFFF')
        p.end()
    p.group(400,bottom+40)
    p.path('M-232 4C-160 -35 -113 5 -45 -4S70 8 119 -8Q187 -30 232 5Q16 53 -232 4Z','#D7E8FF')
    p.path('M-232 2Q-207 -16 -179 -15Q-158 -24 -123 -13Q-74 -3 -34 -7Q28 -2 59 -7Q89 -5 136 -17Q183 -30 232 3Q17 32 -232 2Z','#FFFFFF')
    p.end()
    p.group(573,top-1,.98,angle=14)
    p.path('M-95 -7Q-80 -120 16 -128Q74 -134 109 -37L76 -17L49 -49L62 -11Z','#9E0725')
    p.path('M-94 -18Q-71 -120 15 -130Q66 -135 100 -44Q52 -78 51 -50L58 -11Z','#F8223D')
    p.path('M-83 -41Q-49 -118 12 -125Q-33 -106 -53 -44Z','#FF6570')
    p.path('M47 -105Q63 -72 48 -43L36 -46Q54 -83 47 -105Z','#B7002A')
    p.path('M-91 -26Q-19 -47 51 -31Q83 -30 77 -5Q83 16 56 16Q-11 6 -85 21Q-112 24 -111 -2Q-113 -20 -91 -26Z','#CFDAF0')
    p.path('M-91 -32Q-24 -52 49 -38Q78 -36 78 -16Q78 5 53 7Q-10 -4 -87 12Q-113 12 -111 -10Q-112 -26 -91 -32Z','#FFFFFF')
    p.circle(105,-32,29,'#E4E8F7')
    p.circle(104,-37,26,'#FFFFFF')
    p.end()


def badge(p, theme, accent):
    if theme == 'm12':
        for a in range(0, 360, 60):
            p.group(0, 0, 1, angle=a)
            p.path('M0 0V-76M-20 -57L0 -39L20 -57', accent, 10)
            p.end()
    elif theme in ('samil', 'liberation'):
        p.circle(0, 0, 60, '#0052C9')
        p.path('M-60 0A60 60 0 0 1 60 0A30 30 0 0 0 0 0A30 30 0 0 1 -60 0Z', '#EF003A')
        if theme == 'liberation':
            for a in range(0, 360, 45):
                p.group(0, 0, 1, angle=a)
                p.path('M0 -74V-86', accent, 8)
                p.end()
    elif theme == 'children':
        p.path('M-22 10Q-32 40 0 70L28 7', '#307563', 7)
        p.path(oval(-29, -20, 36, 48), '#FF4C33')
        p.path(oval(29, -28, 38, 51), accent)
        p.path('M13 -40Q15 -54 27 -56', WHITE, 9)
    elif theme == 'buddha':
        for a in (-65, 65, -35, 35, 0):
            p.group(0, 36, 1, angle=a)
            p.path('M0 0Q-54 -55 0 -113Q54 -55 0 0Z', accent if a % 65 == 0 else '#FF99D3')
            p.end()
        p.path('M-59 47H59', '#008443', 12)
    elif theme == 'memorial':
        p.path('M-50 63L21 -39Q35 -70 0 -70Q-35 -70 -21 -39L50 63', accent, 23)
    elif theme == 'foundation':
        p.circle(0, -12, 52, '#FF7724')
        p.path('M-99 48L-38 -18L-7 18L29 -34L97 48Z', accent)
        p.path('M-79 63H78', '#85CBFC', 8)
    elif theme == 'hangeul':
        p.path('M-68 -48H5V30M45 -60V61M45 -4H77', accent, 21)
    elif theme == 'dongji':
        p.path('M-78 -9Q-66 70 0 70Q66 70 78 -9Z', '#95C3EC')
        p.path(oval(0, -9, 78, 29), accent)
        for x, y in ((-33, -9), (0, -24), (32, -5)):
            p.circle(x, y, 14)
    elif theme == 'christmas':
        p.path('M-72 23Q-48 -83 34 -66L77 -24Q37 -41 56 23Z', accent)
        p.path('M-76 29H59', WHITE, 24)
        p.circle(78, -23, 19)
    else:
        classic_badge(p, theme)


def classic_badge(p, theme):
    if theme in ('newyear','m01'):
        if theme == 'newyear':
            for a in range(0,360,30):
                p.group(0,0,1,angle=a)
                p.path('M0 -26V-62',WHITE if a%60 else GOLD,12)
                p.circle(0,-81,6,GOLD)
                p.end()
            sparkle(p,0,0,.52)
        else:
            p.circle(0,9,63,'#FF9645')
            p.circle(0,2,57,GOLD)
            for y,x in [(28,95),(48,67)]:
                p.path(f'M{-x} {y}H{x}',WHITE,14)
    elif theme == 'm02':
        p.path('M0 61C-170 -37 -43 -113 0 -46C45 -113 166 -38 0 61Z','#FF4075')
        p.path('M0 46C-147 -41 -44 -100 0 -35C42 -100 146 -41 0 46Z','#FF9FB1')
        p.path('M-53 -24Q-50 -42 -35 -42',WHITE,10)
    elif theme == 'm03':
        p.path('M-4 57Q2 1 41 -21','#E3FFAE',12)
        p.path('M6 8Q-7 -68 91 -70Q94 4 6 8Z','#BFF579')
        p.path('M0 29Q-81 31 -83 -37Q-7 -42 0 29Z','#81E46D')
    elif theme in ('m04','m05'):
        spring = theme == 'm04'
        p.path('M-24 31Q-76 -3 -102 55Q-56 74 -24 31Z','#8BDC85')
        for a in range(0,360,72 if spring else 36):
            p.group(0,0,1,angle=a)
            p.path('M0 5Q-61 -51 -15 -68L0 -57L15 -68Q61 -51 0 5Z',
                   '#FFCEE0' if spring else '#FF4755')
            p.end()
        p.circle(0,0,21,GOLD if spring else '#FFADB0')
    elif theme == 'm06':
        p.circle(0,0,46,GOLD)
        for a in range(0,360,45):
            p.group(0,0,1,angle=a)
            p.path('M0 -65V-81',GOLD,12)
            p.end()
    elif theme == 'm07':
        p.group(0,0,1,angle=12)
        p.path('M-96 -42A96 96 0 0 0 96 -42Z','#57DF85')
        p.path('M-82 -42A82 82 0 0 0 82 -42Z','#FFFFCF')
        p.path('M-72 -42A72 72 0 0 0 72 -42Z','#FF4563')
        for x,y in ((-38,-18),(0,0),(38,-18)):
            p.path(f'M{x} {y}v7','#561234',10)
        p.end()
    elif theme == 'm08':
        p.group(0,-4,1,angle=18)
        p.path('M0 -75V66',WHITE,12)
        p.path('M-96 12A99 85 0 0 1 96 12Q62 -7 33 12Q0 -3 -33 12Q-68 -9 -96 12Z','#FF6245')
        p.path('M-33 12Q-31 -52 0 -68Q30 -51 33 12Q2 -2 -33 12Z','#FFF3CE')
        p.end()
    elif theme in ('m09','chuseok'):
        if theme == 'chuseok':
            p.circle(0,-5,65,'#FFE285')
            p.path('M-90 28Q-84 9 -62 14Q-39 -20 -19 16Q6 12 10 34H-90Z',WHITE)
        else:
            for x in (-32,24):
                p.group(x,0,.88,angle=25)
                p.path('M0 77V-65','#FFD36E',8)
                for y in (-48,-12,24):
                    p.path(f'M0 {y}q-37 -3 -36 -40q35 3 36 40q38 -3 35 -40q-35 3 -35 40Z','#FFE59A')
                p.end()
    elif theme == 'm10':
        p.group(0,0,1,angle=20)
        p.path('M0 42L-75 12L-52 0L-78 -32L-34 -23L-34 -61L-14 -42L0 -89L16 -42L36 -61L34 -23L77 -32L52 0L76 12L6 42L3 71L-5 71Z','#E33732')
        p.path('M0 45V-28','#FFCC6B',7)
        p.end()
    elif theme == 'm11':
        p.path('M0 70Q3 28 -20 0',GOLD,9)
        p.path('M0 35L-83 -17Q-84 -40 -56 -52Q-45 -79 -12 -71L0 -36L9 -73Q49 -83 62 -56Q95 -43 83 -15Z',GOLD)
        p.path('M-62 -39L0 35L55 -43','#FFF2A7',5)
    elif theme == 'seollal':
        p.path('M-39 -23L-61 -73Q-29 -83 0 -61Q26 -86 61 -73L39 -23Q104 55 0 57Q-104 55 -39 -23Z','#FF7688')
        p.path('M-44 -25H44',GOLD,15)
        p.path('M0 -22Q-58 -21 -31 5Q-12 10 0 -22Q56 -21 31 5Q9 10 0 -22ZM0 -15V28',WHITE,8)
    else:
        raise ValueError(theme)

def event(p, theme, top, bottom):
    accent = ACCENTS[theme]
    p.group(553, top-79, .86)
    badge(p, theme, accent)
    p.end()
    p.group(400,bottom+43)
    if theme in ('m06','m07','m08'):
        p.path('M-190 3q33 -24 64 0t64 0t64 0t64 0t64 0t64 0',getattr(p,'wave_ink','#B9FAFF'),14)
    else:
        p.path('M-166 -5Q0 35 166 -5',getattr(p,'accent_ink',WHITE),13,.88)
        p.circle(-204,-7,9,accent)
    p.end()


def artwork(app, theme):
    if app == 'sleep':
        p = Painting()
        p.path('M-250 -250H1050V1050H-250Z', '#000000')
        p.circle(387,422,236,'#DC863E')
        p.circle(476,334,206,'#000000')
        p.path('M515 225L527 269L566 282L527 294L515 338L502 294L462 282L502 269Z','#DC863E')
        if theme in ACCENTS:
            p.group(515, 282, .58)
            p.circle(0, 0, 100, '#FFE7CC')
            badge(p, theme, ACCENTS[theme])
            p.end()
        return p
    name,light,base,shade = BRANDS[app]
    vivid = app in HIGHLIGHTS.get(theme, BRANDS)
    ink = None
    if app != 'admin' and theme in ACCENTS:
        # Highlight the event and underline. Keep the name dark even on a vivid month.
        light,base,ink = PASTELS[app]
        if vivid:
            base = mix(base, ACCENTS[theme], .12)
        shade = ink
    elif not vivid:
        light,base,ink = PASTELS[app]
        shade = ink
    p = Painting()
    field(p,light,base)
    top,bottom,pitch = lettering(p,name,shade,ink)
    if theme == 'base':
        return p
    p.swatches, p.edges = {}, {}
    if not vivid:
        p.accent_ink = mix(ink,base,.45)
        p.wave_ink = '#6D9FC0'
        p.swatches.update({GOLD:'#E4B13C', '#FFE59A':'#E1B64F', '#FFD36E':'#C7952C',
                           '#E3FFAE':'#6FAD4B', '#BFF579':'#8BCB62', '#81E46D':'#61AF4D',
                           '#FFCEE0':'#F29BC0', '#FFF2A7':'#FFF2C5'})
        p.edges.update({GOLD:('#BA862B',4), '#FFE59A':('#BA862B',4)})
    if app != 'admin':
        p.wave_ink = p.accent_ink = ACCENTS[theme]
        p.swatches.update({GOLD: ACCENTS[theme], '#FFCEE0': ACCENTS[theme],
                           '#FFE59A': ACCENTS[theme], '#BFF579': ACCENTS[theme],
                           '#FF7688': ACCENTS[theme], '#FFE285': ACCENTS[theme]})
        p.edges.clear()
    x = 233 if len(name)==2 else 210
    sparkle(p,x,top-54,.86)
    p.circle(x+65,top-45,10)
    p.circle(x+89,top-76,6)
    if theme == 'christmas':
        if not vivid:
            p.swatches.update({'#DFECFF':'#C1D2DF', '#D7E8FF':'#A9C1D6'})
            p.edges['#FFFFFF'] = ('#AAC0D0',2.5)
        snow(p,name,top,bottom,pitch)
    else:
        if app == 'agit' and vivid:
            p.edges.update({'#FF4755':('#FFDABF',6), '#E33732':('#FFDA83',7), '#FF6245':('#FFE8D0',5)})
        event(p,theme,top,bottom)
    return p


def write_icon(res, app, theme, alias):
    picture = artwork(app,theme)

    def write(folder, name, data):
        path = res / folder / (name+'.xml')
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(data,encoding='utf-8')

    write('mipmap-anydpi', 'icon_'+alias, picture.xml(800,48))
    write('drawable', 'monthly_'+alias, picture.xml(1200,108))
    write('mipmap-anydpi-v26', 'icon_'+alias,
          '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
          f'  <background android:drawable="@drawable/monthly_{alias}" />\n'
          '  <foreground android:drawable="@android:color/transparent" />\n'
          '</adaptive-icon>\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--focus-res',type=Path,required=True)
    args = parser.parse_args()
    for key in THEMES:
        write_icon(args.focus_res,'focus',key,key)
