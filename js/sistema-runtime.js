/* ════════════════════════════════════════════════════════════════
   SISTEMA-RUNTIME.JS — ServeBot
   Conecta ao broker MQTT e mantém o "sistema ativo" (restaurante/
   hospital/fábrica) sincronizado entre todas as telas, via tópico
   retido sistema/config/modo.

   Depende de: config-broker.js, sistemas-config.js (carregados antes
   deste) e paho-mqtt.js (carregado antes deste).

   USO EM CADA TELA:
     <script src="js/paho-mqtt.js"></script>
     <script src="js/config-broker.js"></script>
     <script src="js/sistemas-config.js"></script>
     <script src="js/sistema-runtime.js"></script>
     <script>
       ServeBotSistema.onPronto((sistemaId, dados) => {
         // dados = SISTEMAS[sistemaId] — já pronto pra usar
         // aqui a tela aplica o tema, textos, catálogo etc.
       });
       ServeBotSistema.onMudou((sistemaId, dados) => {
         // disparado quando o sistema muda DEPOIS da carga inicial
         // (ex: alguém trocou no index enquanto esta tela já estava aberta)
       });
     </script>

   Este arquivo NÃO decide qual broker usar — reaproveita a mesma
   configuração de conexão (BROKER_CONFIG, em config-broker.js) que
   cardapio.js/cozinha.js/caixa.js também usam, para todas as telas
   conversarem no mesmo lugar.
   ════════════════════════════════════════════════════════════════ */

const ServeBotSistema = (function () {

  const TOPICO_MODO = TOPICOS.SISTEMA_CONFIG_MODO;
  const TOPICO_BROKER = TOPICOS.SISTEMA_CONFIG_BROKER;
  const SISTEMA_PADRAO = 'restaurante';

  let sistemaAtual = null;       // id do sistema ativo (ex: 'hospital')
  let prontoCallbacks = [];      // fila de callbacks até a 1ª mensagem retida chegar
  let mudouCallbacks = [];       // callbacks para mudanças subsequentes
  let jaCarregouUmaVez = false;

  // ── conexão MQTT dedicada deste runtime ──────────────────────────
  // Usa um clientId próprio para não colidir com o client que a
  // própria tela (cardapio.js etc.) já abre para seus próprios tópicos.
  const client = criarClienteMqtt('sistema');

  client.onConnectionLost = function () {
    brokerMarcarOffline();
    // silencioso: se cair, os métodos abaixo continuam retornando o
    // último valor conhecido (sistemaAtual) até a reconexão suceder.
    timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs);
  };

  client.onMessageArrived = function (msg) {
    if (msg.destinationName === TOPICO_BROKER) {
      let config;
      try { config = JSON.parse(msg.payloadString); } catch (e) { return; }
      brokerAplicarTrocaRecebida(config.broker, msg.retained);
      return;
    }
    if (msg.destinationName !== TOPICO_MODO) return;
    let dados;
    try { dados = JSON.parse(msg.payloadString); }
    catch (e) { return; }

    const novoId = dados.sistema;
    if (!SISTEMAS[novoId]) return; // ignora ids desconhecidos

    const mudou = jaCarregouUmaVez && novoId !== sistemaAtual;
    sistemaAtual = novoId;

    if (!jaCarregouUmaVez) {
      jaCarregouUmaVez = true;
      prontoCallbacks.forEach(cb => cb(sistemaAtual, SISTEMAS[sistemaAtual]));
    }
    if (mudou) {
      mudouCallbacks.forEach(cb => cb(sistemaAtual, SISTEMAS[sistemaAtual]));
    }
  };

  function conectar() {
    client.connect(opcoesConexao({
      onSuccess: function () {
        brokerMarcarOnline();
        client.subscribe(TOPICO_MODO);
        client.subscribe(TOPICO_BROKER);
        // Fallback: se depois de 1.5s nenhuma mensagem retida chegou
        // (ex: é a primeiríssima vez que o sistema roda e nunca
        // ninguém publicou em sistema/config/modo), assume o padrão
        // para as telas não ficarem esperando para sempre.
        setTimeout(() => {
          if (!jaCarregouUmaVez) {
            sistemaAtual = SISTEMA_PADRAO;
            jaCarregouUmaVez = true;
            prontoCallbacks.forEach(cb => cb(sistemaAtual, SISTEMAS[sistemaAtual]));
          }
        }, 1500);
      },
      onFailure: function () {
        timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs);
      },
    }));
  }
  conectar();

  // ── API pública ───────────────────────────────────────────────
  return {
    // Chamado uma vez, assim que o sistema ativo é conhecido pela
    // primeira vez (retido do broker, ou o padrão depois do timeout).
    onPronto(cb) {
      if (jaCarregouUmaVez) cb(sistemaAtual, SISTEMAS[sistemaAtual]);
      else prontoCallbacks.push(cb);
    },

    // Chamado toda vez que o sistema muda DEPOIS da carga inicial
    // (ex: index publicou uma troca enquanto esta tela já estava aberta).
    onMudou(cb) {
      mudouCallbacks.push(cb);
    },

    // Sistema ativo neste exato momento (pode ser null antes do onPronto disparar).
    atual() {
      return sistemaAtual;
    },

    // true/false conforme o client MQTT deste runtime está conectado.
    conectado() {
      return client.isConnected();
    },

    // Publica a troca de sistema. Usado pelo index/hub. retain:true
    // garante que telas abertas depois já recebam o valor atual.
    trocarBroker(modo) {
      if (modo !== 'mosquitto' && modo !== 'hivemq') return false;
      if (!client.isConnected()) {
        console.warn('Sem conexão MQTT no broker atual; troca de broker não publicada.');
        return false;
      }
      const msg = new Paho.MQTT.Message(JSON.stringify({ broker: modo, ts: Date.now() }));
      msg.destinationName = TOPICO_BROKER;
      msg.retained = false; // troca de broker NÃO pode ficar retida (ver config-broker.js)
      client.send(msg);
      return true;
    },

    trocar(novoId) {
      if (!SISTEMAS[novoId]) {
        console.error('Sistema desconhecido:', novoId);
        return false;
      }
      if (!client.isConnected()) {
        console.error('Sem conexão MQTT — não foi possível trocar de sistema');
        return false;
      }
      const msg = new Paho.MQTT.Message(JSON.stringify({ sistema: novoId }));
      msg.destinationName = TOPICO_MODO;
      msg.retained = true;
      client.send(msg);
      return true;
    },
  };
})();
