# Bakes the prototype's pictures (two-tone plates in each deck's own two colours) and font cuts.
import os, subprocess
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../../..'))
O=os.path.join(R,'docs/redesign/prototypes/assets')
A=os.path.join(R,'decks/gt-brand/assets')
def pic(n,src,k,w,width=1100):
    i=ImageOps.colorize(Image.open(f'{A}/{src}.jpg').convert('L').resize((width,int(width*9/16)),Image.LANCZOS),k,w)
    i.save(f'{O}/{n}.webp',quality=62,method=6); print(n,os.path.getsize(f'{O}/{n}.webp'))
P=[('earth','mood-earth-dark','#0a0a0f','#ffffff'),('earthw','mood-earth-light','#0b0b0c','#ffffff'),
('wave','mood-wave-dark','#17308f','#f6f1e4'),('light','mood-lighthouse-dark','#ff5a1f','#1a0b04'),
('cable','mood-cable-dark','#06382b','#9df2c6'),('compass','mood-compass-dark','#ffc91f','#16130a'),
('lines','opener-design-system-light','#3b0b1b','#ffb3c7')]
T='U+0020-007E,U+00A0,U+00A3,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+2191,U+2193,U+2318'
F=[('inter','InterVariable-latin'),('garamond','eb-garamond/eb-garamond'),('bricolage','bricolage-grotesque/bricolage-grotesque'),('geist','geist/geist')]
def font(n,s):
    subprocess.run([__import__('sys').executable,'-m','fontTools.subset',f'{R}/packages/fonts/assets/{s}.woff2',f'--unicodes={T}','--flavor=woff2',f'--output-file={O}/{n}.woff2','--layout-features=kern,liga,calt,tnum,ccmp'],check=True); print(n,os.path.getsize(f'{O}/{n}.woff2'))
with ThreadPoolExecutor(6) as x:
    list(x.map(lambda a:pic(*a),P)); list(x.map(lambda a:font(*a),F))
