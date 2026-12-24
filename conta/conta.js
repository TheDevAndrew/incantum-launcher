'use strict';
// Tudo que vem do servidor entra na página como texto (textContent), nunca como HTML.
const app = document.getElementById('app');
const DISCORD = 'https://discord.gg/7wycnCGxhq';
const POR_ETAPA = 4;
let conta = null;

function el(nome, props = {}, ...filhos) {
  const no = document.createElement(nome);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) no.addEventListener(k.slice(2), v);
    else if (k === 'class') no.className = v;
    else if (v !== undefined && v !== null && v !== false) no.setAttribute(k, v === true ? '' : v);
  }
  no.append(...filhos.filter(f => f !== null && f !== undefined && f !== false));
  return no;
}
const botao = (texto, fazer, classe = '') => el('button', { type: 'button', class: ('pill ' + classe).trim(), onclick: fazer }, texto);
function mostrar(...filhos) {
  document.querySelector('.aviso')?.remove();
  app.replaceChildren(el('div', { class: 'tela' }, ...filhos));
  window.scrollTo(0, 0);
  app.focus({ preventScroll: true });
}

async function api(rota, corpo) {
  let r;
  try {
    r = await fetch('/conta/api/' + rota, corpo === undefined ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  } catch { throw { message: 'Sem conexão. Confira sua internet; o rascunho continua salvo.' }; }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw { status: r.status, message: dados.message || 'Algo deu errado. Tente de novo em um minuto.' };
  return dados;
}

/* ---------- rascunho (só neste aparelho), guardado pelo texto da pergunta ---------- */
const chaveDe = form => `incantum.rascunho:${conta.user.username}:${form.type}`;
const lerRascunho = form => { try { return JSON.parse(localStorage.getItem(chaveDe(form))) || null; } catch { return null; } };
function gravarRascunho(form, respostas) {
  try { localStorage.setItem(chaveDe(form), JSON.stringify(Object.fromEntries(form.questions.map((q, i) => [q, respostas[i]])))); } catch { /* sem espaço ou modo privado */ }
}
const apagarRascunho = form => { try { localStorage.removeItem(chaveDe(form)); } catch { /* idem */ } };

function respostasIniciais(form) {
  let base = lerRascunho(form);
  const antiga = form.application;
  if (!base && antiga?.answers) base = Object.fromEntries(antiga.questions.map((q, i) => [q, antiga.answers[i]]));
  return form.questions.map((q, i) => {
    const regra = form.meta[i] || {};
    const v = base?.[q];
    if (['single', 'multi', 'consent'].includes(regra.kind)) {
      const lista = Array.isArray(v) ? v : String(v || '').split('\n').filter(Boolean);
      const validas = regra.kind === 'consent' ? ['Aceito'] : regra.options;
      return lista.filter(x => validas.includes(x));
    }
    return typeof v === 'string' ? v : '';
  });
}

// Dois cliques: o primeiro pede confirmação, para ninguém perder o texto sem querer.
function botaoExcluirRascunho(form, depois) {
  let armado = false, volta;
  const b = botao('Excluir rascunho', () => {
    if (!armado) {
      armado = true; b.textContent = 'Confirmar exclusão'; b.classList.add('perigo');
      volta = setTimeout(() => { armado = false; b.textContent = 'Excluir rascunho'; b.classList.remove('perigo'); }, 4000);
      return;
    }
    clearTimeout(volta); apagarRascunho(form); depois();
  }, 'discreto');
  return b;
}

/* ---------- regras (as mesmas do bot, para avisar antes) ---------- */
const visivel = (form, r, i) => { const d = form.meta[i]?.depends; return d === undefined || d === null || r[d]?.[0] === (form.meta[i].when || 'Sim'); };
function problema(form, r, i) {
  const regra = form.meta[i] || {};
  const v = r[i];
  if (!visivel(form, r, i)) return '';
  if (regra.kind === 'consent') return v.length ? '' : 'Aceite os termos para continuar.';
  if (regra.kind === 'single' || regra.kind === 'multi') {
    if (!v.length) return 'Escolha uma alternativa.';
    if (regra.exclude !== undefined && v.some(x => r[regra.exclude].includes(x) && x !== regra.exception)) return 'Não pode repetir a escolha anterior.';
    return '';
  }
  const t = v.trim();
  if (!t) return regra.optional && regra.depends == null ? '' : 'Responda esta pergunta.';
  if (t.length > 2000) return 'Use no máximo 2.000 caracteres.';
  if (regra.kind === 'age' && !(/^\d{1,3}$/.test(t) && +t >= 1 && +t <= 120)) return 'Informe a idade em números.';
  if (regra.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return 'Informe um e-mail completo, como nome@exemplo.com.';
  return '';
}
// Complemento (depends): abre dentro da pergunta que o pediu e não ganha número próprio.
const principais = form => [...form.questions.keys()].filter(i => form.meta[i]?.depends == null);
const complementos = (form, i) => [...form.questions.keys()].filter(k => form.meta[k]?.depends === i);
const enunciado = (form, i) => {
  const t = String(form.meta[i]?.label || form.questions[i]).replace(/^\d{2}\.\s*/, '').replace(/\s*\(se respondeu (?:Sim|Não) na pergunta \d+\)/i, '');
  return form.meta[i]?.depends == null ? t : t.replace(/[.:]?$/, ':');
};

/* ---------- campos ---------- */
function campo(form, r, i, mudou) {
  const regra = form.meta[i] || {};
  const id = 'q' + i;
  const erro = el('p', { class: 'erro', id: id + '-erro', role: 'alert', hidden: true });
  const numero = regra.depends == null ? el('span', { class: 'numero', 'aria-hidden': 'true' }, String(principais(form).indexOf(i) + 1)) : null;
  const opcional = regra.optional && regra.depends == null ? ' (opcional)' : '';
  let caixa;
  if (['single', 'multi', 'consent'].includes(regra.kind)) {
    const opcoes = regra.kind === 'consent' ? ['Aceito']
      : regra.options.filter(o => regra.exclude === undefined || !r[regra.exclude].includes(o) || o === regra.exception);
    const unica = regra.kind === 'single';
    const grupo = el('div', { class: 'opcoes' }, ...opcoes.map(o => el('label', {}, el('input', {
      type: unica ? 'radio' : 'checkbox', name: id, value: o, checked: r[i].includes(o),
      onchange: e => {
        if (unica) r[i] = [o];
        else if (!e.target.checked) r[i] = r[i].filter(x => x !== o);
        else r[i] = o === regra.exclusive ? [o] : [...r[i].filter(x => x !== regra.exclusive), o];
        mudou(true);
      }
    }), o)));
    caixa = el('fieldset', { class: 'campo' }, el('legend', {}, numero, el('span', {}, enunciado(form, i) + opcional)), grupo, erro);
  } else {
    const longa = !['short', 'age', 'email'].includes(regra.kind);
    const contador = el('div', { class: 'contador' });
    const contar = () => { contador.textContent = longa ? `${r[i].length} de 2.000` : ''; };
    const entrada = el(longa ? 'textarea' : 'input', {
      id, maxlength: regra.kind === 'short' ? 100 : 2000, 'aria-describedby': id + '-erro',
      ...(longa ? {} : { type: regra.kind === 'email' ? 'email' : 'text', inputmode: regra.kind === 'age' ? 'numeric' : undefined, autocomplete: 'off' }),
      oninput: e => { r[i] = e.target.value; contar(); mudou(false); }
    });
    entrada.value = r[i];
    contar();
    caixa = el('div', { class: 'campo' }, el('label', { class: 'pergunta', for: id }, numero, el('span', {}, enunciado(form, i) + opcional)), entrada, contador, erro);
  }
  caixa.dataset.i = i;
  if (regra.depends != null) caixa.classList.add('complemento');
  caixa.append(...complementos(form, i).filter(k => visivel(form, r, k)).map(k => campo(form, r, k, mudou)));
  return caixa;
}

// Pelo CSSOM: a política de segurança da página bloqueia o atributo style.
function larguraDe(parte) { const no = el('span'); no.style.width = parte * 100 + '%'; return no; }

/* ---------- formulário em etapas ---------- */
function preencher(form) {
  const r = respostasIniciais(form);
  const ordem = principais(form);
  const etapas = [];
  for (let i = 0; i < ordem.length; i += POR_ETAPA) etapas.push(ordem.slice(i, i + POR_ETAPA));
  const faixa = e => { const [a, b] = [e[0], e.at(-1)].map(i => ordem.indexOf(i) + 1); return a === b ? `Pergunta ${a}` : `Perguntas ${a} a ${b}`; };
  const comComplementos = e => e.flatMap(i => [i, ...complementos(form, i)]);
  let codigo = '';
  let alcancada = 0;

  // Trilho das etapas: mostra onde a pessoa está e deixa voltar ao que já preencheu.
  function folha(atual, ...conteudo) {
    alcancada = Math.max(alcancada, atual);
    const itens = [...etapas.map((e, i) => [faixa(e), () => etapa(i)]), ['Releitura', releitura]];
    return el('div', { class: 'folha' },
      el('aside', {},
        el('div', { class: 'selo-form', 'data-tipo': form.type }, icone(form.type)),
        el('h1', {}, form.label),
        el('p', { class: 'fraco' }, 'Seu rascunho fica salvo neste aparelho.'),
        el('div', { class: 'barra', role: 'progressbar', 'aria-label': 'Andamento', 'aria-valuemin': 1, 'aria-valuemax': itens.length, 'aria-valuenow': atual + 1 },
          larguraDe((atual + 1) / itens.length)),
        el('ol', { class: 'etapas' }, ...itens.map(([nome, ir], i) => el('li', {},
          el('button', { type: 'button', class: i === atual ? 'atual' : i < alcancada ? 'feita' : '', disabled: i > alcancada, 'aria-current': i === atual ? 'step' : undefined, onclick: ir }, nome)))),
        botaoExcluirRascunho(form, carregar)),
      el('section', { class: 'papel' }, ...conteudo));
  }

  function etapa(n, voltarPara) {
    const corpo = el('div');
    const desenhar = () => corpo.replaceChildren(...etapas[n].map(i => campo(form, r, i, refazer => {
      gravarRascunho(form, r);
      if (refazer) {
        const foco = document.activeElement;
        const [nome, valor] = [foco?.name, foco?.value];
        desenhar();
        [...corpo.querySelectorAll('input')].find(x => x.name === nome && x.value === valor)?.focus();
      }
    })));
    desenhar();

    function avancar() {
      let primeiro = null;
      for (const caixa of corpo.querySelectorAll('.campo')) {
        const texto = problema(form, r, +caixa.dataset.i);
        const aviso = caixa.querySelector('.erro');
        aviso.textContent = texto;
        aviso.hidden = !texto;
        caixa.classList.toggle('invalido', !!texto);
        if (texto) primeiro ||= caixa;
      }
      if (primeiro) { primeiro.scrollIntoView({ block: 'center' }); primeiro.querySelector('input,textarea')?.focus(); return; }
      if (voltarPara || n === etapas.length - 1) releitura(); else etapa(n + 1);
    }

    mostrar(folha(n,
      el('p', { class: 'fraco' }, `Etapa ${n + 1} de ${etapas.length}, ${faixa(etapas[n]).toLowerCase()} de ${ordem.length}`),
      n === 0 && form.terms ? el('p', { class: 'termos' }, form.terms.replaceAll('**', '')) : null,
      n === 0 && form.application?.status === 'redo' && form.application.note ? el('p', { class: 'nota' }, 'Orientações da equipe: ' + form.application.note) : null,
      corpo,
      el('div', { class: 'acoes fixa' },
        botao(n === 0 ? 'Sair do formulário' : 'Voltar', () => (n === 0 ? carregar() : etapa(n - 1))),
        botao(voltarPara ? 'Voltar para a releitura' : 'Continuar', avancar, 'primary'))
    ));
  }

  function releitura() {
    const pendente = [...form.questions.keys()].find(i => problema(form, r, i));
    if (pendente !== undefined) return etapa(etapas.findIndex(e => comComplementos(e).includes(pendente)));
    const erro = el('p', { class: 'erro', role: 'alert', hidden: true });
    const campoCodigo = el('input', { type: 'text', id: 'codigo', maxlength: 32, autocomplete: 'off', oninput: e => { codigo = e.target.value.trim(); } });
    campoCodigo.value = codigo;
    const enviar = botao('Enviar inscrição', async () => {
      enviar.disabled = true; enviar.textContent = 'Enviando…'; erro.hidden = true;
      try {
        const respostas = r.map((v, i) => (!visivel(form, r, i) ? '' : v));
        const { protocol } = await api('enviar', { type: form.type, version: form.version, answers: respostas, ...(codigo ? { code: codigo } : {}) });
        apagarRascunho(form);
        mostrar(estouro(), el('div', { class: 'cartas' }, carta(form, { protocol, status: 'pending', sentAt: Date.now() })),
          el('p', {}, 'Guarde o protocolo. O resultado aparece no seu perfil e o bot também avisa no Discord.'),
          el('div', { class: 'acoes' }, botao('Ver meu perfil', carregar, 'primary')));
      } catch (e) {
        if (e.status === 401) return entrada('Sua sessão expirou. Entre de novo; o rascunho continua salvo.');
        erro.textContent = e.message; erro.hidden = false;
        enviar.disabled = false; enviar.textContent = 'Enviar inscrição';
      }
    }, 'primary');
    mostrar(folha(etapas.length,
      el('h2', { class: 'titulo' }, 'Releia antes de enviar'),
      ...etapas.map((e, n) => el('div', { class: 'grupo' },
        el('div', { class: 'grupo-topo' }, el('h3', {}, faixa(e)), botao('Editar', () => etapa(n, true))),
        el('dl', { class: 'releitura' }, ...comComplementos(e).filter(i => visivel(form, r, i)).flatMap(i => [
          el('dt', {}, (form.meta[i]?.depends == null ? `${ordem.indexOf(i) + 1}. ` : '') + enunciado(form, i)),
          el('dd', {}, (Array.isArray(r[i]) ? r[i].join(', ') : r[i].trim()) || 'Sem resposta')
        ])))),
      form.type === 'allowlist' ? el('div', { class: 'campo' }, el('label', { class: 'pergunta', for: 'codigo' }, 'Código preferencial (opcional)'), campoCodigo) : null,
      erro,
      el('div', { class: 'acoes fixa' }, botao('Voltar', () => etapa(etapas.length - 1)), enviar)
    ));
  }

  etapa(0);
}

/* ---------- insígnias ---------- */
const SIMBOLOS = {
  estrela: 'M12 3l2.700 5.600 6.100.800-4.500 4.200 1.200 6.100L12 16.700 6.500 19.700l1.200-6.100L3.200 9.400l6.100-.800z',
  escudo: 'M12 3 4.500 6v5.500c0 4.800 3.200 7.800 7.500 9.500 4.300-1.700 7.500-4.700 7.500-9.500V6z',
  livro: 'M12 6c-2-1.700-5-2-8-1v13c3-1 6-.700 8 1 2-1.700 5-2 8-1V5c-3-1-6-.700-8 1zm0 0v13',
  frasco: 'M9 3h6M10 3v6L5 18a2 2 0 0 0 1.800 3h10.400A2 2 0 0 0 19 18l-5-9V3M7.500 15h9',
  coroa: 'M4 18h16M4 18 3 7l5 4 4-6 4 6 5-4-1 11',
  pena: 'M20 4C12 4 7 9 7 16v1c7 0 12-5 13-13zM4 21l9-9',
  coracao: 'M12 20S4 15 4 9.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15 12 20 12 20z',
  raio: 'M13 3 5 14h6l-1 7 8-11h-6z'
};
function desenho(caminho) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const traco = document.createElementNS(ns, 'path');
  traco.setAttribute('d', caminho);
  svg.append(traco);
  return svg;
}
const medalha = b => el('span', { class: 'medalha cor-' + b.color }, desenho(SIMBOLOS[b.icon] || SIMBOLOS.estrela));
function insignia(b) {
  return el('li', { tabindex: 0, 'aria-label': b.name + (b.description ? ': ' + b.description : '') },
    medalha(b), el('span', { class: 'balao', 'aria-hidden': 'true' }, el('strong', {}, b.name), b.description || ''));
}
function estouro() { return el('div', { class: 'estouro', 'aria-hidden': 'true' }, ...Array.from({ length: 14 }, () => el('i'))); }

async function telaInsignias(dados, aviso) {
  try { dados ||= await api('insignias'); }
  catch (e) { return mostrar(el('h1', {}, 'Insígnias'), el('p', { class: 'erro' }, e.message), el('div', { class: 'acoes' }, botao('Voltar ao perfil', carregar))); }
  const agir = async corpo => {
    const rolagem = window.scrollY;
    try { await telaInsignias(await api('insignias', corpo)); }
    catch (e) { await telaInsignias(dados, e.message); }
    window.scrollTo(0, rolagem);
  };
  const seletor = (rotulo, opcoes, props = {}) => el('label', { class: 'mini' }, rotulo, el('select', props, ...opcoes.map(([v, t]) => el('option', { value: v }, t))));
  const insigniaEscolhida = seletor('Insígnia', dados.catalogo.map(c => [c.id, c.name]), { id: 'qual' });
  const porId = el('input', { type: 'text', id: 'porid', inputmode: 'numeric', maxlength: 22, placeholder: 'Ex.: 123456789012345678' });
  const busca = el('input', { type: 'text', 'aria-label': 'Procurar pessoa', placeholder: 'Procurar por nome' });
  const lista = el('ul', { class: 'lista' });
  const desenhar = () => {
    const termo = busca.value.trim().toLowerCase();
    lista.replaceChildren(...dados.pessoas.filter(p => !termo || (p.name + ' ' + p.username).toLowerCase().includes(termo)).slice(0, 50).map(p =>
      el('li', { class: 'linha' },
        el('div', { class: 'pessoa' }, el('img', { src: p.avatar, alt: '', width: 40, height: 40 }), el('div', {}, el('h3', {}, p.name), el('p', { class: 'fraco' }, '@' + p.username))),
        botao('Dar insígnia', () => agir({ acao: 'dar', pessoa: p.id, insignia: insigniaEscolhida.querySelector('select').value }), 'primary'),
        el('div', { class: 'dadas' }, ...p.insignias.map(id => dados.catalogo.find(c => c.id === id)).filter(Boolean).map(c =>
          el('button', { type: 'button', class: 'ficha', title: 'Tirar ' + c.name, onclick: () => agir({ acao: 'tirar', pessoa: p.id, insignia: c.id }) }, medalha(c), c.name, el('b', {}, '×')))))));
  };
  busca.addEventListener('input', desenhar);
  desenhar();

  const nome = el('input', { type: 'text', id: 'nome', maxlength: 30 });
  const descricao = el('input', { type: 'text', id: 'descricao', maxlength: 120 });
  const simbolo = seletor('Símbolo', dados.icones.map(i => [i, i[0].toUpperCase() + i.slice(1)]));
  const cor = seletor('Cor', dados.cores.map(c => [c, c[0].toUpperCase() + c.slice(1)]));

  mostrar(
    el('h1', {}, 'Insígnias'),
    el('p', { class: 'fraco' }, 'Escolha a insígnia e clique em "Dar insígnia" na pessoa. Para tirar, clique na insígnia dela.'),
    aviso ? el('p', { class: 'erro', role: 'alert' }, aviso) : null,
    el('div', { class: 'campo' }, insigniaEscolhida),
    el('h2', {}, 'Pessoas que já entraram no site'),
    busca, dados.pessoas.length ? lista : el('p', { class: 'fraco' }, 'Ninguém entrou ainda.'),
    el('div', { class: 'campo' }, el('label', { class: 'mini', for: 'porid' }, 'Ou dê pelo ID do Discord, para quem ainda não entrou'), porId,
      el('div', { class: 'acoes' }, botao('Dar insígnia a este ID', () => agir({ acao: 'dar', pessoa: porId.value.trim(), insignia: insigniaEscolhida.querySelector('select').value })))),
    el('h2', {}, 'Criar uma insígnia'),
    el('div', { class: 'campo' }, el('label', { class: 'mini', for: 'nome' }, 'Nome'), nome, el('label', { class: 'mini', for: 'descricao' }, 'Descrição'), descricao,
      el('div', { class: 'duas' }, simbolo, cor),
      el('div', { class: 'acoes' }, botao('Criar insígnia', () => agir({ acao: 'criar', name: nome.value, description: descricao.value, icon: simbolo.querySelector('select').value, color: cor.querySelector('select').value }), 'primary'))),
    el('h2', {}, 'Todas as insígnias'),
    el('ul', { class: 'lista' }, ...dados.catalogo.map(c => el('li', { class: 'linha' },
      el('div', { class: 'pessoa' }, medalha(c), el('div', {}, el('h3', {}, c.name), el('p', { class: 'fraco' }, c.description))),
      (() => { let armado = false; const b = botao('Apagar', () => { if (armado) return agir({ acao: 'apagar', insignia: c.id }); armado = true; b.textContent = 'Confirmar: apagar de todos'; b.classList.add('perigo'); }, 'discreto'); return b; })()))),
    el('div', { class: 'acoes' }, botao('Voltar ao perfil', carregar))
  );
}

// Só para a equipe: todas as etapas, sem precisar de inscrições de verdade.
function previaCartas() {
  mostrar(el('h1', {}, 'Prévia das cartas'), el('p', { class: 'fraco' }, 'Toque em uma notificação para ver a carta abrindo.'),
    el('ul', { class: 'notificacoes' }, ...Object.keys(ETAPAS).map(status => notificacao({ type: 'allowlist', label: 'Allowlist' },
      { protocol: 'INC-000000', status, sentAt: Date.now(), ...(status === 'redo' ? { note: 'Exemplo de orientação da equipe.' } : {}) }, previaCartas))),
    el('div', { class: 'acoes' }, botao('Voltar ao perfil', carregar)));
}

/* ---------- perfil ---------- */
/* ---------- cartas: cada inscrição é uma carta que mostra em que etapa está ---------- */
const LAUNCHER = 'https://github.com/TheDevAndrew/incantum-launcher/releases/download/dados/Incantum-Launcher-Windows.zip';
const ETAPAS = {
  pending: ['Enviada', 'Esperando a equipe.'],
  interview: ['Entrevista', 'A equipe quer conversar com você. Fique de olho no Discord.'],
  interviewed: ['Em análise', 'A conversa já aconteceu e a equipe está decidindo.'],
  approved: ['Inscrição aprovada', 'Há um lugar esperando por você em Hogwarts.'],
  rejected: ['Não foi desta vez', 'A equipe não aprovou esta inscrição.'],
  redo: ['Falta um ajuste', 'A equipe pediu para você refazer a inscrição.']
};
const dia = ms => new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const data = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const chaveCarta = a => `incantum.carta:${a.protocol}:${a.status}`;
const jaAbriu = a => { try { return localStorage.getItem(chaveCarta(a)) === '1'; } catch { return false; } };
const marcarAberta = a => { try { localStorage.setItem(chaveCarta(a), '1'); } catch { /* sem armazenamento: continua como nova */ } };
// Desenhos em SVG: cada um leva seus próprios degradês e filtros, com um número para não repetir o id.
let desenhos = 0;
function peca(tag, attrs, ...filhos) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...filhos);
  return n;
}
const tons = (id, cores) => peca('radialGradient', { id, cx: '35%', cy: '28%', r: '80%' },
  ...cores.map(([onde, cor]) => peca('stop', { offset: onde, 'stop-color': cor })));

// Selo de cera com escudo e H (desenho próprio, no tom rosado).
function selo() {
  const n = ++desenhos, cera = `cera${n}`, fundo = `fundo${n}`;
  // Borda de cera derramada: ondas suaves e desiguais.
  const raios = [47, 45, 48.5, 46, 44.5, 47.5, 49, 45.5, 46.5, 48, 44, 46];
  const ponto = i => { const r = raios[(i + 12) % 12], g = i * Math.PI / 6; return [50 + r * Math.cos(g), 50 + r * Math.sin(g)]; };
  const meio = i => { const [a, b] = [ponto(i), ponto(i + 1)]; return `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`; };
  const borda = 'M' + meio(-1) + Array.from({ length: 12 }, (_, i) => `Q${ponto(i).map(v => v.toFixed(1)).join(' ')} ${meio(i)}`).join('') + 'Z';
  const escudo = 'M33 31q8 3 17-1q9 4 17 1v20c0 10-7 17-17 22c-10-5-17-12-17-22z';
  const h = 'M40 41h8v3h-2v7h8v-7h-2v-3h8v3h-2v18h2v3h-8v-3h2v-8h-8v8h2v3h-8v-3h2V44h-2z';
  return peca('svg', { viewBox: '0 0 100 100', class: 'lacre', 'aria-hidden': 'true' },
    peca('defs', {},
      tons(cera, [['0', '#f08ab2'], ['0.45', '#c43d75'], ['1', '#7d1844']]),
      tons(fundo, [['0', '#b52f68'], ['1', '#8d1f50']])),
    peca('path', { d: borda, fill: `url(#${cera})` }),
    peca('circle', { cx: 50, cy: 50, r: 34.5, fill: 'none', stroke: '#6d123a', 'stroke-width': 2.5, transform: 'translate(.8 1)' }),
    peca('circle', { cx: 50, cy: 50, r: 34.5, fill: `url(#${fundo})`, stroke: '#f6a8c6', 'stroke-width': 1.2 }),
    peca('path', { d: escudo, fill: 'none', stroke: '#5e0e31', 'stroke-width': 3.4, transform: 'translate(1 1.3)' }),
    peca('path', { d: escudo, fill: `url(#${cera})`, stroke: '#ffb6d0', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }),
    peca('path', { d: h, fill: '#5e0e31', transform: 'translate(1 1.3)' }),
    peca('path', { d: h, fill: '#ffd3e2' }),
    peca('ellipse', { cx: 34, cy: 20, rx: 14, ry: 5, fill: '#fff', opacity: .28, transform: 'rotate(-32 34 20)' }));
}
const alerta = () => el('span', { class: 'alerta', 'aria-hidden': 'true' }, '!');

// Partes do envelope em desenho, para as dobras ficarem nítidas em qualquer tamanho.
function dobras(classe, altura, partes) {
  const id = `papel${++desenhos}`;
  // Manchas largas de papel velho mais um grão fino, só onde há papel.
  const ruido = (freq, semente, forca, saida) => [
    peca('feTurbulence', { type: 'fractalNoise', baseFrequency: freq, numOctaves: 3, seed: semente, result: 'r' + saida }),
    peca('feColorMatrix', { in: 'r' + saida, values: `0 0 0 0 .38  0 0 0 0 .14  0 0 0 0 .18  ${forca} 0 0 0 ${-forca / 2.4}`, result: saida })];
  const filtro = peca('filter', { id, x: '0', y: '0', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' },
    ...ruido('.014', 7, .42, 'manchas'), ...ruido('.8', 3, .38, 'grao'),
    peca('feMerge', { result: 'textura' }, peca('feMergeNode', { in: 'manchas' }), peca('feMergeNode', { in: 'grao' })),
    peca('feComposite', { in: 'textura', in2: 'SourceAlpha', operator: 'in', result: 'dentro' }),
    peca('feMerge', {}, peca('feMergeNode', { in: 'SourceGraphic' }), peca('feMergeNode', { in: 'dentro' })));
  return peca('svg', { viewBox: `0 0 340 ${altura}`, preserveAspectRatio: 'none', class: classe },
    peca('defs', {}, filtro),
    ...partes.map(([d, cor]) => peca('g', { filter: `url(#${id})` }, peca('path', { d, class: cor, 'vector-effect': 'non-scaling-stroke' }))));
}

// Fora dessas etapas é uma inscrição ainda sendo preenchida no Discord.
const etapaDe = a => ETAPAS[a.status] || [a.statusLabel, 'Termine esta inscrição no Discord.'];

// A carta aberta: o papel com a etapa da inscrição.
function carta(f, a, aoSair) {
  const entrada = f.type === 'allowlist';
  const [titulo, frase] = etapaDe(a);
  return el('article', { class: 'pergaminho' },
    el('header', {},
      el('img', { src: '../incantum-logo.png', alt: 'Incantum', width: 260, height: 96 }),
      el('p', {}, 'Escola de Magia e Bruxaria de Hogwarts')),
    el('div', { class: 'carta-texto' },
      selo(),
      el('p', { class: 'carta-form' }, f.label),
      el('h3', {}, titulo),
      el('p', { class: 'carta-frase' }, !entrada && a.status === 'approved' ? 'Agora você faz parte da equipe que dá vida ao castelo.' : frase),
      el('p', { class: 'carta-data' }, a.status in ETAPAS ? `Enviada em ${dia(a.sentAt)}. Protocolo ${a.protocol}.` : `Protocolo ${a.protocol}.`),
      a.note ? el('p', { class: 'carta-nota' }, a.note) : null,
      a.status === 'approved' ? el('p', {}, entrada
        ? 'Antes de embarcar, confira se o cargo Bruxo já apareceu no seu Discord, leia as regras e baixe o launcher.'
        : 'Entre no nosso Discord: a equipe vai falar com você sobre os próximos passos.') : null,
      a.status === 'approved' ? el('div', { class: 'acoes' },
        entrada ? el('a', { class: 'pill primary', href: LAUNCHER }, 'Baixar o launcher') : null,
        el('a', { class: 'pill', href: DISCORD }, 'Entrar no Discord')) : null,
      a.status === 'redo' && f.state === 'aberto' ? el('div', { class: 'acoes' },
        botao('Refazer a inscrição', () => { aoSair?.(); preencher(f); }, 'primary')) : null));
}

// Entrega da carta: envelope lacrado, o lacre rompe, a aba abre, o papel sai e se desdobra.
function abrirCarta(f, a, aoFechar) {
  document.querySelector('.aviso')?.remove();
  const janela = el('dialog', { class: 'entrega', 'aria-label': `Carta sobre a inscrição em ${f.label}` });
  let relogio;
  const sair = () => { clearTimeout(relogio); janela.close(); janela.remove(); };
  const fechar = () => { sair(); (aoFechar || painel)(); };
  const desdobrar = () => {
    janela.replaceChildren(el('div', { class: 'desdobrada' },
      a.status === 'approved' ? estouro() : null,
      carta(f, a, sair),
      el('div', { class: 'guardar' }, botao('Guardar a carta', fechar))));
    janela.scrollTop = 0;
    marcarAberta(a);
  };
  const envelope = el('button', { type: 'button', class: 'cena', 'aria-label': 'Romper o lacre e abrir a carta', onclick: () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return desdobrar();
    envelope.disabled = true;
    envelope.classList.add('abrindo');
    relogio = setTimeout(desdobrar, 2100);
  } },
    el('span', { class: 'env', 'aria-hidden': 'true' },
      el('span', { class: 'env-fundo' }),
      el('span', { class: 'env-papel' }, el('img', { src: '../incantum-logo.png', alt: '' }), el('i'), el('i'), el('i')),
      dobras('env-bolso', 220, [['M0 0L172 123L0 220Z', 'env-lado'], ['M340 0L168 123L340 220Z', 'env-lado'], ['M0 220L148 110Q170 95 192 110L340 220Z', 'env-base']]),
      el('span', { class: 'env-para' }, el('small', {}, 'Para'), conta.user.name),
      dobras('env-aba', 140, [['M0 0H340L190 123Q170 139 150 123Z', 'env-tampa']]),
      selo()),
    el('span', { class: 'cena-texto' }, el('strong', {}, 'Chegou uma carta para você'), el('span', {}, 'Toque para romper o lacre')));
  janela.append(envelope);
  janela.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
  janela.addEventListener('click', e => { if (e.target === janela) fechar(); });
  document.body.append(janela);
  janela.showModal();
}

// Cada inscrição vira uma notificação; a novidade ainda não lida fica marcada.
function notificacao(f, a, aoFechar) {
  const nova = !jaAbriu(a);
  const [titulo] = etapaDe(a);
  return el('li', {}, el('button', { type: 'button', class: 'notificacao' + (nova ? ' nova' : ''), onclick: () => abrirCarta(f, a, aoFechar) },
    alerta(),
    el('span', { class: 'notificacao-texto' },
      el('strong', {}, titulo),
      el('span', {}, a.status in ETAPAS ? `${f.label}, enviada em ${dia(a.sentAt)}` : f.label)),
    el('span', { class: 'notificacao-acao' }, nova ? 'Abrir carta' : 'Reler')));
}

// Aviso que desliza no canto quando há carta não lida.
function avisar(forms) {
  document.querySelector('.aviso')?.remove();
  const novas = forms.filter(f => !jaAbriu(f.application));
  if (!novas.length) return;
  const aviso = el('div', { class: 'aviso', role: 'status' },
    el('button', { type: 'button', class: 'aviso-abrir', onclick: () => abrirCarta(novas[0], novas[0].application) },
      alerta(),
      el('span', { class: 'notificacao-texto' },
        el('strong', {}, novas.length > 1 ? `Você tem ${novas.length} cartas novas` : 'Chegou uma carta para você'),
        el('span', {}, `${novas[0].label}: ${etapaDe(novas[0].application)[0].toLowerCase()}`))),
    el('button', { type: 'button', class: 'aviso-fechar', 'aria-label': 'Fechar aviso', onclick: () => aviso.remove() }, '×'));
  document.body.append(aviso);
}

const FORMULARIOS = {
  allowlist: ['Para entrar no servidor e jogar com o seu personagem.', 'M14.5 4.5 19.500 9.500M4 20l1-5L15.500 4.500a2.100 2.100 0 0 1 3 0l1 1a2.100 2.100 0 0 1 0 3L9 19z'],
  professor: ['Para dar aulas e formar alunos em Hogwarts.', 'M12 6c-2-1.700-5-2-8-1v13c3-1 6-.700 8 1 2-1.700 5-2 8-1V5c-3-1-6-.700-8 1zm0 0v13'],
  staff: ['Para moderar e cuidar da comunidade.', 'M12 3 4.500 6v5.500c0 4.800 3.200 7.800 7.500 9.500 4.300-1.700 7.500-4.700 7.500-9.500V6zM9 12l2.200 2.200L15.500 10'],
  criativo: ['Para criar histórias, eventos e mistérios.', 'M12 3c.600 5 3.800 8.200 9 9-5.200.800-8.400 4-9 9-.600-5-3.800-8.200-9-9 5.200-.800 8.400-4 9-9z'],
  beta: ['Para testar o servidor antes de todo mundo.', 'M9 3h6M10 3v6L5 18a2 2 0 0 0 1.800 3h10.400A2 2 0 0 0 19 18l-5-9V3M7.500 15h9']
};
function icone(tipo) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const traco = document.createElementNS(ns, 'path');
  traco.setAttribute('d', (FORMULARIOS[tipo] || FORMULARIOS.criativo)[1]);
  svg.append(traco);
  return svg;
}
function cartaoFormulario(f) {
  const situacao = {
    aberto: `${principais(f).length} perguntas`,
    pausado: 'Inscrições pausadas pela equipe',
    enviado: 'Você já enviou esta inscrição',
    preenchendo: 'Termine esta inscrição no Discord',
    aprovado: 'Você já foi aprovado',
    espera: `Você pode tentar de novo em ${data(f.retryAt)}`
  }[f.state];
  const aberto = f.state === 'aberto';
  return el('li', { class: ['cartao', f.type === 'allowlist' ? 'destaque' : '', aberto ? '' : 'fechado'].join(' ').trim() },
    el('div', { class: 'selo-form', 'data-tipo': f.type }, icone(f.type)),
    el('div', { class: 'cartao-texto' }, el('h3', {}, f.label), el('p', {}, FORMULARIOS[f.type]?.[0] || ''), el('p', { class: 'fraco' }, situacao)),
    aberto ? el('div', { class: 'cartao-acoes' }, botao(lerRascunho(f) ? 'Continuar rascunho' : 'Inscrever-se', () => preencher(f), 'primary'),
      lerRascunho(f) ? botaoExcluirRascunho(f, painel) : null) : null);
}

function cabecalho() {
  const u = conta.user;
  return el('section', { class: 'perfil', id: 'perfil' },
    el('div', { class: 'foto' }, el('img', { src: u.avatar, alt: '', width: 96, height: 96 })),
    el('div', {}, el('h1', {}, u.name), el('p', { class: 'fraco' }, '@' + u.username),
      conta.insignias?.length
        ? el('ul', { class: 'insignias', 'aria-label': 'Insígnias' }, ...conta.insignias.map(insignia))
        : el('p', { class: 'fraco' }, 'Você ainda não tem insígnias.')));
}

function painel() {
  document.getElementById('menu').hidden = false;
  document.getElementById('menu-foto').src = conta.user.avatar;
  document.getElementById('menu-nome').textContent = conta.user.name;
  document.getElementById('menu-insignias').hidden = !conta.admin;
  if (!conta.disponivel) {
    return mostrar(cabecalho(), el('h2', {}, 'Inscrições fora do ar'),
      el('p', {}, 'Não conseguimos falar com o sistema de inscrições agora. Seus rascunhos continuam salvos.'),
      el('div', { class: 'acoes' }, botao('Tentar de novo', carregar, 'primary')));
  }
  if (!conta.member) {
    return mostrar(cabecalho(), el('h2', {}, 'Entre no nosso Discord primeiro'),
      el('p', {}, 'A equipe fala com você por lá e é lá que o cargo é entregue.'),
      el('div', { class: 'acoes' }, el('a', { class: 'pill primary', href: DISCORD, target: '_blank', rel: 'noopener' }, 'Entrar no Discord'), botao('Já entrei, verificar', carregar)));
  }
  const enviadas = conta.forms.filter(f => f.application);
  mostrar(
    cabecalho(),
    el('h2', { id: 'inscricoes' }, 'Minhas inscrições'),
    enviadas.length ? el('ul', { class: 'notificacoes' }, ...enviadas.map(f => notificacao(f, f.application))) : el('p', { class: 'fraco' }, 'Você ainda não enviou nenhuma. Escolha um formulário abaixo.'),
    el('h2', { id: 'formularios' }, 'Formulários'),
    el('ul', { class: 'cartoes' }, ...conta.forms.filter(f => f.state !== 'oculto').map(cartaoFormulario))
  );
  avisar(enviadas);
}

function entrada(mensagem) {
  document.getElementById('menu').hidden = true;
  mostrar(el('section', { class: 'entrada' },
    el('h1', {}, 'Sua inscrição no Incantum começa aqui'),
    el('p', {}, 'Entre com o Discord para preencher os formulários e acompanhar o resultado.'),
    mensagem ? el('p', { class: 'erro', role: 'alert' }, mensagem) : null,
    el('a', { class: 'pill primary', href: '/conta/auth/entrar' }, 'Entrar com Discord'),
    el('p', { class: 'fraco' }, 'Usamos seu nome, foto e identificador do Discord e conferimos seus cargos no nosso servidor.')));
}

async function carregar() {
  try {
    conta = await api('eu'); painel();
    // Atalhos vindos do menu da página inicial.
    const alvo = location.hash.slice(1);
    if (alvo) {
      history.replaceState(null, '', location.pathname);
      if (alvo === 'insignias' && conta.admin) await telaInsignias();
      // Só para a equipe conferir o visual, sem precisar de uma inscrição aprovada.
      else if (alvo === 'carta' && conta.admin) previaCartas();
      else document.getElementById(alvo)?.scrollIntoView();
    }
  }
  catch (e) {
    if (e.status === 401) return entrada(new URLSearchParams(location.search).has('erro') ? 'O login não funcionou. Tente de novo.' : '');
    mostrar(el('h1', {}, 'Não foi possível abrir sua conta'), el('p', {}, e.message), el('div', { class: 'acoes' }, botao('Tentar de novo', carregar, 'primary')));
  }
}

// Efeitos da página inicial: a poeira acompanha o mouse e o cartão sob ele se inclina.
const poeira = el('div', { class: 'poeira', 'aria-hidden': 'true' }, ...Array.from({ length: 8 }, () => el('i')));
document.body.append(poeira);
if (matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
  let inclinado;
  const soltar = () => { inclinado?.classList.remove('tilt'); inclinado = null; };
  document.addEventListener('pointermove', e => {
    poeira.style.setProperty('--px', (e.clientX / innerWidth - .5).toFixed(3));
    poeira.style.setProperty('--py', (e.clientY / innerHeight - .5).toFixed(3));
    const cartao = e.target.closest?.('.cartao:not(.fechado)');
    if (cartao !== inclinado) soltar();
    if (!cartao) return;
    inclinado = cartao;
    const b = cartao.getBoundingClientRect(), max = cartao.classList.contains('destaque') ? 3 : 7;
    cartao.classList.add('tilt');
    cartao.style.setProperty('--rx', ((.5 - (e.clientY - b.top) / b.height) * max * 2).toFixed(2) + 'deg');
    cartao.style.setProperty('--ry', (((e.clientX - b.left) / b.width - .5) * max * 2).toFixed(2) + 'deg');
  });
}

// Fecha o menu ao clicar fora ou apertar Esc.
const menu = document.getElementById('menu');
document.addEventListener('click', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.open = false; });

document.getElementById('sair').addEventListener('click', async () => {
  try { await api('sair', {}); } catch { /* a sessão expira sozinha */ }
  conta = null; entrada();
});
document.querySelector('#menu nav').addEventListener('click', e => {
  document.getElementById('menu').open = false;
  if (e.target.tagName === 'A' && conta) {
    e.preventDefault();
    const alvo = e.target.hash.slice(1);
    if (alvo === 'insignias') telaInsignias(); else carregar().then(() => document.getElementById(alvo)?.scrollIntoView());
  }
});
carregar();
