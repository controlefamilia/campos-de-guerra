// Datas digitáveis em todo o site: no celular o calendário nativo obriga a voltar mês a mês até o ano de nascimento.
// Todo <input type="date"> vira um campo de texto DD/MM/AAAA, que se digita só com números (as barras entram sozinhas).
// O botão do calendário continua ao lado para quem preferir escolher. O .value segue em AAAA-MM-DD, então o resto do código não muda.
(() => {
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const isoParaBR = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const brParaISO = (t) => {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t || ''); if (!m) return '';
    const d = +m[1], mes = +m[2], a = +m[3];
    const dt = new Date(Date.UTC(a, mes - 1, d));
    if (a < 1900 || a > 2200 || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return '';
    return `${m[3]}-${m[2]}-${m[1]}`;
  };
  const mascara = (t) => {
    const n = String(t || '').replace(/\D/g, '').slice(0, 8);
    return n.length > 4 ? `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}` : n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
  };
  const validar = (el) => {
    const t = desc.get.call(el); const iso = brParaISO(t);
    let msg = '';
    if (t && !iso) msg = 'Digite a data completa no formato DD/MM/AAAA.';
    else if (iso && el.dataset.min && iso < el.dataset.min) msg = `A data precisa ser a partir de ${isoParaBR(el.dataset.min)}.`;
    else if (iso && el.dataset.max && iso > el.dataset.max) msg = `A data precisa ser até ${isoParaBR(el.dataset.max)}.`;
    el.setCustomValidity(msg);
  };
  const converter = (el) => {
    if (el.dataset.dataBr) return;
    el.dataset.dataBr = '1';
    const inicial = el.getAttribute('value') || desc.get.call(el);
    if (el.min) el.dataset.min = el.min;
    if (el.max) el.dataset.max = el.max;
    el.type = 'text';
    el.inputMode = 'numeric';
    el.maxLength = 10;
    el.placeholder = 'DD/MM/AAAA';
    el.autocomplete = el.autocomplete === 'bday' ? 'bday' : 'off';
    el.classList.add('data-br');
    Object.defineProperty(el, 'value', {
      configurable: true,
      get() { return brParaISO(desc.get.call(this)); },
      set(v) { desc.set.call(this, /^\d{4}-\d{2}-\d{2}/.test(v || '') ? isoParaBR(v) : mascara(v)); validar(this); },
    });
    Object.defineProperty(el, 'min', { configurable: true, get() { return this.dataset.min || ''; }, set(v) { if (v) this.dataset.min = String(v).slice(0, 10); else delete this.dataset.min; validar(this); } });
    Object.defineProperty(el, 'max', { configurable: true, get() { return this.dataset.max || ''; }, set(v) { if (v) this.dataset.max = String(v).slice(0, 10); else delete this.dataset.max; validar(this); } });
    desc.set.call(el, isoParaBR(inicial));
    el.addEventListener('input', () => {
      const antes = desc.get.call(el); const novo = mascara(antes);
      if (novo !== antes) desc.set.call(el, novo);
      validar(el);
    });
    el.addEventListener('blur', () => validar(el));
    // Calendário opcional ao lado: abre o seletor nativo e preenche o campo
    if (!el.disabled && 'showPicker' in HTMLInputElement.prototype) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'data-br-cal'; btn.setAttribute('aria-label', 'Abrir calendário'); btn.tabIndex = -1;
      btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zm-2 7h14v10H5z"/></svg>';
      const nativo = document.createElement('input');
      nativo.type = 'date'; nativo.className = 'data-br-nativo'; nativo.tabIndex = -1; nativo.setAttribute('aria-hidden', 'true');
      btn.addEventListener('click', () => {
        nativo.value = el.value || ''; nativo.min = el.dataset.min || ''; nativo.max = el.dataset.max || '';
        try { nativo.showPicker(); } catch (_) { el.focus(); }
      });
      nativo.addEventListener('change', () => {
        el.value = nativo.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const caixa = document.createElement('span'); caixa.className = 'data-br-caixa';
      el.replaceWith(caixa); caixa.append(el, btn, nativo);
    }
    validar(el);
  };
  const varrer = (raiz) => {
    if (!raiz || !raiz.querySelectorAll) return;
    if (raiz.matches && raiz.matches('input[type=date]:not(.data-br-nativo)')) converter(raiz);
    raiz.querySelectorAll('input[type=date]:not(.data-br-nativo)').forEach(converter);
  };
  const iniciar = () => {
    varrer(document.body);
    new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach(varrer); }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
  window.dataBR = { isoParaBR, brParaISO };
})();
