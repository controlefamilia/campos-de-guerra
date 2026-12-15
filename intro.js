/* Intro de abertura (6 s): só na PRIMEIRA visita, só para quem chega pela página inicial.
   - Cenas reais curtas (assets/intro.mp4, ~185 KB, sem som, filtro caqui com falha de transmissão; cenas do Pexels, licença livre) → clarão de explosão desenhado em código → logo → o site entra com fade-in.
   - Botão "Pular", e qualquer toque ou tecla encerra. O site carrega por trás enquanto a intro roda.
   - Sem o vídeo (rede lenta, economia de dados ou arquivo ausente), roda só a explosão com o logo (~2,5 s).
   - Quem pediu menos movimento no aparelho não vê a intro. */
(function () {
  try {
    if (localStorage.getItem('abb-intro') === '1') return;
    if (location.hash && !/^#\/?$/.test(location.hash)) return; // link direto (evento, ingresso...): vai direto ao assunto
    if (location.pathname !== '/' && location.pathname !== '/index.html') return; // idem, com endereço limpo (/nome-do-campo...)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (/bot|crawl|spider|lighthouse|headless/i.test(navigator.userAgent)) return;
    localStorage.setItem('abb-intro', '1');
  } catch { return; }

  const lenta = navigator.connection && (navigator.connection.saveData || /(^|-)2g$/.test(navigator.connection.effectiveType || ''));
  const css = `
  #abb-intro{position:fixed;inset:0;z-index:99999;background:#050604;display:flex;align-items:center;justify-content:center;overflow:hidden;transition:opacity .8s ease}
  #abb-intro.saindo{opacity:0;pointer-events:none}
  #abb-intro video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:saturate(.75) contrast(1.1) brightness(.75);opacity:0;transition:opacity .25s}
  #abb-intro video.tocando{opacity:1}
  #abb-intro::after{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 40%,rgba(0,0,0,.75) 100%);pointer-events:none}
  #abb-intro canvas{position:absolute;inset:0;width:100%;height:100%;z-index:2}
  #abb-intro .clarao{position:absolute;inset:-20%;z-index:3;background:radial-gradient(circle at center,#fff 0%,#ffe0a3 18%,rgba(255,140,40,.55) 38%,transparent 65%);opacity:0;transform:scale(.2)}
  #abb-intro.explodiu .clarao{animation:abb-clarao 1.1s cubic-bezier(.1,.7,.2,1) forwards}
  @keyframes abb-clarao{0%{opacity:0;transform:scale(.2)}12%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.6)}}
  #abb-intro .marca{position:relative;z-index:4;display:flex;flex-direction:column;align-items:center;gap:14px;opacity:0;transform:scale(1.35);filter:blur(8px)}
  #abb-intro.explodiu .marca{animation:abb-marca .9s .18s cubic-bezier(.2,.8,.2,1) forwards}
  @keyframes abb-marca{to{opacity:1;transform:scale(1);filter:blur(0)}}
  #abb-intro .marca img{width:min(38vw,210px);height:auto;filter:drop-shadow(0 0 24px rgba(255,170,80,.45))}
  #abb-intro .marca b{font:400 clamp(26px,6vw,54px)/1 'Bebas Neue',Impact,sans-serif;letter-spacing:.14em;color:#E0D6C4;text-shadow:0 0 18px rgba(255,170,80,.35)}
  #abb-intro .marca small{font:600 clamp(10px,2.4vw,13px)/1 Montserrat,system-ui,sans-serif;letter-spacing:.32em;text-transform:uppercase;color:#B5A181}
  #abb-intro.tremer{animation:abb-tremer .35s linear}
  @keyframes abb-tremer{20%{transform:translate(-6px,3px)}40%{transform:translate(5px,-4px)}60%{transform:translate(-3px,2px)}80%{transform:translate(2px,-1px)}}
  #abb-intro .pular{position:absolute;z-index:5;right:18px;bottom:18px;padding:9px 16px;border:1px solid rgba(224,214,196,.35);border-radius:6px;background:rgba(0,0,0,.45);color:#E0D6C4;font:600 13px Montserrat,system-ui,sans-serif;letter-spacing:.08em;cursor:pointer}
  body.abb-entrando>*:not(#abb-intro){animation:abb-entrar .9s ease both}
  @keyframes abb-entrar{from{opacity:0}to{opacity:1}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const raiz = document.body.dataset.area && document.body.dataset.area !== 'site' ? '../' : '';
  const el = document.createElement('div');
  el.id = 'abb-intro'; el.setAttribute('role', 'presentation');
  el.innerHTML = `${lenta ? '' : `<video muted playsinline preload="auto" src="${raiz}assets/intro.mp4?v=1"></video>`}
    <canvas></canvas><div class="clarao"></div>
    <div class="marca"><img src="${raiz}assets/logo-96.webp" srcset="${raiz}assets/logo.png 512w" sizes="210px" alt="Airsoft Base Brasil"><b>Airsoft Base Brasil</b><small>Sua próxima missão começa aqui</small></div>
    <button type="button" class="pular">Pular ›</button>`;
  document.body.appendChild(el);
  document.documentElement.style.overflow = 'hidden';

  let acabou = false;
  const timers = [];
  const fim = () => {
    if (acabou) return; acabou = true;
    timers.forEach(clearTimeout);
    document.body.classList.add('abb-entrando');
    el.classList.add('saindo');
    document.documentElement.style.overflow = '';
    setTimeout(() => { el.remove(); st.remove(); document.body.classList.remove('abb-entrando'); }, 900);
  };
  el.querySelector('.pular').addEventListener('click', fim);
  el.addEventListener('pointerdown', fim);
  addEventListener('keydown', fim, { once: true });

  // Explosão: clarão + tremida + faíscas e fumaça em canvas
  const cv = el.querySelector('canvas'), cx = cv.getContext('2d');
  const explodir = () => {
    if (acabou) return;
    el.classList.add('explodiu', 'tremer');
    const dpr = Math.min(devicePixelRatio || 1, 2), W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr;
    const ps = [];
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI * 2, v = (2 + Math.random() * 9) * dpr, fumaca = i < 40;
      ps.push({ x: W / 2, y: H / 2, vx: Math.cos(a) * v * (fumaca ? .35 : 1), vy: Math.sin(a) * v * (fumaca ? .35 : 1), r: (fumaca ? 30 + Math.random() * 60 : 1 + Math.random() * 2.5) * dpr, vida: 1, fumaca });
    }
    const t0 = performance.now();
    const quadro = (t) => {
      if (acabou || t - t0 > 1800) return;
      cx.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.x += p.vx; p.y += p.vy; p.vx *= .96; p.vy = p.vy * .96 + (p.fumaca ? -.05 : .12) * dpr; p.vida -= p.fumaca ? .008 : .02;
        if (p.vida <= 0) continue;
        cx.globalAlpha = Math.max(p.vida, 0) * (p.fumaca ? .25 : 1);
        cx.fillStyle = p.fumaca ? '#3a342c' : `hsl(${30 + Math.random() * 20},100%,${60 + Math.random() * 30}%)`;
        cx.beginPath(); cx.arc(p.x, p.y, p.fumaca ? p.r * (1.6 - p.vida) : p.r, 0, Math.PI * 2); cx.fill();
      }
      requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  };

  const v = el.querySelector('video');
  const semVideo = () => { timers.push(setTimeout(explodir, 300), setTimeout(fim, 2600)); };
  if (!v) return semVideo();
  // Linha do tempo com vídeo: cenas até 4,3 s → explosão → logo → site às 6 s
  let comecou = false;
  v.addEventListener('playing', () => {
    if (comecou) return; comecou = true; v.classList.add('tocando');
    timers.push(setTimeout(explodir, 4300), setTimeout(fim, 6200));
  });
  v.addEventListener('error', () => { if (!comecou) { comecou = true; v.remove(); semVideo(); } });
  v.play().catch(() => { if (!comecou) { comecou = true; semVideo(); } });
  // Rede lenta: se o vídeo não começar em 1,5 s, segue sem ele
  timers.push(setTimeout(() => { if (!comecou) { comecou = true; v.remove(); semVideo(); } }, 1500));
})();
