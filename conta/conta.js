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

/* ---------- regras (as mesmas do bot, para avisar antes) ---------- */
const visivel = (form, r, i) => { const d = form.meta[i]?.depends; return d === undefined || d === null || r[d]?.[0] === 'Sim'; };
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
const enunciado = (form, i) => String(form.meta[i]?.label || form.questions[i]).replace(/^\d{2}\.\s*/, '').replace(/\s*\(se respondeu Sim na pergunta \d+\)/i, '');

/* ---------- campos ---------- */
function campo(form, r, i, mudou) {
  const regra = form.meta[i] || {};
  const id = 'q' + i;
  const erro = el('p', { class: 'erro', id: id + '-erro', role: 'alert', hidden: true });
  const numero = el('span', { class: 'numero', 'aria-hidden': 'true' }, String(i + 1));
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
  return caixa;
}

// Pelo CSSOM: a política de segurança da página bloqueia o atributo style.
function larguraDe(parte) { const no = el('span'); no.style.width = parte * 100 + '%'; return no; }

/* ---------- formulário em etapas ---------- */
function preencher(form) {
  const r = respostasIniciais(form);
  const etapas = [];
  for (let i = 0; i < form.questions.length; i += POR_ETAPA) etapas.push([...form.questions.keys()].slice(i, i + POR_ETAPA));
  let codigo = '';
  let alcancada = 0;

  // Trilho das etapas: mostra onde a pessoa está e deixa voltar ao que já preencheu.
  function folha(atual, ...conteudo) {
    alcancada = Math.max(alcancada, atual);
    const itens = [...etapas.map((e, i) => [`Perguntas ${e[0] + 1} a ${e.at(-1) + 1}`, () => etapa(i)]), ['Releitura', releitura]];
    return el('div', { class: 'folha' },
      el('aside', {},
        el('div', { class: 'selo-form', 'data-tipo': form.type }, icone(form.type)),
        el('h1', {}, form.label),
        el('p', { class: 'fraco' }, 'Seu rascunho fica salvo neste aparelho.'),
        el('div', { class: 'barra', role: 'progressbar', 'aria-label': 'Andamento', 'aria-valuemin': 1, 'aria-valuemax': itens.length, 'aria-valuenow': atual + 1 },
          larguraDe((atual + 1) / itens.length)),
        el('ol', { class: 'etapas' }, ...itens.map(([nome, ir], i) => el('li', {},
          el('button', { type: 'button', class: i === atual ? 'atual' : i < alcancada ? 'feita' : '', disabled: i > alcancada, 'aria-current': i === atual ? 'step' : undefined, onclick: ir }, nome))))),
      el('section', { class: 'papel' }, ...conteudo));
  }

  function etapa(n, voltarPara) {
    const corpo = el('div');
    const desenhar = () => corpo.replaceChildren(...etapas[n].filter(i => visivel(form, r, i)).map(i => campo(form, r, i, refazer => {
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
      el('p', { class: 'fraco' }, `Etapa ${n + 1} de ${etapas.length}, perguntas ${etapas[n][0] + 1} a ${etapas[n].at(-1) + 1} de ${form.questions.length}`),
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
    if (pendente !== undefined) return etapa(Math.floor(pendente / POR_ETAPA));
    const erro = el('p', { class: 'erro', role: 'alert', hidden: true });
    const campoCodigo = el('input', { type: 'text', id: 'codigo', maxlength: 32, autocomplete: 'off', oninput: e => { codigo = e.target.value.trim(); } });
    campoCodigo.value = codigo;
    const enviar = botao('Enviar inscrição', async () => {
      enviar.disabled = true; enviar.textContent = 'Enviando…'; erro.hidden = true;
      try {
        const respostas = r.map((v, i) => (!visivel(form, r, i) ? '' : v));
        const { protocol } = await api('enviar', { type: form.type, version: form.version, answers: respostas, ...(codigo ? { code: codigo } : {}) });
        apagarRascunho(form);
        mostrar(el('h1', {}, 'Inscrição enviada'), el('p', { class: 'protocolo' }, protocol),
          el('p', {}, 'Guarde esse protocolo. A equipe vai analisar e o resultado aparece no seu perfil; o bot também avisa no Discord.'),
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
        el('div', { class: 'grupo-topo' }, el('h3', {}, `Perguntas ${e[0] + 1} a ${e.at(-1) + 1}`), botao('Editar', () => etapa(n, true))),
        el('dl', { class: 'releitura' }, ...e.filter(i => visivel(form, r, i)).flatMap(i => [
          el('dt', {}, `${i + 1}. ${enunciado(form, i)}`),
          el('dd', {}, (Array.isArray(r[i]) ? r[i].join(', ') : r[i].trim()) || 'Sem resposta')
        ])))),
      form.type === 'allowlist' ? el('div', { class: 'campo' }, el('label', { class: 'pergunta', for: 'codigo' }, 'Código preferencial (opcional)'), campoCodigo) : null,
      erro,
      el('div', { class: 'acoes fixa' }, botao('Voltar', () => etapa(etapas.length - 1)), enviar)
    ));
  }

  etapa(0);
}

/* ---------- perfil ---------- */
const PASSOS = { pending: 1, interview: 2, interviewed: 3, approved: 3, rejected: 3, redo: 3 };
function trilha(a) {
  if (!(a.status in PASSOS)) return null;
  const final = { approved: 'Aprovada', rejected: 'Reprovada', redo: 'Refazer' }[a.status];
  const atual = PASSOS[a.status];
  const classe = { approved: 'aprovada', rejected: 'reprovada', redo: 'refazer' }[a.status] || '';
  return el('ol', { class: 'trilha ' + classe }, ...['Enviada', 'Em análise', 'Entrevista', final || 'Decisão'].map((t, i) =>
    el('li', { class: [i <= atual ? 'feito' : '', i === atual ? 'atual' : ''].join(' ').trim(), 'aria-current': i === atual ? 'step' : undefined }, t)));
}
const data = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function linhaInscricao(f) {
  const a = f.application;
  return el('li', { class: 'linha' },
    el('div', {}, el('h3', {}, f.label), el('p', { class: 'fraco' }, f.state === 'preenchendo' ? `${a.protocol}, ${a.statusLabel}` : `${a.protocol}, ${a.statusLabel.toLowerCase()}, enviada em ${data(a.sentAt)}`)),
    a.status === 'redo' && f.state === 'aberto' ? botao('Refazer', () => preencher(f), 'primary') : el('span'),
    trilha(a),
    a.note ? el('p', { class: 'nota' }, a.note) : null);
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
    aberto: `${f.questions.length} perguntas`,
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
    aberto ? botao(lerRascunho(f) ? 'Continuar rascunho' : 'Inscrever-se', () => preencher(f), 'primary') : null);
}

function cabecalho() {
  const u = conta.user;
  return el('section', { class: 'perfil', id: 'perfil' },
    el('div', { class: 'foto' }, el('img', { src: u.avatar, alt: '', width: 96, height: 96 })),
    el('div', {}, el('h1', {}, u.name), el('p', { class: 'fraco' }, '@' + u.username),
      el('p', { class: 'insignias' }, el('i'), el('i'), el('i'), 'Insígnias em breve')));
}

function painel() {
  document.getElementById('menu').hidden = false;
  document.getElementById('menu-foto').src = conta.user.avatar;
  document.getElementById('menu-nome').textContent = conta.user.name;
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
    enviadas.length ? el('ul', { class: 'lista' }, ...enviadas.map(linhaInscricao)) : el('p', { class: 'fraco' }, 'Você ainda não enviou nenhuma. Escolha um formulário abaixo.'),
    el('h2', {}, 'Formulários'),
    el('ul', { class: 'cartoes' }, ...conta.forms.filter(f => f.state !== 'oculto').map(cartaoFormulario))
  );
}

function entrada(mensagem) {
  document.getElementById('menu').hidden = true;
  mostrar(el('section', { class: 'entrada' },
    el('h1', {}, 'Sua inscrição no Incantum começa aqui'),
    el('p', {}, 'Entre com o Discord para preencher os formulários e acompanhar o resultado.'),
    mensagem ? el('p', { class: 'erro', role: 'alert' }, mensagem) : null,
    el('a', { class: 'pill primary', href: '/conta/auth/entrar' }, 'Entrar com Discord'),
    el('p', { class: 'fraco' }, 'Usamos só seu nome, foto e identificador do Discord.')));
}

async function carregar() {
  try { conta = await api('eu'); painel(); }
  catch (e) {
    if (e.status === 401) return entrada(new URLSearchParams(location.search).has('erro') ? 'O login não funcionou. Tente de novo.' : '');
    mostrar(el('h1', {}, 'Não foi possível abrir sua conta'), el('p', {}, e.message), el('div', { class: 'acoes' }, botao('Tentar de novo', carregar, 'primary')));
  }
}

document.getElementById('sair').addEventListener('click', async () => {
  try { await api('sair', {}); } catch { /* a sessão expira sozinha */ }
  conta = null; entrada();
});
document.querySelector('#menu nav').addEventListener('click', e => {
  document.getElementById('menu').open = false;
  if (e.target.tagName === 'A' && conta) { e.preventDefault(); const alvo = e.target.hash.slice(1); carregar().then(() => document.getElementById(alvo)?.scrollIntoView()); }
});
carregar();
