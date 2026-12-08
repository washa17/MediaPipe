
/* ════════════════════════════════════════════════════
   BLOCO 1 — CONFIGURAÇÕES
   Altere apenas esta seção para adaptar ao ambiente.
   ════════════════════════════════════════════════════ */

// ── Mesas ─────────────────────────────────────────────────────────
const MESAS_CFG = {
  1: { nome:'Mesa 1', cor:'214,72,72',  label:'Vermelho', varCss:'--mc:214,72,72' },
  2: { nome:'Mesa 2', cor:'76,178,110', label:'Verde',    varCss:'--mc:76,178,110' },
  3: { nome:'Mesa 3', cor:'90,140,224', label:'Azul',     varCss:'--mc:90,140,224' },
};

/* ════════════════════════════════════════════════════
   BLOCO 2 — ESTADO
   ════════════════════════════════════════════════════ */

const dados = {
  1: { pedidos: [], pago: false },
  2: { pedidos: [], pago: false },
  3: { pedidos: [], pago: false },
};

let mesaSelecionada  = null;
let faturamentoTotal = 0;
let contasFechadas   = 0;
let pedidosTotal     = 0;
let mesaParaFechar   = null;

const connBadge = document.getElementById('connBadge');

/* ════════════════════════════════════════════════════
   BLOCO 3 — TRANSPORTE (MQTT — config em js/config-broker.js)

   Mesmo broker e biblioteca usados em cardapio.html e cozinha.html.
   ════════════════════════════════════════════════════ */

// client_id único por aba/dispositivo — evita que duas abas do caixa
// abertas ao mesmo tempo derrubem uma a outra (o broker só aceita 1
// conexão por client_id).
const client = criarClienteMqtt('caixa');

// ── Tópicos que o CAIXA assina (mensagens que ele recebe) ─────────
// baseado na Tabela de Assinaturas do documento, linha "Caixa"
// (TOPICOS.CARDAPIO_CAIXA_PEDIDO). O tópico de cancelamento não está
// listado explicitamente para o Caixa no doc, mas é assinado aqui
// também — sem ele, o caixa nunca saberia de um pedido cancelado
// depois de enviado e poderia cobrar por um item que o cliente (ou
// a cozinha) já cancelou.
const TOPICOS_ASSINADOS = [
  TOPICOS.CARDAPIO_CAIXA_PEDIDO,
  TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO,
  TOPICOS.SISTEMA_CONFIG_BROKER,
];

// Dispara quando a conexão cai sozinha (wifi falhou, broker caiu, etc).
// O Paho não reconecta automático, então fazemos isso manualmente.
client.onConnectionLost = (resposta) => {
  brokerMarcarOffline();
  connBadge.className = 'ws-badge offline';
  connBadge.textContent = 'mqtt: offline · ' + brokerNomeAtual();
  log('MQTT desconectado: ' + resposta.errorMessage, 'erro');
  timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs); // tenta de novo (ver config-broker.js)
};

// Dispara toda vez que uma mensagem chega em qualquer tópico assinado
client.onMessageArrived = (mensagem) => {
  if (mensagem.destinationName === TOPICOS.SISTEMA_CONFIG_BROKER) {
    try { brokerAplicarTrocaRecebida(JSON.parse(mensagem.payloadString).broker, mensagem.retained); }
    catch (err) { console.warn('Configuração MQTT de broker inválida:', mensagem.payloadString); }
    return;
  }
  let data;
  try {
    data = JSON.parse(mensagem.payloadString);
  } catch (err) {
    console.warn('payload MQTT inválido:', mensagem.payloadString);
    return;
  }

  const topico = mensagem.destinationName;

  // Roteamento por tópico → chama a função de negócio certa.
  // Essas funções já existem prontas no BLOCO 4 (RECEBER MENSAGENS);
  // aqui só conectamos os fios.
  if (topico === TOPICOS.CARDAPIO_CAIXA_PEDIDO) {
    receberPedido(data); // { mesa, id, itens, itens_str, total }
  }
  else if (topico === TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO) {
    receberCancelamento(data); // { mesa, id, motivo }
  }
};

// Conecta ao broker. onSuccess só dispara depois que a conexão
// realmente foi aceita pelo servidor.
function conectar() {
  connBadge.className = 'ws-badge tentando';
  connBadge.textContent = 'mqtt: conectando · ' + brokerNomeAtual();
  client.connect(opcoesConexao({
    onSuccess: () => {
      brokerMarcarOnline();
      connBadge.className = 'ws-badge online';
      connBadge.textContent = 'mqtt: online · ' + brokerNomeAtual();
      log('broker MQTT conectado', 'ok');

      // assina cada tópico da lista acima
      TOPICOS_ASSINADOS.forEach(t => client.subscribe(t));
    },
    onFailure: (err) => {
      connBadge.className = 'ws-badge offline';
      connBadge.textContent = 'mqtt: falha · ' + brokerNomeAtual();
      log('falha ao conectar MQTT: ' + err.errorMessage, 'erro');
      timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs);
    },
  }));
}
conectar();

// ── Função de publicação ───────────────────────────────────────────
// O caixa só publica em 1 situação: ao fechar uma mesa (ver
// confirmarFechamento() no BLOCO 8), avisando o cardápio que a mesa
// foi paga e pode ser liberada para o próximo cliente.
function publicar(obj) {
  if (!client.isConnected()) {
    log('MQTT não conectado — mensagem não enviada', 'erro');
    return false;
  }

  let topico;
  if (obj.tipo === 'mesa_liberada') {
    topico = TOPICOS.CAIXA_CARDAPIO_MESA_LIBERADA; // { mesa }
  }
  else {
    log('tipo de mensagem sem tópico mapeado: ' + obj.tipo, 'erro');
    return false;
  }

  client.send(topico, JSON.stringify(obj));
  return true;
}

/* ════════════════════════════════════════════════════
   BLOCO 4 — RECEBER MENSAGENS
   ════════════════════════════════════════════════════ */

function receberPedido(data) {
  const m = data.mesa;
  if (!dados[m]) return;
  if (data.id && dados[m].pedidos.some(x => x.id === data.id)) return; // reentrega QoS 1

  const pedido = {
    id:     data.id || Date.now(),
    itens:  data.itens  || [],
    str:    data.itens_str || '—',
    total:  data.total || 0,
    status: 'pendente',
    ts:     data.ts || Date.now(),
  };

  dados[m].pedidos.push(pedido);
  pedidosTotal++;
  renderMesasTabs();
  if (mesaSelecionada === m) { renderMesa(m); renderConta(m); }
  atualizarMetricas();
  toast(`Novo pedido — ${MESAS_CFG[m].nome}`, 'ok');
  log(`pedido #${pedido.id} — ${MESAS_CFG[m].nome} — ${fmtBRL(pedido.total)}`, 'ok');
}

// As duas funções abaixo (receberConfirmacao, receberEntrega) não são
// chamadas por nenhum tópico MQTT no momento — a Tabela de Assinaturas
// do doc não lista 'pedido_confirmado'/'mesa_errada'/'entrega_concluida'
// como algo que o Caixa recebe (isso é responsabilidade da Cozinha e do
// Cardápio). Ficam prontas aqui caso você decida futuramente que o
// caixa também precisa refletir esse status na tela.
function receberConfirmacao(data) {
  const m = data.mesa;
  if (data.tipo === 'pedido_confirmado') {
    const p = dados[m]?.pedidos.slice().reverse().find(x => x.status === 'pendente');
    if (p) p.status = 'confirmado';
    if (mesaSelecionada === m) renderMesa(m);
    log(`cliente confirmou — ${MESAS_CFG[m]?.nome}`, 'ok');
  } else if (data.tipo === 'mesa_errada') {
    toast(`Mesa errada — ${MESAS_CFG[m]?.nome}`, 'aviso');
    log(`mesa errada — ${MESAS_CFG[m]?.nome}`, 'aviso');
  }
}

function receberEntrega(data) {
  const m = data.mesa;
  if (!dados[m]) return;
  const p = dados[m].pedidos.find(x => x.status !== 'entregue');
  if (p) p.status = 'entregue';
  if (mesaSelecionada === m) renderMesa(m);
  log(`entregue — ${MESAS_CFG[m]?.nome}`, 'ok');
}

function receberCancelamento(data) {
  const m = data.mesa;
  if (!dados[m]) return;
  const antes = dados[m].pedidos.length;
  dados[m].pedidos = dados[m].pedidos.filter(p => p.id !== data.id);
  if (dados[m].pedidos.length !== antes) pedidosTotal--;
  renderMesasTabs();
  if (mesaSelecionada === m) { renderMesa(m); renderConta(m); }
  atualizarMetricas();
  const origem = data.motivo === 'cozinha' ? 'pela cozinha' : 'pelo cliente';
  toast(`Pedido cancelado — ${MESAS_CFG[m]?.nome}`, 'aviso');
  log(`pedido #${data.id} cancelado ${origem} — ${MESAS_CFG[m]?.nome}`, 'aviso');
}

/* ════════════════════════════════════════════════════
   BLOCO 5 — RENDER MESAS (coluna 1)
   ════════════════════════════════════════════════════ */

function renderMesasTabs() {
  const container = document.getElementById('mesasTabs');
  container.innerHTML = Object.entries(MESAS_CFG).map(([n, cfg]) => {
    const d     = dados[n];
    const total = d.pedidos.reduce((s, p) => s + p.total, 0);
    const qtd   = d.pedidos.length;
    const ativa = mesaSelecionada == n ? ' ativa' : '';
    const paga  = d.pago ? ' paga' : '';
    return `
      <div class="mesa-tab${ativa}${paga}" style="${cfg.varCss}" onclick="selecionarMesa(${n})">
        <div class="mt-header">
          <span class="mt-nome">${cfg.nome}</span>
          <div class="mt-dot"></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="mt-total">${fmtBRL(total)}</span>
          <span class="mt-status">${d.pago ? '✓ pago' : qtd + ' pedido' + (qtd!==1?'s':'')}</span>
        </div>
      </div>`;
  }).join('');

  document.getElementById('mAberto').textContent =
    Object.values(dados).filter(d => !d.pago && d.pedidos.length > 0).length;
}

/* ════════════════════════════════════════════════════
   BLOCO 6 — RENDER PEDIDOS (coluna 2)
   ════════════════════════════════════════════════════ */

function selecionarMesa(n) {
  mesaSelecionada = n;
  renderMesasTabs();
  renderMesa(n);
  renderConta(n);
}

function renderMesa(n) {
  const cfg = MESAS_CFG[n];
  const d   = dados[n];

  const nomeEl = document.getElementById('mesaNomeGrande');
  nomeEl.textContent = cfg.nome + ' · ' + cfg.label;
  nomeEl.style.color = `rgb(${cfg.cor})`;
  document.getElementById('mesaStatusTxt').textContent = d.pago ? '✓ conta fechada' : d.pedidos.length + ' pedido(s) no total';

  const lista = document.getElementById('pedidosLista');
  if (!d.pedidos.length) {
    lista.innerHTML = `<div class="vazio-msg">sem pedidos</div>`;
    return;
  }

  lista.innerHTML = d.pedidos.map(p => {
    const hora    = new Date(p.ts).toLocaleTimeString('pt-BR', {hour12:false});
    const stClass = p.status === 'entregue' ? 'entregue' : p.status === 'confirmado' ? 'confirmado' : 'pendente';
    const stLabel = p.status === 'entregue' ? '✓ entregue' : p.status === 'confirmado' ? '✓ confirmado' : '⏳ pendente';

    let itensHtml = '';
    if (p.itens && p.itens.length && typeof p.itens[0] === 'object') {
      itensHtml = p.itens.map(it =>
        `<div class="pc-item-row">
          <span class="pc-item-em">${it.em || '·'}</span>
          <span class="pc-item-nm">${it.nome}</span>
          <span class="pc-item-var">${it.var || ''}</span>
          <span class="pc-item-val">${it.qtd > 1 ? 'x'+it.qtd+' · ' : ''}${fmtBRL(it.subtotal || 0)}</span>
        </div>`
      ).join('');
    } else {
      itensHtml = `<div class="pc-item-row"><span class="pc-item-nm">${p.str}</span></div>`;
    }

    return `
      <div class="pedido-card${p.status==='entregue'?' entregue':''}">
        <div class="pc-header">
          <span class="pc-id">#${String(p.id).slice(-4).padStart(4,'0')}</span>
          <span class="pc-hora">${hora}</span>
          <span class="pc-st ${stClass}">${stLabel}</span>
        </div>
        <div class="pc-itens">${itensHtml}</div>
        <div class="pc-footer">
          <span class="pc-total-label">subtotal</span>
          <span class="pc-total-val">${fmtBRL(p.total)}</span>
        </div>
      </div>`;
  }).join('');
}

/* ════════════════════════════════════════════════════
   BLOCO 7 — RENDER CONTA (coluna 3)
   ════════════════════════════════════════════════════ */

function renderConta(n) {
  const d    = dados[n];
  const wrap = document.getElementById('contaWrap');
  const totRow = document.getElementById('contaTotal');
  const btnF   = document.getElementById('btnFechar');

  const agregado = {};
  d.pedidos.forEach(p => {
    (p.itens || []).forEach(it => {
      if (typeof it !== 'object') return;
      const k = it.nome + '|' + (it.var || '');
      if (!agregado[k]) agregado[k] = { ...it, qtd:0, subtotal:0 };
      agregado[k].qtd      += it.qtd;
      agregado[k].subtotal += it.subtotal || (it.preco * it.qtd);
    });
  });

  const total = d.pedidos.reduce((s, p) => s + p.total, 0);

  if (!d.pedidos.length) {
    wrap.innerHTML = `
      <div class="conta-vazia">
        <div class="conta-vazia-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 3h12v17l-3-2-3 2-3-2-3 2V3z"/>
            <path d="M9 8h6M9 12h6"/>
          </svg>
        </div>
        <div class="conta-vazia-txt">conta vazia</div>
      </div>`;
    totRow.style.display = 'none';
    btnF.disabled = true;
    return;
  }

  if (Object.keys(agregado).length) {
    wrap.innerHTML = Object.values(agregado).map(it =>
      `<div class="conta-item">
        <span class="conta-em">${it.em || '·'}</span>
        <div style="flex:1">
          <div class="conta-nome">${it.nome}</div>
          <div class="conta-var">${it.var || ''}</div>
        </div>
        <span class="conta-qtd">× ${it.qtd}</span>
        <span class="conta-sub">${fmtBRL(it.subtotal)}</span>
      </div>`
    ).join('');
  } else {
    wrap.innerHTML = d.pedidos.map(p =>
      `<div class="conta-item"><div style="flex:1"><div class="conta-nome">${p.str}</div></div><span class="conta-sub">${fmtBRL(p.total)}</span></div>`
    ).join('');
  }

  totRow.style.display = 'flex';
  document.getElementById('ctVal').textContent = fmtBRL(total);
  btnF.disabled = d.pago || total === 0;
}

/* ════════════════════════════════════════════════════
   BLOCO 8 — FECHAR CONTA
   ════════════════════════════════════════════════════ */

function abrirFechamento() {
  if (!mesaSelecionada) return;
  const n   = mesaSelecionada;
  const cfg = MESAS_CFG[n];
  const tot = dados[n].pedidos.reduce((s, p) => s + p.total, 0);
  mesaParaFechar = n;
  document.getElementById('ovMesa').textContent  = cfg.nome + ' · ' + cfg.label;
  document.getElementById('ovTotal').textContent = fmtBRL(tot);
  document.getElementById('ovFechar').classList.add('show');
}

function cancelarFechamento() {
  document.getElementById('ovFechar').classList.remove('show');
  mesaParaFechar = null;
}

function confirmarFechamento() {
  if (!mesaParaFechar) return;
  const n   = mesaParaFechar;
  const tot = dados[n].pedidos.reduce((s, p) => s + p.total, 0);
  faturamentoTotal += tot;
  contasFechadas++;
  document.getElementById('ovFechar').classList.remove('show');
  mesaParaFechar = null;
  toast(`${MESAS_CFG[n].nome} — ${fmtBRL(tot)} recebido`, 'ok');
  log(`mesa fechada (pago) — ${MESAS_CFG[n].nome} — ${fmtBRL(tot)}`, 'ok');
  publicar({ tipo: 'mesa_liberada', mesa: n });

  // libera a mesa para o próximo cliente
  dados[n].pedidos = [];
  dados[n].pago    = false;
  atualizarMetricas();
  renderMesasTabs();
  if (mesaSelecionada === n) { renderMesa(n); renderConta(n); }
}

/* ════════════════════════════════════════════════════
   BLOCO 9 — UTILITÁRIOS
   ════════════════════════════════════════════════════ */

function atualizarMetricas() {
  document.getElementById('mPedidos').textContent     = pedidosTotal;
  document.getElementById('mFaturamento').textContent = fmtBRL(faturamentoTotal);
  document.getElementById('mPagos').textContent       = contasFechadas;
}

function fmtBRL(v) { return 'R$ ' + (v || 0).toFixed(2).replace('.', ','); }

function log(msg, tipo = 'info') {
  const area = document.getElementById('logArea');
  const hora = new Date().toLocaleTimeString('pt-BR', {hour12:false});
  const el   = document.createElement('div');
  el.className = `log-linha ${tipo}`;
  el.innerHTML = `<span class="log-hora">${hora}</span><span class="log-msg">${msg}</span>`;
  area.insertBefore(el, area.firstChild);
  while (area.children.length > 80) area.removeChild(area.lastChild);
}

function toast(msg, tipo = 'info') {
  const el = document.createElement('div');
  el.className  = `toast ${tipo}`;
  el.textContent = msg;
  document.getElementById('toastWrap').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function atualizarRelogio() {
  document.getElementById('relogio').textContent =
    new Date().toLocaleTimeString('pt-BR', {hour12:false});
}

/* ════════════════════════════════════════════════════
   BLOCO 10 — INICIALIZAÇÃO
   ════════════════════════════════════════════════════ */

setInterval(atualizarRelogio, 1000);
atualizarRelogio();
renderMesasTabs();
