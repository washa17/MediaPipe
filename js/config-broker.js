/* ════════════════════════════════════════════════════════════════
   CONFIG-BROKER.JS — ServeBot
   Fonte única de verdade sobre a conexão MQTT: host, porta e a lista
   completa de tópicos usados pelo sistema.

   Por que este arquivo existe:
   O host/porta do broker e os nomes dos 17 tópicos estavam repetidos
   (e copiados à mão) em cardapio.js, cozinha.js, caixa.js e
   sistema-runtime.js. Trocar de broker (ex: HiveMQ público → Mosquitto
   local) exigia editar 4 arquivos manualmente. Agora é só mudar aqui.

   Este arquivo NÃO tem lógica de conexão nem manipula o DOM — é só
   dados, igual ao sistemas-config.js. Cada tela lê BROKER_CONFIG e
   TOPICOS para montar seu próprio client Paho e escolher os tópicos
   que assina/publica.

   Carregar ANTES de qualquer script que precise ler BROKER_CONFIG ou
   TOPICOS (ou seja, logo depois de paho-mqtt.js).
   ════════════════════════════════════════════════════════════════ */

const BROKER_CONFIG = {
  // ── Conexão ───────────────────────────────────────────────────
  // Mosquitto local. Nota: 1883 é a porta MQTT "crua" (TCP), usada
  // pelo ESP32 — o navegador (Paho) fala WebSocket. useSSL:true usa
  // wss:// (WebSocket com TLS); se o Mosquitto não tiver certificado
  // configurado no listener WS, a conexão vai falhar — nesse caso
  // ajuste para useSSL:false (ws:// puro) e troque a porta para a
  // do listener sem TLS (ex: 9001).
  // IP do PC onde o Mosquitto roda. ⚠ Se o IP do PC mudar (outra rede/
  // hotspot/DHCP), TODAS as telas deixam de conectar. Sem editar o
  // arquivo, dá para sobrescrever pela URL:  cardapio.html?broker=192.168.15.20
  // (fica salvo no navegador; ?broker=reset limpa). Ordem de prioridade:
  //   1) ?broker=IP[:porta]  2) valor salvo no navegador
  //   3) hostname da página (se aberta por http://IP-do-PC:porta/)  4) este valor
  host: '10.230.177.5',   // ← TROQUE pelo IPv4 do PC (ipconfig)
  port: 9001,              // porta WebSocket do Mosquitto (1883 é a TCP crua do ESP32)

  // false = ws:// (listener WebSocket simples). Páginas em HTTPS (ex:
  // GitHub Pages) forçam wss:// automaticamente — mas aí o Mosquitto
  // precisa de listener com TLS; ws:// a partir de https é bloqueado
  // pelo navegador (mixed content).
  useSSL: false,

  // Prefixo do client_id. Cada tela concatena isso com um sufixo
  // aleatório (Math.random) para não colidir quando duas abas do
  // mesmo tipo estão abertas ao mesmo tempo — o broker só aceita 1
  // conexão por client_id.
  clientIdPrefix: '',

  // Tempo de espera antes de tentar reconectar após queda/falha (ms).
  reconectarMs: 2000,
};

// ── Tópicos ──────────────────────────────────────────────────────
// Nomes centralizados dos 17 tópicos da spec MQTT. Convenção:
// 'origem/destino/info|comando/assunto'. Mudar um nome aqui já
// propaga para todas as telas que o referenciam por esta chave —
// mas lembre que o firmware (Arduino/ESP32) também precisa bater
// com esses mesmos nomes literais.
const TOPICOS = {
  // cardápio → cozinha / caixa
  CARDAPIO_COZINHA_PEDIDO:        'cardapio/cozinha/info/pedido',
  CARDAPIO_CAIXA_PEDIDO:          'cardapio/caixa/info/pedido',
  CARDAPIO_COZINHA_CANCELAMENTO:  'cardapio/cozinha/info/cancelamento', // usado nos dois sentidos: cardápio→cozinha e cozinha→cardápio/ESP32

  // caixa → cardápio
  CAIXA_CARDAPIO_MESA_LIBERADA:   'caixa/cardapio/info/mesa_liberada',

  // cozinha → robô (ESP32)
  COZINHA_ROBO_DESPACHAR:         'cozinha/robo/comando/despachar',
  COZINHA_ROBO_EMERGENCIA:        'cozinha/robo/comando/emergencia',
  COZINHA_DISPLAY_MODO:           'cozinha/display/comando/modo',

  // robô (ESP32) → cozinha / cardápio
  ROBO_COZINHA_STATUS:            'robo/cozinha/info/status',       // retido
  ROBO_COZINHA_ENTREGUE:          'robo/cozinha/info/entregue',
  ROBO_COZINHA_MESA_ERRADA:       'robo/cozinha/info/mesa_errada',
  ROBO_COZINHA_OBSTACULO:         'robo/cozinha/info/obstaculo',
  ROBO_COZINHA_ERRO:              'robo/cozinha/info/erro',
  ROBO_CARDAPIO_ROTA:             'robo/cardapio/info/rota',
  ROBO_CARDAPIO_ENTREGUE:         'robo/cardapio/info/entregue',

  // display do robô
  ROBO_DISPLAY_MODO:              'robo/display/comando/modo',

  // gestos (MediaPipe)
  GESTOS_ROBO_MOVIMENTO:          'gestos/robo/comando/movimento',

  // sistema ativo (restaurante/hospital/fábrica) — retido
  SISTEMA_CONFIG_MODO:            'sistema/config/modo',
  SISTEMA_CONFIG_BROKER:          'sistema/config/broker',

  // nó de voz (ESP32 do microfone) → display: o que foi dito e a resposta da Sara
  VOZ_DISPLAY_TEXTO:              'voz/display/info/texto',      // {"texto":"..."}
  VOZ_DISPLAY_RESPOSTA:           'voz/display/info/resposta',   // {"texto":"..."}
};
window.SERVEBOT_TOPICOS = TOPICOS;

// Gera um client_id único: prefixo (ex: "cardapio_") + sufixo aleatório.
function gerarClientId(prefixo) {
  return prefixo + '_' + Math.random().toString(16).slice(2);
}


// ════════════════════════════════════════════════════════════════
// CONEXÃO RESILIENTE — mantém a tela ligada ao broker mesmo com a
// guia em segundo plano / minimizada / sem foco.
//
// Por que a conexão caía: o navegador reduz os temporizadores de abas
// escondidas (a 1 execução por minuto). O Paho depende de setTimeout
// para o PING de keep-alive (30 s) e para reconectar; sem ele o broker
// derruba a tela por inatividade e a reconexão demora ~1 min.
//
//  1) timerSegundoPlano(): setTimeout que roda num Web Worker, que o
//     navegador NÃO reduz. O paho-mqtt.js e as reconexões usam ele.
//  2) Sessão persistente (cozinha, caixa, display): client_id fixo +
//     cleanSession:false + QoS 1. Se a guia for congelada/descartada ou
//     ficar fechada, o broker guarda os pedidos e entrega ao reabrir.
// ════════════════════════════════════════════════════════════════
(function () {
  const mapa = new Map();     // id -> função
  let seq = 0, worker = null;
  try {
    const src = 'const t={};onmessage=e=>{const d=e.data;' +
      'if(d.c){clearTimeout(t[d.id]);delete t[d.id];}' +
      'else{t[d.id]=setTimeout(()=>{delete t[d.id];postMessage(d.id);},d.ms);}};';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = (e) => {
      const fn = mapa.get(e.data);
      if (!fn) return;
      mapa.delete(e.data);
      try { fn(); } catch (err) { console.error(err); }
    };
  } catch (e) { worker = null; }   // sem Worker (CSP etc.): cai para setTimeout normal

  window.timerSegundoPlano = function (fn, ms) {
    const id = ++seq;
    if (worker) { mapa.set(id, fn); worker.postMessage({ id, ms: ms || 0 }); }
    else { mapa.set(id, setTimeout(() => { mapa.delete(id); fn(); }, ms || 0)); }
    return id;
  };
  window.limparTimerSegundoPlano = function (id) {
    if (!mapa.has(id)) return;
    if (worker) worker.postMessage({ id, c: 1 }); else clearTimeout(mapa.get(id));
    mapa.delete(id);
  };
})();

// QoS 1 só para o que NÃO pode se perder (pedidos, cancelamentos, entregas).
// Comandos de modo/voz/config ficam em QoS 0: reentregar um comando velho
// depois de horas seria pior do que perdê-lo.
const QOS1_REGEX = /^(cardapio|caixa)\/|\/info\/(entregue|rota|mesa_errada|obstaculo|erro)$/;
function qosPara(topico) { return QOS1_REGEX.test(String(topico)) ? 1 : 0; }

// Telas únicas por navegador: mantêm o mesmo client_id para o broker
// guardar mensagens enquanto elas estiverem fora do ar.
const TELAS_PERSISTENTES = ['cozinha', 'caixa', 'display'];
const PAGINA_ID = Math.random().toString(16).slice(2);

// Devolve o client_id fixo da tela, ou null se OUTRA guia deste navegador já
// estiver usando-o (duas guias com o mesmo id se derrubariam em loop).
function idPersistente(prefixo) {
  try {
    const kId = 'servebot_cid_' + prefixo, kClaim = 'servebot_claim_' + prefixo;
    const claim = JSON.parse(localStorage.getItem(kClaim) || 'null');
    if (claim && claim.pagina !== PAGINA_ID && Date.now() - claim.ts < 15000) return null;
    let id = localStorage.getItem(kId);
    if (!id) { id = gerarClientId(prefixo); localStorage.setItem(kId, id); }
    const marcar = () => {
      try { localStorage.setItem(kClaim, JSON.stringify({ pagina: PAGINA_ID, ts: Date.now() })); } catch (e) {}
      window.timerSegundoPlano(marcar, 5000);
    };
    marcar();
    window.addEventListener('pagehide', () => {
      try {
        const c = JSON.parse(localStorage.getItem(kClaim) || 'null');
        if (c && c.pagina === PAGINA_ID) localStorage.removeItem(kClaim);
      } catch (e) {}
    });
    return id;
  } catch (e) { return null; }
}

// ── Resolução do endereço do broker ──────────────────────────────
// Resultado: { host, port, useSSL }. Centraliza a decisão para todas
// as telas usarem exatamente o mesmo endereço (e o useSSL realmente
// chegar no Paho — antes ele era ignorado).
const BROKER_ESCOLHA_KEY = 'servebot_broker_escolha';
const BROKER_SINAL_KEY = 'servebot_broker_sinal';
let brokerOnline = false;
let brokerClientsAtivos = 0;
let brokerFallbackTimer = null;
let brokerRuntimeForcado = false;

// Broker fixo: HiveMQ público (WebSocket seguro). Sem Mosquitto e sem troca/fallback.
function brokerModoAtual() { return 'hivemq'; }

function brokerEndpoint() {
  const modo = brokerModoAtual();
  let host = modo === 'hivemq' ? 'broker.hivemq.com' : BROKER_CONFIG.host;
  let port = modo === 'hivemq' ? 8884 : BROKER_CONFIG.port;

  const aplicar = (txt) => {
    const m = String(txt).trim().match(/^([^:\/\s]+)(?::(\d+))?$/);
    if (!m) return false;
    host = m[1];
    if (m[2]) port = parseInt(m[2], 10);
    return true;
  };

  try {
    if (modo === 'hivemq') return { host, port, useSSL: true, nome: 'hivemq' };
    const param = new URLSearchParams(location.search).get('broker');
    if (param === 'reset') {
      localStorage.removeItem('servebot_broker');
    } else if (param && aplicar(param)) {
      localStorage.setItem('servebot_broker', param);
    } else {
      const salvo = localStorage.getItem('servebot_broker');
      if (salvo) aplicar(salvo);
      else if (location.protocol === 'http:' &&
               /^(localhost|\d{1,3}(\.\d{1,3}){3})$/.test(location.hostname)) {
        host = location.hostname; // página servida pelo próprio PC do broker
      }
    }
  } catch (e) { /* localStorage indisponível: usa o valor do arquivo */ }

  // Página HTTPS só pode abrir WebSocket seguro.
  const useSSL = location.protocol === 'https:' ? true : !!BROKER_CONFIG.useSSL;
  return { host, port, useSSL, nome: modo === 'hivemq' ? 'hivemq' : 'mosquitto' };
}

// Cria o client Paho já apontando para o broker resolvido acima.
function criarClienteMqtt(prefixo) {
  const e = brokerEndpoint();
  console.info('[MQTT] broker: ' + (e.useSSL ? 'wss' : 'ws') + '://' + e.host + ':' + e.port);

  const fixo = TELAS_PERSISTENTES.indexOf(prefixo) >= 0 ? idPersistente(prefixo) : null;
  const c = new Paho.MQTT.Client(e.host, e.port, fixo || gerarClientId(prefixo));

  // sessão persistente só quando conseguimos o client_id fixo
  const conectarOriginal = c.connect.bind(c);
  c.connect = (op) => conectarOriginal(Object.assign({ cleanSession: !fixo }, op));

  // QoS padrão por tópico (ver qosPara)
  const enviarOriginal = c.send.bind(c);
  c.send = function (topico, payload, qos, retido) {
    if (typeof topico !== 'string') return enviarOriginal(topico);   // objeto Message: não mexe
    if (qos === undefined) qos = qosPara(topico);
    return retido === undefined ? enviarOriginal(topico, payload, qos)
                                : enviarOriginal(topico, payload, qos, retido);
  };
  const assinarOriginal = c.subscribe.bind(c);
  c.subscribe = function (filtro, op) {
    return assinarOriginal(filtro, Object.assign({ qos: qosPara(filtro) }, op));
  };
  return c;
}

// Opções do client.connect(): injeta useSSL e um timeout curto (5 s
// em vez de 30 s) para a tela reagir/retentar rápido quando o
// broker estiver inalcançável.
function opcoesConexao(extra) {
  return Object.assign({ useSSL: brokerEndpoint().useSSL, timeout: 5, keepAliveInterval: 30 }, extra);
}


// Política comum: tentativa inicial no Mosquitto por 3 s; depois HiveMQ.
// O modo de fallback é de sessão e não substitui a preferência manual.
function brokerNomeAtual() { return brokerEndpoint().nome; }
function brokerMarcarOnline() {
  brokerClientsAtivos++;
  brokerOnline = true;
  if (brokerFallbackTimer) { clearTimeout(brokerFallbackTimer); brokerFallbackTimer = null; }
}
function brokerMarcarOffline() {
  brokerClientsAtivos = Math.max(0, brokerClientsAtivos - 1);
  brokerOnline = brokerClientsAtivos > 0;
  if (brokerOnline || brokerModoAtual() !== 'mosquitto' || brokerFallbackTimer) return;
  const manual = (() => { try { return localStorage.getItem(BROKER_ESCOLHA_KEY); } catch (e) { return null; } })();
  if (manual) return;
  brokerFallbackTimer = setTimeout(() => {
    brokerFallbackTimer = null;
    if (brokerOnline || document.hidden) return;   // guia escondida: só segue tentando o Mosquitto
    try { sessionStorage.setItem('servebot_broker_runtime', 'hivemq'); } catch (e) {}
    try { localStorage.setItem(BROKER_SINAL_KEY, JSON.stringify({ modo: 'hivemq', ts: Date.now(), origem: Math.random() })); } catch (e) {}
    location.reload();
  }, 3000);
}
function brokerIniciarPolitica() {
  const manual = (() => { try { return localStorage.getItem(BROKER_ESCOLHA_KEY); } catch (e) { return null; } })();
  if (manual || brokerModoAtual() === 'hivemq') return;
  brokerFallbackTimer = setTimeout(() => {
    brokerFallbackTimer = null;
    if (brokerOnline || document.hidden) return;
    try { sessionStorage.setItem('servebot_broker_runtime', 'hivemq'); } catch (e) {}
    try { localStorage.setItem(BROKER_SINAL_KEY, JSON.stringify({ modo: 'hivemq', ts: Date.now(), origem: Math.random() })); } catch (e) {}
    location.reload();
  }, 3000);
}
// retido = true quando a mensagem veio guardada no broker (entregue ao assinar), e não
// de uma troca feita agora. Mensagem retida é IGNORADA: cada broker guardava um valor
// diferente ("vá para o outro") e as telas ficavam pulando de um para o outro sem parar.
function brokerAplicarTrocaRecebida() { return false; }   // broker fixo: ignora pedidos de troca
window.brokerAplicarTrocaRecebida = brokerAplicarTrocaRecebida;
window.addEventListener('storage', function (ev) {
  if (ev.key !== BROKER_SINAL_KEY || !ev.newValue) return;
  let sinal; try { sinal = JSON.parse(ev.newValue); } catch (e) { return; }
  if (sinal.origem === undefined) return;
  try {
    const manual = localStorage.getItem(BROKER_ESCOLHA_KEY);
    if (manual) sessionStorage.removeItem('servebot_broker_runtime');
    else if (sinal.modo === 'hivemq') sessionStorage.setItem('servebot_broker_runtime', 'hivemq');
    else sessionStorage.removeItem('servebot_broker_runtime');
  } catch (e) {}
  location.reload();
});
// ?broker=reset na URL limpa TUDO que prende a tela num broker (escolha manual, fallback da
// sessão, IP salvo e a trava de troca). Antes só limpava o IP e não funcionava preso no HiveMQ.
try {
  if (new URLSearchParams(location.search).get('broker') === 'reset') {
    localStorage.removeItem(BROKER_ESCOLHA_KEY);
    localStorage.removeItem('servebot_broker');
    sessionStorage.removeItem('servebot_broker_runtime');
    sessionStorage.removeItem('servebot_broker_troca_ts');
  }
} catch (e) {}
brokerIniciarPolitica();
// Ao voltar para a guia ainda sem broker, reavalia o fallback (o timer foi ignorado enquanto escondida).
document.addEventListener('visibilitychange', function () {
  if (!document.hidden && !brokerOnline && !brokerFallbackTimer) brokerIniciarPolitica();
});
