/* ════════════════════════════════════════════════════════════════
   ServeBot — Cozinha (cozinha.js)
   Lógica das 2 telas de staff: fila de pedidos + controles do robô.

   ESTRUTURA DO ARQUIVO (blocos, na ordem em que aparecem):
     BLOCO 1  CONFIGURAÇÕES        → constantes de mesas, textos de status
     BLOCO 2  ESTADO               → variáveis mutáveis (pedidos, contadores...)
     BLOCO 3  TRANSPORTE           → placeholder MQTT (implementar manualmente)
     BLOCO 4  NAVEGAÇÃO ENTRE TELAS→ troca pedidos ↔ controles
     BLOCO 5  PROCESSAR MENSAGENS  → roteamento por data.tipo (entrada de fora)
     BLOCO 6  ATUALIZAÇÃO DA UI    → status do robô, métricas, barra de progresso
     BLOCO 7  GESTÃO DE PEDIDOS    → renderizar fila, despachar, cancelar, excluir
     BLOCO 8  COMANDOS MANUAIS     → chamar robô, forçar modo, parada
     BLOCO 9  UTILITÁRIOS DE UI    → toast, log, relógio

   Mensagens que chegam de fora (cardápio/robô) devem entrar pelo callback
   de mensagem do MQTT que você criar no BLOCO 3, chamando processarMensagem()
   no BLOCO 5. A publicação sai de dentro de wsEnviar (BLOCO 2/3).
   ════════════════════════════════════════════════════════════════ */

// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 1 — CONFIGURAÇÕES                                    ║
// ╚═════════════════════════════════════════════════════════════╝

// TODO: tópicos MQTT — ver spec de 17 tópicos (padrão origem/destino/tipo/ação)
// definida no documento de arquitetura MQTT do projeto.

// ── Mesas ─────────────────────────────────────────────────────────
// Eram fixos (só restaurante). Agora preenchidos dinamicamente a
// partir de SISTEMAS[sistemaAtivo] via inicializarSistema() no
// BLOCO 9 — ver também cardapio.js, que segue o mesmo padrão.
let MESAS = {};
let MESA_COR = {};
let MESA_COR_NOME = {};
let TERMOS = {};

// ── Cores dos modos — sincronizadas com display_v3 ───────────────
// Tons ajustados (mais escuros/dessaturados) para legibilidade
// sobre o fundo claro da cozinha; a semântica de cada modo é a
// mesma do display_v3, só a luminosidade muda.
const MODO_CORES = {
  navegando:   '40, 90, 200',
  retornando:  '200, 110, 20',
  aguardando:  '130, 60, 190',
  surpreso:    '30, 150, 165',
  feliz:       '184, 134, 59',
  obstaculo:   '190, 60, 60',
  erro:        '60, 140, 70',
  dormindo:    '90, 170, 210',
  interagindo: '190, 50, 110',
  limpeza:     '80, 160, 200',
  triste:      '90, 100, 150',
  comemorando: '184, 134, 59',
};

// ── Descrições dos modos ──────────────────────────────────────────
// Função (não objeto fixo) porque o texto depende da terminologia
// do sistema ativo (TERMOS.destino, TERMOS.origem, TERMOS.quemSolicita).
// "limpeza", "triste" e "comemorando" são estados do minigame/selfie
// do display do robô — mantidos com texto neutro nos 3 sistemas.
function modoDesc() {
  const dest = TERMOS.destino ? TERMOS.destino.toLowerCase() : 'destino';
  const orig = TERMOS.origem ? TERMOS.origem.toLowerCase() : 'origem';
  const quem = TERMOS.quemSolicita ? TERMOS.quemSolicita.toLowerCase() : 'solicitante';
  return {
    navegando:   `em rota para ${dest === 'mesa' ? 'a' : 'o(a)'} ${dest}`,
    retornando:  `voltando para ${orig === 'cozinha' ? 'a' : 'o(a)'} ${orig}`,
    aguardando:  `aguardando confirmação do(a) ${quem}`,
    surpreso:    'nova solicitação recebida',
    feliz:       `solicitação confirmada pelo(a) ${quem}`,
    obstaculo:   'obstáculo detectado na rota',
    erro:        'erro — intervenção necessária',
    dormindo:    'aguardando solicitações',
    interagindo: `interagindo no(a) ${dest}`,
    limpeza:     'recolhendo itens',
    triste:      'jogador ganhou o jogo',
    comemorando: 'robô ganhou o jogo!',
  };
}

// ── inicialização dinâmica por sistema ────────────────────────────
// Preenche MESAS/MESA_COR/MESA_COR_NOME/TERMOS a partir de
// SISTEMAS[id] (sistemas-config.js). Chamada em onPronto()/onMudou()
// no BLOCO 9, assim que o sistema-runtime.js resolve qual sistema
// está ativo.
function aplicarTemaCorCozinha(sistemaId) {
  const link = document.getElementById('linkTema');
  if (link) link.href = 'css/tema-' + sistemaId + '.css';
  const linkId = document.getElementById('linkIdentidade');
  if (linkId) linkId.href = 'css/cozinha-' + sistemaId + '.css';
  inserirHazardCozinha(sistemaId);
}

// faixa "hazard stripe" logo abaixo do header — assinatura visual
// exclusiva da fábrica, mesmo padrão usado em cardapio.js
// (inserirHazard). Inserida/removida via JS porque não existe em
// nenhum outro sistema.
function inserirHazardCozinha(sistemaId) {
  const header = document.querySelector('header');
  if (!header) return;
  const existente = header.nextElementSibling;
  if (existente && existente.classList.contains('hazard-cozinha')) existente.remove();
  if (sistemaId === 'fabrica') {
    header.insertAdjacentHTML('afterend', '<div class="hazard-cozinha"></div>');
  }
}

function inicializarSistemaCozinha(sistemaId, dadosSistema) {
  aplicarTemaCorCozinha(sistemaId);
  MESAS = {};
  MESA_COR = {};
  MESA_COR_NOME = {};
  Object.keys(dadosSistema.destinos).forEach(k => {
    const d = dadosSistema.destinos[k];
    MESAS[k] = d.nome + ' · ' + d.corNome.charAt(0).toUpperCase() + d.corNome.slice(1);
    MESA_COR[k] = d.corRgb;
    MESA_COR_NOME[k] = d.corNome;
  });
  TERMOS = dadosSistema.termos;

  // textos fixos da UI que dependem de terminologia
  const el = id => document.getElementById(id);
  if (el('filaTitulo'))   el('filaTitulo').textContent = dadosSistema.termos.filaLabel;
  if (el('painelNome'))   el('painelNome').textContent = dadosSistema.termos.painelLabel;
  if (el('formMesaLabel')) el('formMesaLabel').textContent = dadosSistema.termos.destino.toLowerCase() + ' destino';
}


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 2 — ESTADO                                           ║
// ╚═════════════════════════════════════════════════════════════╝

let modoAtual = 'dormindo';
let mesaAtual = 0;
// Estado real de disponibilidade do robô, vindo de
// robo/cozinha/info/status { status: 'livre' | 'ocupado' } — retain=true,
// então ao conectar a cozinha herda o último valor publicado.
// Isto é diferente de modoAtual (que é a animação/emoção do robô).
let robotStatus = null; // null = ainda não recebemos nenhum status
let pedidos   = [];
let entregues = 0;
let proximoId = 1;
let telaAtiva = 'pedidos';

// Função de envio — implementar dentro dela a publicação MQTT (ver BLOCO 3)
let wsEnviar = () => { log('sem conexão — comando não enviado', 'erro'); return false; };

const wsBadge = document.getElementById('wsBadge');


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 3 — TRANSPORTE (MQTT — config em js/config-broker.js) ║
// ╚═════════════════════════════════════════════════════════════╝

const client = criarClienteMqtt('cozinha');

// ── Tópicos que a COZINHA assina ──────────────────────────────────
// baseado na Tabela de Assinaturas do documento, linha "Cozinha"
const TOPICOS_ASSINADOS = [
  TOPICOS.CARDAPIO_COZINHA_PEDIDO,
  TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO,
  TOPICOS.ROBO_COZINHA_STATUS,
  TOPICOS.ROBO_COZINHA_ENTREGUE,
  TOPICOS.ROBO_COZINHA_MESA_ERRADA,
  TOPICOS.ROBO_COZINHA_OBSTACULO,
  TOPICOS.ROBO_COZINHA_ERRO,
];

client.onConnectionLost = (resposta) => {
  brokerMarcarOffline();
  wsBadge.className = 'ws-badge offline';
  wsBadge.textContent = 'mqtt: offline · ' + brokerNomeAtual();
  robotStatus = null;
  atualizarStatusDisp(null);
  log('conexão perdida — reconectando', 'aviso');
  timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs);
};

client.onMessageArrived = (mensagem) => {
  let data;
  try {
    data = JSON.parse(mensagem.payloadString);
  } catch (err) {
    console.warn('payload MQTT inválido:', mensagem.payloadString);
    return;
  }

  const topico = mensagem.destinationName;

  // Cada tópico chega "cru" (sem o campo "tipo" que processarMensagem()
  // espera). Aqui a gente monta esse campo antes de rotear, pra não
  // precisar mexer em processarMensagem() — ela já sabe lidar com
  // cada um desses "tipo" desde antes do MQTT existir.
  if (topico === TOPICOS.CARDAPIO_COZINHA_PEDIDO) {
    processarMensagem({ ...data, tipo: 'novo_pedido' });
  }
  else if (topico === TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO) {
    processarMensagem({ ...data, tipo: 'pedido_cancelado' });
  }
  else if (topico === TOPICOS.ROBO_COZINHA_STATUS) {
    // Bug corrigido: antes só repassava data.status, descartando
    // data.estado (modo do display), data.mesa, data.pedidos e
    // data.clientes — por isso forçar modo pela cozinha nunca via a
    // confirmação de volta do display (o campo se perdia aqui).
    processarMensagem({ ...data, tipo: 'status' });
  }
  else if (topico === TOPICOS.ROBO_COZINHA_ENTREGUE) {
    processarMensagem({ ...data, tipo: 'entrega_concluida' });
  }
  else if (topico === TOPICOS.ROBO_COZINHA_MESA_ERRADA) {
    processarMensagem({ ...data, tipo: 'mesa_errada' });
  }
  else if (topico === TOPICOS.ROBO_COZINHA_OBSTACULO) {
    processarMensagem({ ...data, tipo: 'obstaculo' });
  }
  else if (topico === TOPICOS.ROBO_COZINHA_ERRO) {
    processarMensagem({ ...data, tipo: 'erro' });
  }
};

function conectar() {
  wsBadge.className = 'ws-badge tentando';
  wsBadge.textContent = 'mqtt: conectando · ' + brokerNomeAtual();
  client.connect(opcoesConexao({
    onSuccess: () => {
      brokerMarcarOnline();
      wsBadge.className = 'ws-badge online';
      wsBadge.textContent = 'mqtt: online · ' + brokerNomeAtual();
      log('broker MQTT conectado', 'ok');
      TOPICOS_ASSINADOS.forEach(t => client.subscribe(t));
    },
    onFailure: (err) => {
      wsBadge.className = 'ws-badge offline';
      wsBadge.textContent = 'mqtt: falha · ' + brokerNomeAtual();
      log('falha ao conectar: ' + err.errorMessage, 'erro');
      timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs);
    },
  }));
}
conectar();

// ── Função de publicação ───────────────────────────────────────────
// Substitui o antigo wsEnviar() declarado no BLOCO 2. A cozinha
// publica só 2 tipos de comando: despachar o robô e emergência.
wsEnviar = function(obj) {
  if (!client.isConnected()) {
    log('sem conexão MQTT — comando não enviado', 'erro');
    return false;
  }

  let topico;
  let payload = obj;

  // 'ir_mesa' era o tipo antigo (pré-MQTT) usado pelo botão "enviar
  // robô" da fila de pedidos. Ele nunca tinha um tópico mapeado aqui,
  // então caía no else abaixo e a mensagem nunca saía. Traduzimos
  // para o payload real que o ESP32 espera: { mesa, cor }.
  if (obj.tipo === 'ir_mesa' || obj.tipo === 'despachar') {
    topico = TOPICOS.COZINHA_ROBO_DESPACHAR;
    payload = { mesa: obj.mesa, cor: MESA_COR_NOME[obj.mesa] || 'vermelho' };
  }
  else if (obj.tipo === 'emergencia' || obj.tipo === 'parar') {
    topico = TOPICOS.COZINHA_ROBO_EMERGENCIA;
    payload = { acao: 'parar' };
  }
  else if (obj.tipo === 'pedido_cancelado') {
    // Cancelamento iniciado pela cozinha. O doc MQTT define
    // TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO como o tópico de
    // cancelamento (origem cardápio → cozinha+ESP32), mas ele serve
    // igualmente para a cozinha avisar o ESP32 quando ELA cancela
    // (o ESP32 assina esse mesmo tópico — ver tabela de assinaturas).
    topico = TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO;
    payload = { mesa: obj.mesa, id: obj.id, motivo: obj.motivo || 'cozinha' };
  }
  else if (obj.tipo === 'modo') {
    // Botão "forçar modo" do painel staff. Novo tópico adicionado à
    // spec: cozinha/display/comando/modo — cozinha manda o display
    // mudar de estado diretamente, sem depender do ESP32 no meio.
    // Payload igual ao de robo/display/comando/modo: { modo: <nome> }.
    topico = TOPICOS.COZINHA_DISPLAY_MODO;
    payload = { modo: obj.estado };
  }
  else {
    // 'chamar_robo' não existe na spec de 17 tópicos do documento
    // MQTT — não há tópico correto para mapeá-lo. Continuamos
    // recusando o envio, mas agora isso fica bem visível (e não
    // silencioso) para você decidir se quer adicionar esse tópico
    // à spec ou remover o botão correspondente da UI.
    log('⚠ comando "' + obj.tipo + '" não existe na spec MQTT — não enviado', 'erro');
    return false;
  }

  client.send(topico, JSON.stringify(payload));
  return true;
};


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 4 — NAVEGAÇÃO ENTRE TELAS                            ║
// ╚═════════════════════════════════════════════════════════════╝

function mudarTela(nome) {
  telaAtiva = nome;
  document.querySelectorAll('.tela').forEach(t => t.classList.remove('ativa'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('ativa'));
  document.getElementById('tela-' + nome).classList.add('ativa');
  document.getElementById('tab-'  + nome).classList.add('ativa');
}


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 5 — PROCESSAR MENSAGENS                              ║
// ╚═════════════════════════════════════════════════════════════╝

function processarMensagem(data) {
  if (!data || !data.tipo) return;

  if (data.tipo === 'modo' && data.estado) {
    atualizarModo(data.estado);
  }
  else if (data.tipo === 'status') {
    // data.status vem do robo ('livre' | 'ocupado' — ver doc MQTT),
    // é diferente de data.estado (que seria um "modo" de animação
    // tipo navegando/dormindo). Antes este código só olhava
    // data.estado, que nunca vem preenchido aqui, então robotStatus
    // nunca era atualizado e o botão "enviar robô" ficava travado
    // pra sempre no primeiro estado que calhasse de estar em modoAtual.
    if (data.status === 'livre' || data.status === 'ocupado') {
      robotStatus = data.status;
      atualizarStatusDisp(data.status);
      log(`robô agora está ${data.status}`, 'info');
    }
    if (data.estado)    atualizarModo(data.estado);
    if (data.mesa !== undefined) atualizarMesaDestino(data.mesa);
    if (data.pedidos  !== undefined) document.getElementById('metPedidos').textContent  = data.pedidos;
    if (data.clientes !== undefined) document.getElementById('metClientes').textContent = data.clientes;
  }
  else if (data.tipo === 'novo_pedido') {
    if (data.id && pedidos.some(x => x.id === data.id && x.mesa === (data.mesa || 1))) return; // reentrega QoS 1
    const p = {
      id:            data.id    || proximoId++,
      mesa:          data.mesa  || 1,
      itens:         data.itens_str || data.itens || '—',
      itens_detalhe: Array.isArray(data.itens_detalhe) ? data.itens_detalhe : null,
      status:        'pendente',
      ts:            Date.now(),
    };
    pedidos.push(p);
    renderizarFila();
    toast(`Nova ${TERMOS.solicitacao.toLowerCase()} — ${MESAS[p.mesa] || TERMOS.destino+' '+p.mesa}`, 'ok');
    log(`nova ${TERMOS.solicitacao.toLowerCase()} #${p.id} — ${TERMOS.destino.toLowerCase()} ${p.mesa} — ${typeof p.itens==='string'?p.itens:'(estruturado)'}`, 'ok');
  }
  else if (data.tipo === 'entrega_concluida') {
    const atingidos = pedidos.filter(p => p.mesa === data.mesa && p.status !== 'entregue');
    atingidos.forEach(p => { p.status = 'entregue'; entregues++; });
    document.getElementById('metEntregues').textContent = entregues;
    renderizarFila();
    toast(`${TERMOS.destino} ${data.mesa} — ${TERMOS.solicitacao.toLowerCase()} entregue!`, 'ok');
    log(`entrega concluída — ${TERMOS.destino.toLowerCase()} ${data.mesa}`, 'ok');
  }
  else if (data.tipo === 'pedido_confirmado') {
    log('cliente confirmou o pedido', 'ok');
  }
  else if (data.tipo === 'mesa_errada') {
    log(`${TERMOS.quemSolicita.toLowerCase()} sinalizou ${TERMOS.destino.toLowerCase()} errado(a)`, 'aviso');
    toast(`${TERMOS.destino} errado(a) sinalizado(a)`, 'aviso');
  }
  else if (data.tipo === 'pedido_cancelado') {
    const p = pedidos.find(x => String(x.id) === String(data.id) || (x.mesa === data.mesa && x.status === 'pendente'));
    if (p) { pedidos = pedidos.filter(x => x !== p); renderizarFila(); }
    toast(`${TERMOS.solicitacao} cancelada(a) — ${TERMOS.destino} ${data.mesa}`, 'aviso');
    log(`${TERMOS.solicitacao.toLowerCase()} cancelada(a) pelo(a) ${TERMOS.quemSolicita.toLowerCase()} — ${TERMOS.destino.toLowerCase()} ${data.mesa}`, 'aviso');
  }
}


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 6 — ATUALIZAÇÃO DA UI                                ║
// ╚═════════════════════════════════════════════════════════════╝

function atualizarModo(modo) {
  if (!MODO_CORES[modo]) return;
  modoAtual = modo;
  const cor = MODO_CORES[modo];

  // --acc-rgb é lida pelo CSS do .status-card e .status-modo (ver bloco
  // "── status ──"), então o painel de vidro muda de cor sozinho ao
  // trocar essa variável — não precisa tocar nesses elementos diretamente.
  document.documentElement.style.setProperty('--acc-rgb', cor);
  document.getElementById('statusModo').textContent = modo;
  document.getElementById('statusSub').textContent  = modoDesc()[modo] || modo;

  const barra = document.getElementById('barraFill');
  const ativo = ['navegando','retornando'].includes(modo);
  barra.style.background = `rgba(${cor}, 0.7)`;
  barra.classList.toggle('animando', ativo);
  if (!ativo) barra.style.width = '0%';

  document.querySelectorAll('.btn-modo').forEach(b => {
    b.classList.toggle('ativo', b.textContent.trim() === modo);
  });

  log(`modo: ${modo}`, 'info');
}

function atualizarMesaDestino(mesa) {
  mesaAtual = mesa;
  const el  = document.getElementById('metMesa');
  el.textContent = mesa > 0 ? mesa : '—';
  el.classList.toggle('destaque', mesa > 0);
  if (mesa > 0) {
    pedidos.forEach(p => { if (p.mesa === mesa && p.status === 'pendente') p.status = 'entregando'; });
    renderizarFila();
  }
}

// Badge de disponibilidade (livre/ocupado) — chamado sempre que chega
// robo/cozinha/info/status pelo MQTT, sem precisar de ação manual.
function atualizarStatusDisp(status) {
  const badge = document.getElementById('statusDisp');
  const txt   = document.getElementById('statusDispTxt');
  badge.classList.remove('livre', 'ocupado');
  if (status === 'livre' || status === 'ocupado') {
    badge.classList.add(status);
    txt.textContent = status;
  } else {
    txt.textContent = 'desconhecido';
  }
}


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 7 — GESTÃO DE PEDIDOS                                ║
// ╚═════════════════════════════════════════════════════════════╝

function enviarRobo(mesaId, btnEl) {
  // O doc MQTT diz: "a cozinha só consegue despachar o robô quando
  // status for livre" — isso é robotStatus (vindo de
  // robo/cozinha/info/status), não modoAtual (que é a animação).
  // Se robotStatus ainda é null, o ESP32 nunca publicou esse tópico
  // com retain, ou a cozinha não está inscrita nele — nesse caso
  // deixamos passar (fail-open) pra não travar o botão pra sempre,
  // mas avisamos no log pra você investigar o ESP32.
  if (robotStatus === 'ocupado') {
    toast('Robô ocupado — aguarde', 'aviso');
    log('envio bloqueado — robotStatus="ocupado"', 'aviso');
    return;
  }
  if (robotStatus === null) {
    log('⚠ robotStatus ainda não recebido do ESP32 — enviando mesmo assim', 'aviso');
  }
  // wsEnviar traduz 'ir_mesa' -> tópico 'cozinha/robo/comando/despachar'
  // com payload { mesa, cor } (ver BLOCO 3).
  const enviado = wsEnviar({ tipo: 'ir_mesa', mesa: mesaId });
  if (!enviado) return;

  // Antes, o feedback de "enviado" só existia como texto/classe
  // temporária no botão via setTimeout — se renderizarFila() rodasse
  // de novo por qualquer motivo (novo pedido chegando, outra
  // atualização MQTT) antes dos 3s passarem, o card era redesenhado
  // do zero e o botão voltava a "▶ enviar robô" como se nada tivesse
  // sido enviado. Agora o pedido muda de status de verdade, então o
  // estado "em rota" sobrevive a qualquer re-render.
  const pedido = pedidos.find(p => p.mesa === mesaId && p.status === 'pendente');
  if (pedido) pedido.status = 'entregando';
  renderizarFila();

  log(`robô enviado para ${TERMOS.destino.toLowerCase()} ${mesaId}`, 'ok');
  toast(`Robô a caminho ${TERMOS.destino.toLowerCase()==='mesa'?'da':'do(a)'} ${TERMOS.destino} ${mesaId}`, 'ok');
}

function excluirPedido(id) {
  const p = pedidos.find(x => String(x.id) === String(id));
  pedidos = pedidos.filter(x => String(x.id) !== String(id));
  renderizarFila();
  log(`${TERMOS.solicitacao.toLowerCase()} #${String(id).padStart(3,'0')} removida`, 'aviso');
  if (p) {
    const enviado = wsEnviar({ tipo: 'pedido_cancelado', mesa: p.mesa, id: p.id, motivo: 'cozinha' });
    if (!enviado) {
      log(`⚠ cancelamento da mesa ${p.mesa} não foi publicado (MQTT falhou)`, 'erro');
    }
  }
}

function renderizarFila() {
  const container = document.getElementById('filaContainer');
  const ativos = pedidos.filter(p => p.status !== 'entregue');
  const qtd    = ativos.length;

  const badge = document.getElementById('badgeFila');
  badge.textContent = qtd;
  badge.classList.toggle('visivel', qtd > 0);
  document.getElementById('badgeFilaInline').textContent = `${qtd} pedido${qtd !== 1 ? 's' : ''}`;

  if (pedidos.length === 0) {
    container.innerHTML = `<div class="fila-vazia">nenhum pedido na fila</div>`;
    document.getElementById('metPedidos').textContent = '0';
    return;
  }

  let html = '';
  pedidos.forEach(p => {
    const mins     = Math.floor((Date.now() - p.ts) / 60000);
    const tempoStr = mins < 1 ? 'agora' : `${mins}min atrás`;
    const mesaNome = MESAS[p.mesa] || `${TERMOS.destino} ${p.mesa}`;
    const mesaCor  = MESA_COR[p.mesa] || '0, 180, 210';
    const ehNovo   = p.status === 'pendente' && (Date.now() - p.ts) < 8000;

    let itensHtml;
    if (p.itens_detalhe && p.itens_detalhe.length) {
      itensHtml = `<div class="pedido-itens">` + p.itens_detalhe.map(it => `
        <div class="pedido-item-linha">
          <span class="pedido-item-qtd">${it.qtd || 1}×</span>
          <span class="pedido-item-nome">${it.nome}</span>
          ${it.var ? `<span class="pedido-item-var">${it.var}</span>` : ''}
        </div>`).join('') + `</div>`;
    } else {
      const itensStr = typeof p.itens === 'string' ? p.itens : (p.itens || []).map(i => i.nome + (i.var?' ('+i.var+')':'')).join(', ');
      itensHtml = `<div class="pedido-itens-texto">${itensStr}</div>`;
    }

    let extraClass = ehNovo ? 'novo' : '', btnHtml = '';
    if      (p.status === 'entregando') { extraClass='em-entrega'; btnHtml=`<span class="pedido-status-txt"><span class="ponto"></span>em rota</span>`; }
    else if (p.status === 'entregue')   { extraClass='entregue';   btnHtml=`<span class="pedido-status-txt">✓ entregue</span>`; }
    else                                { btnHtml=`<button class="btn-enviar" onclick="enviarRobo(${p.mesa},this)">▶ enviar robô</button>`; }

    html += `
      <div class="pedido-card ${extraClass}" data-id="${p.id}" style="--mc:${mesaCor}">
        <div class="pedido-header">
          <span class="pedido-id">#${String(p.id).padStart(3,'0')}</span>
          <span class="pedido-mesa">${mesaNome}</span>
          ${ehNovo ? `<span class="pedido-badge-novo">novo</span>` : ''}
          <span class="pedido-tempo">${tempoStr}</span>
          <button class="btn-excluir" onclick="excluirPedido('${p.id}')" title="remover">✕</button>
        </div>
        <div class="pedido-body">
          ${itensHtml}
          ${btnHtml}
        </div>
      </div>`;
  });

  container.innerHTML = html;
  document.getElementById('metPedidos').textContent =
    pedidos.filter(p => p.status === 'pendente').length;

  // remove o destaque "novo" depois de alguns segundos, sem esperar o próximo evento
  pedidos.filter(p => p.status === 'pendente' && (Date.now() - p.ts) < 8000)
    .forEach(p => {
      const restante = 8000 - (Date.now() - p.ts);
      setTimeout(renderizarFila, Math.max(restante, 200));
    });
}


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 8 — COMANDOS MANUAIS                                 ║
// ╚═════════════════════════════════════════════════════════════╝

function enviarComando(cmd) {
  wsEnviar({ tipo: cmd });
  const msgs = { 'parar':'Robô pausado' };
  if (msgs[cmd]) toast(msgs[cmd], 'ok');
  log(`comando: ${cmd}`, 'info');
}

function chamarRobo() {
  wsEnviar({ tipo: 'chamar_robo' });
  log('robô chamado para a cozinha', 'aviso');
  toast('Robô retornando', 'aviso');
}

function confirmarParada() {
  if (!confirm('Confirmar parada de emergência?')) return;
  wsEnviar({ tipo: 'parar' });
  log('PARADA DE EMERGÊNCIA acionada!', 'erro');
  toast('Parada de emergência!', 'erro');
}

function forcarModo(modo) {
  wsEnviar({ tipo: 'modo', estado: modo });
  atualizarModo(modo);
  log(`modo forçado: ${modo}`, 'aviso');
}


// ╔═════════════════════════════════════════════════════════════╗
// ║  BLOCO 9 — UTILITÁRIOS DE UI                                ║
// ╚═════════════════════════════════════════════════════════════╝

function log(msg, tipo = 'info') {
  const area = document.getElementById('logArea');
  const hora = new Date().toLocaleTimeString('pt-BR', { hour12: false });
  const linha = document.createElement('div');
  linha.className = `log-linha ${tipo}`;
  linha.innerHTML = `<span class="log-hora">${hora}</span><span class="log-msg">${msg}</span>`;
  area.insertBefore(linha, area.firstChild);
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
    new Date().toLocaleTimeString('pt-BR', { hour12: false });
}

setInterval(atualizarRelogio, 1000);
atualizarRelogio();
setInterval(renderizarFila, 30000);

// A partir daqui, tudo depende de saber qual sistema está ativo
// (MESAS/MESA_COR/TERMOS preenchidos). onPronto() dispara assim que
// o sistema-runtime.js resolve isso — ou pelo valor retido no
// broker, ou pelo padrão "restaurante" depois de um timeout de
// segurança. Mesmo padrão usado em cardapio.js.
ServeBotSistema.onPronto((sistemaId, dadosSistema) => {
  inicializarSistemaCozinha(sistemaId, dadosSistema);
  renderizarFila();
  log(`painel de ${dadosSistema.termos.painelLabel.toLowerCase()} iniciado`, 'info');
});

// Se alguém trocar de sistema enquanto esta tela já está aberta
// (ex: mudou no controle-sistema.html), recarrega terminologia/tema
// e mantém a fila de pedidos como está (histórico não é apagado
// aqui, diferente do cardapio.js que reseta a sessão do cliente).
ServeBotSistema.onMudou((sistemaId, dadosSistema) => {
  inicializarSistemaCozinha(sistemaId, dadosSistema);
  renderizarFila();
  toast(`Sistema alterado para ${dadosSistema.nome}`, 'info');
  log(`sistema alterado para ${dadosSistema.nome}`, 'aviso');
});

