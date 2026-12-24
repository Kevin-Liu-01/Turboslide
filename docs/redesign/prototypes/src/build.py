# Writes one self-contained page per direction: python3 src/build.py
import base64, os, sys
H=os.path.dirname(os.path.abspath(__file__)); P=os.path.dirname(H); R=os.path.abspath(H+'/../../../..')
rd=lambda f:open(os.path.join(H,f)).read()
b=lambda f:base64.b64encode(open(f,'rb').read()).decode()
F=R+'/apps/studio/src/components/site/fonts/'
faces=[('Inter',P+'/assets/inter.woff2'),('Garamond',P+'/assets/garamond.woff2'),('Bricolage',P+'/assets/bricolage.woff2'),('Geist',P+'/assets/geist.woff2')]
pics=''.join(f'--p-{n}:url(data:image/webp;base64,{b(f"{P}/assets/{n}.webp")});' for n in ['earth','earthw','wave','light','cable','compass','lines'])
for i,(n,title,face) in enumerate([('stack','Stack','text'),('wash','Wash','round'),('bar','One bar','text')]):
    if not os.path.exists(f'{H}/{n}.js'): continue
    ff=''.join(f"@font-face{{font-family:'{a}';font-weight:100 900;src:url(data:font/woff2;base64,{b(p)}) format('woff2')}}" for a,p in faces+[('K',F+f'katagami-{face}-core.woff2')])
    nav=''.join(f'<a href="{m}.html"{" aria-current=page" if m==n else ""}>{t}</a>' for m,t in [('stack','Stack'),('wash','Wash'),('bar','One bar')])
    open(f'{P}/{n}.html','w').write(f'''<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>{title}</title><style>{ff}:root{{{pics}}}{rd('base.css')}{rd(n+'.css')}</style></head><body><nav id="pro">{nav}<span></span><button id="p-theme">Dark</button><button id="p-phone">Phone</button></nav><main id="app"></main><script>{rd('data.js')}{rd('core.js')}{rd('ui.js')}{rd(n+'.js')}</script></body></html>''')
    print(n,os.path.getsize(f'{P}/{n}.html')//1024,'KB')
