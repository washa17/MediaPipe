/* ════════════════════════════════════════════════════════════════
   CONTROLE-SISTEMA.JS — ServeBot
   Lógica da tela Index/Hub. Depende de sistemas-config.js e
   sistema-runtime.js (carregados antes deste).

   Responsabilidades:
     1. Trocar o <link> de tema para bater com o sistema ativo
     2. Renderizar os 3 cards de sistema (a partir de SISTEMAS)
     3. Renderizar os atalhos de tela do sistema ativo
     4. Gerenciar o modal de confirmação de troca
     5. Manter relógio e badge de conexão MQTT atualizados
   ════════════════════════════════════════════════════════════════ */

const ICONES_SISTEMA = {
  restaurante: '<path d="M6 2v7a4 4 0 004 4v9M6 2v5M8 2v5M6 6h2M17 4c-2 0-3 2-3 4.5S15 13 17 13v9"/>',
  hospital:    '<path d="M12 2L4 6v6c0 5 3.5 9 8 10 4.5-1 8-5 8-10V6z"/><path d="M12 8v8M8 12h8"/>',
  fabrica:     '<path d="M4 21V10l6 4v-4l6 4V6l4 3v12z"/>',
};

const ICONES_TELA = {
  'cardapio.html': '<path d="M6 2v7a4 4 0 004 4v9M6 2v5M8 2v5M6 6h2M17 4c-2 0-3 2-3 4.5S15 13 17 13v9"/>',
  'cozinha.html':  '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/>',
  'caixa.html':    '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  'display.html':  '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="9" cy="9" r="1.4"/><circle cx="15" cy="9" r="1.4"/><path d="M8 15c1 1.2 2.3 1.8 4 1.8s3-.6 4-1.8"/>',
};

let sistemaIdPendente = null;

function svg(pathHtml) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${pathHtml}</svg>`;
}

// ── aplica o tema visual correspondente ao sistema ativo ─────────
// Cada sistema tem CSS completo próprio (estrutura + cor), não só
// variáveis de cor — ver css/controle-sistema-{id}.css
function aplicarTema(sistemaId) {
  let link = document.getElementById('linkTema');
  if (!link) {
    link = document.createElement('link');
    link.id = 'linkTema';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  link.href = 'css/controle-sistema-' + sistemaId + '.css';

  // elementos de assinatura visual: cada sistema tem os seus,
  // escondidos por padrão no HTML e revelados aqui conforme o caso
  const ekg = document.getElementById('statusEkg');
  const hazard = document.getElementById('hazard');
  const eyebrow = document.getElementById('statusEyebrow');
  const live = document.getElementById('statusLive');

  ekg.style.display = sistemaId === 'hospital' ? 'block' : 'none';
  hazard.style.display = sistemaId === 'fabrica' ? 'block' : 'none';

  // troca o indicador "vivo" no eyebrow/status-live conforme o
  // sistema: pulso vital (hospital), LED (fábrica), bolinha simples
  // genérica (restaurante, mantém o .status-live-dot original)
  const indicadorHtml = {
    hospital: '<span class="vital on-dark"></span>',
    fabrica:  '<span class="led acc"></span>',
    restaurante: '<span class="status-live-dot"></span>',
  }[sistemaId] || '<span class="status-live-dot"></span>';

  eyebrow.innerHTML = indicadorHtml + 'ServeBot · Painel Mestre';
  live.innerHTML = indicadorHtml + 'ao vivo';
}

// ── renderiza os 3 cards de sistema ───────────────────────────────
function renderSistemas(sistemaAtivoId) {
  const wrap = document.getElementById('sistemas');
  wrap.innerHTML = SISTEMAS_ORDEM.map(id => {
    const s = SISTEMAS[id];
    const ativo = id === sistemaAtivoId;
    const subLabel = s.telas.slice(0, 2).map(t => t.nome.toLowerCase()).join(' · ');
    return `
      <button class="sis-card${ativo ? ' ativo' : ''}" data-sistema="${id}">
        <span class="sis-badge">ativo</span>
        <div class="sis-ic">${svg(ICONES_SISTEMA[id] || '')}</div>
        <div class="sis-nome">${s.nome}</div>
        <div class="sis-sub">${subLabel}</div>
      </button>`;
  }).join('');

  wrap.querySelectorAll('.sis-card').forEach(btn => {
    btn.addEventListener('click', () => pedirTroca(btn.dataset.sistema));
  });
}

// ── renderiza os atalhos de tela do sistema ativo ─────────────────
function renderAtalhos(sistemaId) {
  const dados = SISTEMAS[sistemaId];
  const wrap = document.getElementById('atalhos');
  wrap.innerHTML = dados.telas.map(t => `
    <a class="at-card" href="${t.arquivo}">
      <div class="at-ic">${svg(ICONES_TELA[t.arquivo] || '')}</div>
      <div class="at-nome">${t.nome}</div>
      <div class="at-desc">${t.desc}</div>
    </a>`).join('');
}

// ── modal de confirmação ──────────────────────────────────────────
function pedirTroca(novoId) {
  if (novoId === ServeBotSistema.atual()) return; // já é o ativo, ignora
  sistemaIdPendente = novoId;
  document.getElementById('modalSistemaNome').textContent = SISTEMAS[novoId].nome;
  document.getElementById('modalOverlay').classList.add('vis');
}

function fecharModal() {
  document.getElementById('modalOverlay').classList.remove('vis');
  sistemaIdPendente = null;
}

function confirmarTroca() {
  if (!sistemaIdPendente) return;
  const ok = ServeBotSistema.trocar(sistemaIdPendente);
  if (!ok) {
    alert('Não foi possível trocar de sistema — verifique a conexão MQTT.');
  }
  fecharModal();
  // A UI desta própria tela também deve refletir a troca; como
  // trocar() já publica no tópico retido, o onMudou() abaixo cuida
  // de re-renderizar assim que o eco da mensagem retornar.
}

// ── relógio ────────────────────────────────────────────────────
function atualizarRelogio() {
  const el = document.getElementById('relogio');
  if (el) el.textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
setInterval(atualizarRelogio, 1000);
atualizarRelogio();

// ── badge de conexão MQTT ─────────────────────────────────────
document.getElementById('brokerToggle')?.addEventListener('click', () => {
  const destino = brokerNomeAtual() === 'hivemq' ? 'mosquitto' : 'hivemq';
  ServeBotSistema.trocarBroker(destino);
});

function atualizarConnBadge() {
  const el = document.getElementById('connBadge');
  if (!el) return;
  if (ServeBotSistema.conectado()) {
    el.classList.remove('offline');
    el.innerHTML = '<span class="conn-dot"></span>mqtt: online · ' + brokerNomeAtual();
  } else {
    el.classList.add('offline');
    el.innerHTML = '<span class="conn-dot"></span>mqtt: offline · ' + brokerNomeAtual();
  }
}
setInterval(atualizarConnBadge, 1500);

// ── ciclo de vida: primeira carga e mudanças subsequentes ────────
function renderizarTudo(sistemaId) {
  aplicarTema(sistemaId);
  renderSistemas(sistemaId);
  renderAtalhos(sistemaId);
}

document.getElementById('modalOverlay').addEventListener('click', (e) => {
  if (e.target.id === 'modalOverlay') fecharModal();
});

ServeBotSistema.onPronto((sistemaId) => {
  document.getElementById('wrap').classList.remove('carregando-wrap');
  renderizarTudo(sistemaId);
  atualizarConnBadge();
});

ServeBotSistema.onMudou((sistemaId) => {
  renderizarTudo(sistemaId);
});
