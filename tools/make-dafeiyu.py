# 生成“蓝色大肥鱼”Q 版矢量形象（原创绘制，参考角色设定三视图）。
# 运行：python tools/make-dafeiyu.py   → 输出到 img/
import math, os

OUT = os.path.join(os.path.dirname(__file__), '..', 'img')

# ---------- 配色 ----------
NAVY = '#1c2766'
NAVY2 = '#26348a'
SKIN = '#fff3ec'
SKIN_SHADE = '#ffe2d6'
WHITE = '#ffffff'
LACE = '#dfe5fa'
GOLD = '#d8b25c'
BOW = '#3f8cff'
LINE = '#18225a'


def defs(p):
    return f'''<defs>
  <linearGradient id="{p}hair" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#1d3593"/><stop offset=".45" stop-color="#2d5ad6"/>
    <stop offset=".78" stop-color="#4b9cf2"/><stop offset="1" stop-color="#9adcff"/>
  </linearGradient>
  <linearGradient id="{p}bang" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#22399c"/><stop offset="1" stop-color="#3c6fe6"/>
  </linearGradient>
  <linearGradient id="{p}iris" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#1d48c9"/><stop offset=".6" stop-color="#3d86f2"/><stop offset="1" stop-color="#9fe0ff"/>
  </linearGradient>
  <linearGradient id="{p}tail" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#22358f"/><stop offset=".7" stop-color="#3553c4"/><stop offset="1" stop-color="#6f7fe8"/>
  </linearGradient>
  <linearGradient id="{p}fin" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#22307c"/><stop offset="1" stop-color="#3b55c8"/>
  </linearGradient>
  <radialGradient id="{p}rice" cx=".45" cy=".35" r=".7">
    <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef1f6"/>
  </radialGradient>
</defs>'''


def scallop_bottom(x0, x1, y, n, depth):
    """一排向下的荷叶边（返回 path 片段，从右往左走）"""
    w = (x1 - x0) / n
    d = ''
    for i in range(n):
        xa = x1 - i * w
        d += f' Q{xa - w / 2:.1f},{y + depth:.1f} {xa - w:.1f},{y:.1f}'
    return d


def frill_arc(cx, cy, rx, ry, a0, a1, n, r, fill=WHITE, stroke=LACE):
    """沿椭圆弧排一串小圆，做蕾丝褶边"""
    out = []
    for i in range(n):
        t = a0 + (a1 - a0) * i / (n - 1)
        x = cx + rx * math.cos(t)
        y = cy - ry * math.sin(t)
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="1.2"/>')
    return ''.join(out)


def bow(x, y, s=1.0, color=BOW):
    return (f'<g transform="translate({x} {y}) scale({s})">'
            f'<path d="M0,0 C-6,-8 -14,-7 -14,0 C-14,7 -6,8 0,0Z" fill="{color}" stroke="{LINE}" stroke-width=".8"/>'
            f'<path d="M0,0 C6,-8 14,-7 14,0 C14,7 6,8 0,0Z" fill="{color}" stroke="{LINE}" stroke-width=".8"/>'
            f'<path d="M-2,1 L-6,10 M2,1 L6,10" stroke="{color}" stroke-width="3" stroke-linecap="round"/>'
            f'<circle r="3" fill="{color}" stroke="{LINE}" stroke-width=".8"/>'
            f'<path d="M-9,-2 C-7,-4 -5,-4 -4,-2" stroke="#fff" stroke-width="1.2" fill="none" opacity=".7"/>'
            '</g>')


def eye(cx, cy, p, mood):
    if mood == 'think':  # 眯眼往上看
        return (f'<path d="M{cx - 12},{cy + 2} Q{cx},{cy - 9} {cx + 12},{cy + 2}" stroke="{LINE}" stroke-width="3.2" fill="none" stroke-linecap="round"/>')
    if mood == 'sorry':  # > <
        sgn = 1 if cx < 120 else -1
        return (f'<path d="M{cx - 9 * sgn},{cy - 8} L{cx + 7 * sgn},{cy} L{cx - 9 * sgn},{cy + 8}" stroke="{LINE}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
    side = -1 if cx < 120 else 1
    return f'''<g>
  <ellipse cx="{cx}" cy="{cy}" rx="12.5" ry="15.5" fill="{LINE}"/>
  <ellipse cx="{cx}" cy="{cy + 1.5}" rx="10.5" ry="13.5" fill="url(#{p}iris)"/>
  <ellipse cx="{cx}" cy="{cy + 2}" rx="5" ry="7" fill="#122070"/>
  <circle cx="{cx - 4}" cy="{cy - 6}" r="4.6" fill="#fff"/>
  <circle cx="{cx + 4.5}" cy="{cy + 6}" r="2.2" fill="#fff"/>
  <circle cx="{cx + 5}" cy="{cy - 2}" r="1.4" fill="#cfefff"/>
  <path d="M{cx - 14},{cy - 9} C{cx - 10},{cy - 19} {cx + 10},{cy - 19} {cx + 14},{cy - 9}" stroke="{LINE}" stroke-width="3.8" fill="none" stroke-linecap="round"/>
  <path d="M{cx + 13 * side},{cy - 10} q{3 * side},-1 {5 * side},-4" stroke="{LINE}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <path d="M{cx - 9},{cy + 15} Q{cx},{cy + 18} {cx + 9},{cy + 15}" stroke="#8fb8ff" stroke-width="1.2" fill="none" opacity=".8"/>
</g>'''


def mouth(mood):
    if mood == 'think':
        return f'<ellipse cx="124" cy="143" rx="3.2" ry="2.6" fill="#c94457"/>'
    if mood == 'sorry':
        return f'<path d="M113,145 Q117,141 120,145 Q123,141 127,145" stroke="{LINE}" stroke-width="2" fill="none" stroke-linecap="round"/>'
    return ('<path d="M110,139 Q120,153 130,139 Q120,142 110,139Z" fill="#c94457" stroke="#8e2638" stroke-width="1"/>'
            '<path d="M114,146 Q120,151 126,146 Q120,144 114,146Z" fill="#ff8ea0"/>'
            '<path d="M113,140 L115.5,144 L118,140.6Z" fill="#fff"/>')


def head(p, mood):
    """头部（含前发、耳鳍、发箍、呆毛）。坐标以全身图为准。"""
    extra = ''
    if mood == 'think':
        extra = (f'<g fill="#8fd6ff" opacity=".9"><circle cx="186" cy="58" r="5"/><circle cx="198" cy="44" r="3.5"/><circle cx="206" cy="32" r="2.5"/></g>')
    if mood == 'sorry':
        extra = '<path d="M178,92 C184,102 186,108 180,110 C174,110 174,102 178,92Z" fill="#9fe0ff" stroke="#4b9cf2" stroke-width="1"/>'
    return f'''
<!-- 耳鳍 -->
<g>
  <path d="M68,112 C52,100 32,100 14,110 C28,116 36,126 40,138 C50,128 60,124 72,126Z" fill="url(#{p}fin)" stroke="{LINE}" stroke-width="1.2"/>
  <path d="M40,138 C50,128 60,124 72,126 L70,132 C62,131 54,134 46,141 C44,138 42,139 40,138Z" fill="{WHITE}" stroke="{LACE}" stroke-width="1"/>
  <path d="M172,112 C188,100 208,100 226,110 C212,116 204,126 200,138 C190,128 180,124 168,126Z" fill="url(#{p}fin)" stroke="{LINE}" stroke-width="1.2"/>
  <path d="M200,138 C190,128 180,124 168,126 L170,132 C178,131 186,134 194,141 C196,138 198,139 200,138Z" fill="{WHITE}" stroke="{LACE}" stroke-width="1"/>
</g>
<!-- 脸 -->
<path d="M64,108 C64,72 90,56 120,56 C150,56 176,72 176,108 C176,142 154,164 120,164 C86,164 64,142 64,108Z" fill="{SKIN}" stroke="{LINE}" stroke-width="1.4"/>
<path d="M70,96 Q120,120 170,96 L170,104 Q120,128 70,104Z" fill="{SKIN_SHADE}" opacity=".7"/>
{eye(97, 118, p, mood)}
{eye(143, 118, p, mood)}
<ellipse cx="84" cy="136" rx="9" ry="5" fill="#ff9fb5" opacity=".55"/>
<ellipse cx="156" cy="136" rx="9" ry="5" fill="#ff9fb5" opacity=".55"/>
<g stroke="#ff7f9c" stroke-width="1" opacity=".6"><path d="M80,134 l-2,4 M85,134 l-2,4 M90,134 l-2,4"/><path d="M152,134 l-2,4 M157,134 l-2,4 M162,134 l-2,4"/></g>
<circle cx="120" cy="131" r="1" fill="#e8a99b"/>
{mouth(mood)}
<!-- 前发：斜刘海 -->
<path d="M58,118 C52,70 80,40 122,40 C164,40 190,70 182,118
  C178,108 176,100 172,92 C170,102 166,108 162,112 C162,98 158,88 150,80
  C148,92 142,100 136,104 C138,92 134,80 126,72 C122,86 114,96 104,100
  C106,90 104,82 100,76 C94,90 86,98 78,102 C80,94 80,88 78,84
  C72,94 66,104 58,118Z" fill="url(#{p}bang)" stroke="{LINE}" stroke-width="1.4" stroke-linejoin="round"/>
<!-- 贴脸的侧发 -->
<path d="M64,98 C58,120 60,146 70,166 C72,150 70,132 76,112Z" fill="url(#{p}bang)" stroke="{LINE}" stroke-width="1.2"/>
<path d="M176,98 C182,120 180,146 170,166 C168,150 170,132 164,112Z" fill="url(#{p}bang)" stroke="{LINE}" stroke-width="1.2"/>
<!-- 头发高光 -->
<path d="M84,62 Q120,46 156,62" stroke="#8fc2ff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/>
<path d="M100,60 l4,10 M126,54 l2,10 M146,60 l-2,9" stroke="#bfe0ff" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
<!-- 女仆发箍 -->
<path d="M62,88 Q120,8 178,88" stroke="{WHITE}" stroke-width="9" fill="none" stroke-linecap="round"/>
<path d="M62,88 Q120,8 178,88" stroke="{LACE}" stroke-width="1" fill="none" transform="translate(0 4)"/>
{frill_arc(120, 92, 58, 50, math.radians(158), math.radians(22), 11, 6.5)}
{bow(64, 92, .85)}
{bow(176, 92, .85)}
<!-- 呆毛 -->
<path d="M116,44 C108,24 118,8 134,10 C144,12 148,20 146,28" stroke="{LINE}" stroke-width="7.5" fill="none" stroke-linecap="round"/>
<path d="M116,44 C108,24 118,8 134,10 C144,12 148,20 146,28" stroke="#2a4cc4" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M118,30 C116,22 122,15 130,14" stroke="#7fb3ff" stroke-width="1.6" fill="none" stroke-linecap="round"/>
{extra}
'''


def back_hair(p):
    return f'''<path d="M120,30 C66,30 40,62 38,110
  C30,124 38,138 32,152 C24,166 34,180 28,194 C20,210 30,222 24,234
  C22,248 40,256 52,246 C58,260 76,260 80,246 C88,256 100,252 102,238 L138,238
  C140,252 152,256 160,246 C164,260 182,260 188,246 C200,256 218,248 216,234
  C210,222 220,210 212,194 C206,180 216,166 208,152 C202,138 210,124 202,110
  C200,62 174,30 120,30Z" fill="url(#{p}hair)" stroke="{LINE}" stroke-width="1.4"/>
<path d="M48,150 C42,176 46,200 40,226 M60,170 C56,196 62,214 58,238 M192,150 C198,176 194,200 200,226 M180,170 C184,196 178,214 182,238" stroke="#bfe8ff" stroke-width="2" fill="none" opacity=".55" stroke-linecap="round"/>'''


def tail(p):
    return f'''<g>
  <path d="M146,214 C176,226 200,218 206,192 L218,190 C216,222 186,242 144,232Z" fill="url(#{p}tail)" stroke="{LINE}" stroke-width="1.3"/>
  <path d="M146,226 C176,236 204,226 214,200" stroke="#8f9df0" stroke-width="3" fill="none" opacity=".7" stroke-linecap="round"/>
  <path d="M212,194 C196,186 190,168 198,156 C206,166 210,176 212,184 C214,172 222,160 236,158 C238,172 228,188 216,196Z" fill="url(#{p}tail)" stroke="{LINE}" stroke-width="1.3" stroke-linejoin="round"/>
</g>'''


def body_front(p):
    skirt_hem = scallop_bottom(70, 170, 242, 10, 9)
    stars = ''.join(f'<path d="M{x},{y - 3} v6 M{x - 3},{y} h6" stroke="{GOLD}" stroke-width="1.2"/>'
                    for x, y in [(84, 230), (98, 222), (146, 224), (158, 232), (120, 236)])
    return f'''
<!-- 腿、袜子、鞋 -->
<rect x="104" y="246" width="12" height="20" rx="5" fill="{SKIN}" stroke="{LINE}" stroke-width="1"/>
<rect x="124" y="246" width="12" height="20" rx="5" fill="{SKIN}" stroke="{LINE}" stroke-width="1"/>
<path d="M102,256 h16 v10 h-16Z M122,256 h16 v10 h-16Z" fill="{WHITE}" stroke="{LACE}" stroke-width="1"/>
<path d="M101,257 q2.25,-4 4.5,0 q2.25,-4 4.5,0 q2.25,-4 4.5,0 q2.25,-4 4.5,0 M121,257 q2.25,-4 4.5,0 q2.25,-4 4.5,0 q2.25,-4 4.5,0 q2.25,-4 4.5,0" fill="#fff" stroke="{LACE}" stroke-width="1.2"/>
<path d="M98,272 C98,264 120,264 120,272 C120,278 98,278 98,272Z" fill="{NAVY}"/>
<path d="M120,272 C120,264 142,264 142,272 C142,278 120,278 120,272Z" fill="{NAVY}"/>
<path d="M102,268 q3,-2 6,0" stroke="#5a6bd6" stroke-width="1.6" fill="none"/><path d="M124,268 q3,-2 6,0" stroke="#5a6bd6" stroke-width="1.6" fill="none"/>
<g transform="translate(110 266) scale(.32)">{bow(0, 0, 1, GOLD)}</g><g transform="translate(131 266) scale(.32)">{bow(0, 0, 1, GOLD)}</g>
<!-- 裙子 -->
<path d="M70,242 L170,242{skirt_hem}Z" fill="{WHITE}" stroke="{LACE}" stroke-width="1.2" transform="translate(0 4)"/>
<path d="M98,192 L142,192 C152,210 164,228 172,244 L68,244 C76,228 88,210 98,192Z" fill="{NAVY}" stroke="{LINE}" stroke-width="1.3"/>
<path d="M80,236 Q120,246 160,236" stroke="{GOLD}" stroke-width="1" fill="none" stroke-dasharray="3 3"/>
{stars}
<g transform="translate(82 224) scale(.38)">{bow(0, 0, 1, GOLD)}</g><g transform="translate(158 224) scale(.38)">{bow(0, 0, 1, GOLD)}</g>
<!-- 上身 -->
<path d="M100,164 C100,160 140,160 140,164 L143,196 L97,196Z" fill="{NAVY2}" stroke="{LINE}" stroke-width="1.2"/>
<path d="M111,162 h18 v32 h-18Z" fill="{WHITE}" stroke="{LACE}" stroke-width="1"/>
<path d="M115,166 v26 M125,166 v26" stroke="{LACE}" stroke-width="1"/>
<g fill="{NAVY}"><circle cx="120" cy="178" r="1.5"/><circle cx="120" cy="186" r="1.5"/></g>
<rect x="96" y="190" width="48" height="8" rx="2" fill="{NAVY}" stroke="{LINE}" stroke-width="1"/>
<g fill="{GOLD}"><circle cx="112" cy="194" r="1.6"/><circle cx="128" cy="194" r="1.6"/></g>
<!-- 领口蝴蝶结 + 蓝宝石 -->
{bow(120, 166, .9, NAVY)}
<ellipse cx="120" cy="166" rx="3.6" ry="4.4" fill="#3d8bff" stroke="{GOLD}" stroke-width="1.6"/>
<circle cx="119" cy="164.5" r="1" fill="#fff"/>
<!-- 围裙 -->
<path d="M98,198 L142,198 C146,214 150,226 150,234 C150,242 90,242 90,234 C90,226 94,214 98,198Z" fill="{WHITE}" stroke="{LACE}" stroke-width="1.2"/>
{frill_arc(120, 236, 30, 6, math.radians(200), math.radians(-20), 13, 3.2)}
<!-- 围裙上的小鲸鱼 -->
<g transform="translate(120 224)">
  <path d="M-9,1 C-9,-5 -3,-7 2,-7 C7,-7 10,-3 10,1 C10,5 5,7 0,7 C-5,7 -9,5 -9,1Z" fill="#3d7bf0"/>
  <path d="M10,0 C13,-4 15,-5 16,-4 C16,-2 14,0 12,1 C14,2 16,4 15,5 C14,6 12,4 10,2Z" fill="#3d7bf0"/>
  <path d="M-7,3 C-3,6 4,6 8,3" stroke="#fff" stroke-width="1.4" fill="none"/>
  <circle cx="-4" cy="-1" r="1" fill="#fff"/>
  <path d="M-1,-9 q-2,-4 -5,-4 M1,-9 q2,-4 5,-4 M0,-9 v-5" stroke="#6fc3ff" stroke-width="1.2" fill="none" stroke-linecap="round"/>
</g>'''


def arms_and_bowl(p):
    return f'''
<!-- 袖子 -->
<path d="M100,170 C88,170 84,182 88,194 C92,204 100,208 108,206" stroke="{LINE}" stroke-width="15" fill="none" stroke-linecap="round"/>
<path d="M100,170 C88,170 84,182 88,194 C92,204 100,208 108,206" stroke="{NAVY2}" stroke-width="12.5" fill="none" stroke-linecap="round"/>
<path d="M140,170 C152,170 156,182 152,194 C148,204 140,208 132,206" stroke="{LINE}" stroke-width="15" fill="none" stroke-linecap="round"/>
<path d="M140,170 C152,170 156,182 152,194 C148,204 140,208 132,206" stroke="{NAVY2}" stroke-width="12.5" fill="none" stroke-linecap="round"/>
<circle cx="94" cy="172" r="10" fill="{NAVY2}" stroke="{LINE}" stroke-width="1.2"/>
<circle cx="146" cy="172" r="10" fill="{NAVY2}" stroke="{LINE}" stroke-width="1.2"/>
<path d="M89,170 l4,4 M95,166 l3,4" stroke="{GOLD}" stroke-width="1"/>
<!-- 一碗冒尖的大白米饭 -->
<g>
  <path d="M98,201 C96,182 108,170 120,170 C132,170 144,182 142,201Z" fill="url(#{p}rice)" stroke="#b9c4dc" stroke-width="1.2"/>
  <g fill="#ffffff" stroke="#c9d2e6" stroke-width=".8">
    <ellipse cx="108" cy="186" rx="3" ry="1.8" transform="rotate(-25 108 186)"/>
    <ellipse cx="116" cy="178" rx="3" ry="1.8" transform="rotate(10 116 178)"/>
    <ellipse cx="125" cy="176" rx="3" ry="1.8" transform="rotate(-15 125 176)"/>
    <ellipse cx="133" cy="184" rx="3" ry="1.8" transform="rotate(30 133 184)"/>
    <ellipse cx="121" cy="188" rx="3" ry="1.8" transform="rotate(-35 121 188)"/>
    <ellipse cx="104" cy="196" rx="3" ry="1.8" transform="rotate(15 104 196)"/>
    <ellipse cx="137" cy="195" rx="3" ry="1.8" transform="rotate(-20 137 195)"/>
    <ellipse cx="114" cy="195" rx="3" ry="1.8" transform="rotate(20 114 195)"/>
    <ellipse cx="128" cy="194" rx="3" ry="1.8" transform="rotate(-5 128 194)"/>
  </g>
  <path d="M110,176 Q114,172 118,173" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  <path d="M95,200 L145,200 C144,215 134,224 120,224 C106,224 96,215 95,200Z" fill="#ffffff" stroke="{LINE}" stroke-width="1.3"/>
  <path d="M95.6,200 L144.4,200 C144.2,203 143.8,205 143.2,207 L96.8,207 C96.2,205 95.8,203 95.6,200Z" fill="#3d6fe8"/>
  <g fill="#7fb3ff"><circle cx="108" cy="214" r="1.6"/><circle cx="120" cy="216" r="1.6"/><circle cx="132" cy="214" r="1.6"/></g>
  <path d="M112,224 h16 v3 h-16Z" fill="#fff" stroke="{LINE}" stroke-width="1"/>
</g>
<!-- 白色蕾丝袖口 + 小手 -->
{frill_arc(104, 207, 6, 6, math.radians(90), math.radians(-270), 6, 2.6)}
{frill_arc(136, 207, 6, 6, math.radians(90), math.radians(-270), 6, 2.6)}
<ellipse cx="100" cy="209" rx="5.5" ry="5" fill="{SKIN}" stroke="{LINE}" stroke-width="1.1"/>
<ellipse cx="140" cy="209" rx="5.5" ry="5" fill="{SKIN}" stroke="{LINE}" stroke-width="1.1"/>'''


def front_locks(p):
    return f'''
<path d="M66,140 C56,168 64,188 54,212 C50,226 58,238 70,232 C66,220 78,204 76,184 C75,168 80,154 78,140Z" fill="url(#{p}hair)" stroke="{LINE}" stroke-width="1.2"/>
<path d="M174,140 C184,168 176,188 186,212 C190,226 182,238 170,232 C174,220 162,204 164,184 C165,168 160,154 162,140Z" fill="url(#{p}hair)" stroke="{LINE}" stroke-width="1.2"/>'''


def full(mood='happy'):
    p = 'f' + mood
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 290" role="img" aria-label="蓝色大肥鱼">
{defs(p)}
<ellipse cx="122" cy="279" rx="52" ry="6" fill="#1c2766" opacity=".12"/>
{tail(p)}
{back_hair(p)}
{body_front(p)}
{front_locks(p)}
{arms_and_bowl(p)}
{head(p, mood)}
</svg>'''


def avatar(mood='happy'):
    p = 'a' + mood
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 4 220 220" role="img" aria-label="大肥鱼">
{defs(p)}
<rect x="10" y="4" width="220" height="220" fill="#e9efff"/>
<circle cx="120" cy="114" r="104" fill="#dbe5ff"/>
{back_hair(p)}
<path d="M84,176 C84,166 156,166 156,176 L162,230 L78,230Z" fill="{NAVY2}" stroke="{LINE}" stroke-width="1.2"/>
<path d="M110,166 h20 v60 h-20Z" fill="#fff"/>
{bow(120, 172, 1.1, NAVY)}
<ellipse cx="120" cy="172" rx="4" ry="5" fill="#3d8bff" stroke="{GOLD}" stroke-width="1.6"/>
{front_locks(p)}
{head(p, mood)}
</svg>'''


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    files = {
        'dafeiyu.svg': full('happy'),
        'avatar.svg': avatar('happy'),
        'avatar-think.svg': avatar('think'),
        'avatar-sorry.svg': avatar('sorry'),
    }
    for name, svg in files.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            f.write(svg)
        print('wrote', name)
