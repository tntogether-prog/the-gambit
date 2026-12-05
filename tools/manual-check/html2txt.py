import sys, re, html
from html.parser import HTMLParser

src, dst = sys.argv[1], sys.argv[2]
data = open(src, encoding='utf-8', errors='replace').read()

class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.skip = 0
        self.cell = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style', 'svg'):
            self.skip += 1; return
        if self.skip: return
        if tag in ('h1','h2','h3','h4','h5'):
            self.out.append('\n\n' + '#'*int(tag[1]) + ' ')
        elif tag == 'section':
            self.out.append('\n\n<<SECTION id=%s class=%s>>\n' % (a.get('id',''), a.get('class','')))
        elif tag == 'details':
            self.out.append('\n[details] ')
        elif tag == 'summary':
            self.out.append('▸ ')
        elif tag in ('p','div','ul','ol','table','blockquote','dl','figure','article','header','footer','nav'):
            self.out.append('\n')
        elif tag == 'li':
            self.out.append('\n- ')
        elif tag == 'tr':
            self.out.append('\n| ')
        elif tag in ('td','th'):
            pass
        elif tag == 'br':
            self.out.append('\n')
        elif tag == 'img':
            self.out.append('[img alt=%s]' % a.get('alt',''))
        elif tag == 'a':
            pass
    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'svg'):
            self.skip = max(0, self.skip-1); return
        if self.skip: return
        if tag in ('td','th'):
            self.out.append(' | ')
        elif tag in ('h1','h2','h3','h4','h5','p','summary','details','table','section'):
            self.out.append('\n')
    def handle_data(self, d):
        if self.skip: return
        self.out.append(d)

p = P(); p.feed(data)
txt = ''.join(p.out)
txt = re.sub(r'[ \t]+', ' ', txt)
txt = re.sub(r'\n[ \t]+', '\n', txt)
txt = re.sub(r'\n{3,}', '\n\n', txt)
open(dst, 'w', encoding='utf-8').write(txt)
print('text chars:', len(txt), 'lines:', txt.count('\n'))
