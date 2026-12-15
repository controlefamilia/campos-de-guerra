# Textura de curvas de nível em vetor (SVG), sem emenda ao repetir: nítida em qualquer tela
import numpy as np, math
from skimage import measure
T=1024; N=640; rng=np.random.default_rng(7)
x=np.arange(N)/N; X,Y=np.meshgrid(x,x)
f=np.zeros_like(X)
for _ in range(7):
    cx,cy=rng.random(2); s=rng.uniform(.09,.16); a=rng.uniform(.7,1.0)
    p1,p2=rng.uniform(0,6,2)
    for ox in (-1,0,1):          # cópias vizinhas: o desenho continua igual do outro lado da borda
        for oy in (-1,0,1):
            dx=X-(cx+ox); dy=Y-(cy+oy); ang=np.arctan2(dy,dx)
            r=np.sqrt(dx**2+dy**2)/(1+.18*np.sin(3*ang+p1)+.1*np.sin(5*ang+p2))
            f+=a*np.exp(-(r/s)**2)
for kx,ky in [(1,2),(2,1),(3,1)]:
    f+=.05*np.cos(2*math.pi*(kx*X+ky*Y)+rng.uniform(0,6))
P=np.tile(f,(3,3))
def suave(c, fechado):
    # curva suave: quadráticas passando pelos pontos médios
    if fechado: c=np.vstack([c,c[1:2]])
    m=(c[:-1]+c[1:])/2
    s=f'M{m[0][1]:.1f},{m[0][0]:.1f}'+''.join(f'Q{c[i][1]:.1f},{c[i][0]:.1f} {m[i][1]:.1f},{m[i][0]:.1f}' for i in range(1,len(m)))
    return s
caminhos=[]
for lv in np.linspace(.22,1.15,11):
    for c in measure.find_contours(P,lv):
        c=c*T/N-T
        if c[:,0].max()<-8 or c[:,1].max()<-8 or c[:,0].min()>T+8 or c[:,1].min()>T+8: continue
        fechado=np.allclose(c[0],c[-1])
        c=measure.approximate_polygon(c,tolerance=1.2)
        if len(c)<4: continue
        caminhos.append(suave(c,fechado))
svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="{T}" height="{T}" viewBox="0 0 {T} {T}"><path d="{"".join(caminhos)}" fill="none" stroke="#B5A181" stroke-opacity=".17" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round"/></svg>'
open('textura.svg','w').write(svg); print(len(svg), len(caminhos))
