"""Русская речь: ударения, фонемы espeak-ng и синтез голосами Piper"""
import subprocess, re, os, sys, json, shutil, numpy as np, onnxruntime as ort, soundfile as sf
from silero_stress import load_accentor
ACC=load_accentor(); V='аеёиоуыэюяАЕЁИОУЫЭЮЯ'
# Поправки, если ударение нужно задать руками: слово -> номер ударного слога
FIX=json.load(open('fix.json')) if os.path.exists('fix.json') else {}
def stressed(t): return ACC(t)
def dictionary(texts):
    words={}
    for t in texts:
        for w in re.findall(r'[+а-яёА-ЯЁ]+',stressed(t)):
            plain=w.replace('+','').lower(); n=sum(c in V for c in plain)
            if n<2 or 'ё' in plain: continue
            words[plain]=FIX.get(plain, sum(c in V for c in w[:w.index('+')])+1 if '+' in w else 1)
    src='esp/dictsource'; data=os.path.abspath('data'); 
    if not os.path.exists(data): shutil.copytree('/usr/lib/x86_64-linux-gnu/espeak-ng-data',data+'/espeak-ng-data')
    if not os.path.exists(src+'/ru_extra.orig') and os.path.exists(src+'/ru_extra'): shutil.copy(src+'/ru_extra',src+'/ru_extra.orig')
    base=open(src+'/ru_extra.orig').read() if os.path.exists(src+'/ru_extra.orig') else ''
    open(src+'/ru_extra','w').write(base+'\n'+'\n'.join(f'{w} ${n}' for w,n in words.items())+'\n')
    r=subprocess.run(['espeak-ng','--path='+data,'--compile=ru'],cwd=src,capture_output=True,text=True); 
    if 'rror' in r.stderr: print(r.stderr[-400:])
def ipa(t):
    out=[]
    for part in re.findall(r'[^,.!?:;…–]+[,.!?:;…–]*',t):
        m=re.match(r'(.*?)([,.!?:;…–]*)$',part.strip(),re.S)
        p=subprocess.run(['espeak-ng','--path='+os.path.abspath('data'),'-v','ru','--ipa','-q',m[1]],capture_output=True,text=True).stdout
        out.append(' '.join(p.split())+(m[2][:1].replace('…','.').replace('–',',') if m[2] else ''))
    return ' '.join(out).replace('ʒvyrʲ','ʃvyrʲ')
class Voice:
    def __init__(s,name):
        d=f'vits-piper-ru_RU-{name}-medium'; s.sess=ort.InferenceSession(f'{d}/ru_RU-{name}-medium.onnx'); 
        s.tok={}
        for l in open(f'{d}/tokens.txt',encoding='utf8'):
            l=l.rstrip('\n'); i=l.rindex(' '); s.tok[l[:i]]=int(l[i+1:])
        s.sr=22050; s.inputs=[i.name for i in s.sess.get_inputs()]
    def __call__(s,ph,speed=1.0,noise=0.5,nw=0.7):
        ids=[s.tok['^'],s.tok['_']]; miss=set()
        for c in ph:
            if c in s.tok: ids+=[s.tok[c],s.tok['_']]
            else: miss.add(c)
        ids.append(s.tok['$'])
        if miss: print('нет в словаре',miss)
        f={'input':np.array([ids],np.int64),'input_lengths':np.array([len(ids)],np.int64),'scales':np.array([noise,1/speed,nw],np.float32)}
        return s.sess.run(None,{k:v for k,v in f.items() if k in s.inputs})[0].squeeze()
