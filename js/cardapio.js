/* ════════════════════════════════════════════════════════════════
   ServeBot — Cardápio (cardapio.js)
   Lógica das 3 telas do cliente: escolher mesa, montar pedido,
   acompanhar status.

   ESTRUTURA DO ARQUIVO (blocos, na ordem em que aparecem):
     BLOCO 1   CONFIGURAÇÕES        → dados fixos: mesas, menu, tempos
     BLOCO 2   ESTADO               → variáveis mutáveis (mesa, carrinho, pedidos...)
     BLOCO 3   TRANSPORTE           → placeholder MQTT (implementar manualmente)
     BLOCO 3B  TOASTS               → notificação flutuante genérica
     BLOCO 4   COR DA MESA          → chip de cor no header
     BLOCO 5   PASSOS E NAVEGAÇÃO   → troca de tela (t1/t2/t3), stepper
     BLOCO 6   MESA                 → seleção da mesa em t1
     BLOCO 7   RENDERIZAR CARDÁPIO  → grade de itens por categoria em t2
     BLOCO 8   DETALHE DO ITEM      → overlay liquid glass, variedades, qtd
     BLOCO 9   CARRINHO E GAVETA    → drawer lateral, cálculo de total
     BLOCO 10  ENVIO DO PEDIDO      → monta e "publica" o pedido (via _publish)
     BLOCO 11  ACOMPANHAMENTO (T3)  → cards de status, cancelar, detalhe
     BLOCO 12  INICIALIZAÇÃO        → listeners de clique e boot do app

   Mensagens que chegam de fora (kitchen/caixa) devem entrar pelo callback
   de mensagem do MQTT que você criar no BLOCO 3, chamando onRota/onEntregue/
   onMesaLiberada/onCanceladoPelaCozinha, definidas no BLOCO 11.
   ════════════════════════════════════════════════════════════════ */


/* ════════════════════════════════════════════════════
   BLOCO 1 — CONFIGURAÇÕES
   ════════════════════════════════════════════════════ */

const T_SUCESSO = 2200;

// MESAS e MENU eram fixos (só restaurante). Agora são preenchidos
// dinamicamente a partir de SISTEMAS[sistemaAtivo] assim que o
// sistema-runtime.js resolve qual sistema está ativo — ver
// inicializarSistema() no BLOCO 12. Ficam como `let` (não const)
// e começam vazios; nada no resto do arquivo roda antes deles
// serem preenchidos.
let MESAS = {};
let MENU = [];
let TERMOS = {}; // terminologia do sistema ativo (Mesa/Quarto/Posto etc.)

/* ícones de linha por item (usados como placeholder até a foto real chegar) */
const ICONS = {
  cafe:        '<path d="M10 18h22v13a6 6 0 01-6 6H16a6 6 0 01-6-6V18z"/><path d="M32 21h4a4 4 0 010 8h-4"/>',
  cappuccino:  '<path d="M10 18h22v13a6 6 0 01-6 6H16a6 6 0 01-6-6V18z"/><path d="M32 21h4a4 4 0 010 8h-4"/>',
  cha:         '<path d="M10 24h6a8 8 0 018 8v2a4 4 0 01-4 4H14a4 4 0 01-4-4v-10z"/><path d="M24 26h6a3 3 0 010 6h-6"/><path d="M17 24v-4M13 20h8"/>',
  suco:        '<path d="M14 12h20l-3 26a3 3 0 01-3 3H20a3 3 0 01-3-3z"/><path d="M14 12h20"/>',
  agua:        '<path d="M24 8c8 10 12 16 12 22a12 12 0 01-24 0c0-6 4-12 12-22z"/>',
  sanduiche:   '<path d="M8 26h32l-5 10H13L8 26z"/><path d="M10 26c2-10 8-16 14-16s12 6 14 16"/>',
  coxinha:     '<path d="M16 14a8 8 0 0116 0c0 8-4 14-8 20-4-6-8-12-8-20z"/><path d="M24 34v6"/>',
  paodequeijo: '<circle cx="24" cy="26" r="13"/><circle cx="19" cy="21" r="1.4" fill="currentColor"/><circle cx="29" cy="22" r="1.4" fill="currentColor"/>',
  pastel:      '<path d="M10 24a14 14 0 0128 0z"/><path d="M10 24h28"/>',
  porcao:      '<path d="M14 20h4v18h-4zM22 16h4v22h-4zM30 20h4v18h-4z"/><path d="M12 38h24"/>',
  bolo:        '<path d="M8 34l16-20 16 20z"/><path d="M8 34h32"/><circle cx="24" cy="12" r="2" fill="currentColor"/>',
  pudim:       '<ellipse cx="24" cy="27" rx="14" ry="8"/><ellipse cx="24" cy="20" rx="14" ry="8"/>',
  mousse:      '<path d="M14 14h20l-2 14a8 8 0 01-16 0z"/><path d="M22 28v8M20 36h8"/>',
  brigadeiro:  '<circle cx="24" cy="24" r="14"/><circle cx="19" cy="19" r="1.4" fill="currentColor"/><circle cx="29" cy="20" r="1.4" fill="currentColor"/><circle cx="24" cy="27" r="1.4" fill="currentColor"/><circle cx="18" cy="29" r="1.4" fill="currentColor"/>',
  acai:        '<path d="M10 22h28a14 14 0 01-28 0z"/><path d="M16 22c0-4 4-8 8-8s8 4 8 8"/>',
};

// img: preencher com data:image/jpeg;base64,... quando a foto real existir
// img: preencher depois

const MENU_RESTAURANTE = [
  {
    id: 'espresso',
    nome: 'Espresso',
    cat: 'cafes',
    preco: 5.00,
    img: 'img/Espresso.jpg',
    popular: false,
    desc: 'Extração curta e encorpada.',
    variedades: 'Simples, Duplo'
  },
  {
    id: 'coado',
    nome: 'Café Coado',
    cat: 'cafes',
    preco: 6.00,
    img: 'img/Cafe_coado.jpg',
    popular: false,
    desc: 'Filtrado na hora com sabor equilibrado.',
    variedades: 'Tradicional, Forte'
  },
  {
    id: 'cappuccino',
    nome: 'Cappuccino',
    cat: 'cafes',
    preco: 8.00,
    img: 'img/Cappuccino.jpg',
    popular: true,
    desc: 'Espuma cremosa e toque de canela.',
    variedades: 'Tradicional, Chocolate, Canela'
  },
  {
    id: 'latte',
    nome: 'Latte',
    cat: 'cafes',
    preco: 9.00,
    img: 'img/Latte.jpg',
    popular: false,
    desc: 'Café suave com bastante leite vaporizado.',
    variedades: 'Baunilha, Caramelo, Avelã'
  },
  {
    id: 'irishcoffee',
    nome: 'Irish Coffee',
    cat: 'cafes',
    preco: 24.00,
    img: 'img/Irish_coffee.jpg',
    popular: false,
    desc: 'Café com uísque irlandês e chantilly.',
    variedades: 'Tradicional, Jameson, Baileys, Zero Álcool'
  },
  {
    id: 'affogato',
    nome: 'Affogato',
    cat: 'cafes',
    preco: 18.00,
    img: 'img/Affogato.jpg',
    popular: true,
    desc: 'Espresso servido com uma bola de sorvete.',
    variedades: 'Baunilha, Chocolate'
  },

  // Bebidas geladas
  {
    id: 'cafegelado',
    nome: 'Café Gelado',
    cat: 'geladas',
    preco: 9.00,
    img: 'img/Cafe_gelado.jpg',
    popular: true,
    desc: 'Café refrescante servido com gelo.',
    variedades: 'Tradicional, Baunilha'
  },
  {
    id: 'suco',
    nome: 'Suco Natural',
    cat: 'geladas',
    preco: 9.00,
    img: 'img/Suco_natural.jpg',
    popular: false,
    desc: 'Preparado na hora com frutas frescas.',
    variedades: 'Laranja, Limão, Abacaxi, Morango'
  },
  {
    id: 'chagelado',
    nome: 'Chá Gelado',
    cat: 'geladas',
    preco: 7.00,
    img: 'img/Cha_gelado.jpg',
    popular: false,
    desc: 'Leve, aromático e refrescante.',
    variedades: 'Limão, Pêssego'
  },
  {
    id: 'agua',
    nome: 'Água',
    cat: 'geladas',
    preco: 4.00,
    img: 'img/Agua.jpg',
    popular: false,
    desc: 'Água mineral gelada.',
    variedades: 'Sem gás, Com gás'
  },
  {
    id: 'sodaitaliana',
    nome: 'Soda Italiana',
    cat: 'geladas',
    preco: 12.00,
    img: 'img/Soda_italiana.jpg',
    popular: true,
    desc: 'Bebida gaseificada, leve e extremamente refrescante.',
    variedades: 'Limão Siciliano, Maçã Verde, Frutas Vermelhas, Blue Curaçao'
  },
  {
    id: 'milkshake',
    nome: 'Milk-shake',
    cat: 'geladas',
    preco: 16.00,
    img: 'img/Milkshake.jpg',
    popular: false,
    desc: 'Sorvete batido com leite, cremoso e irresistível.',
    variedades: 'Chocolate, Morango, Caramelo, Ovomaltine'
  },

  // Padaria
  {
    id: 'croissant',
    nome: 'Croissant',
    cat: 'padaria',
    preco: 8.00,
    img: 'img/Croissant.jpg',
    popular: false,
    desc: 'Massa folhada amanteigada e crocante.',
    variedades: 'Tradicional'
  },
  {
    id: 'paodequeijo',
    nome: 'Pão de Queijo',
    cat: 'padaria',
    preco: 5.00,
    img: 'img/Pao_de_queijo.jpg',
    popular: false,
    desc: 'Quentinho e macio, direto do forno.',
    variedades: 'Tradicional, Recheado com Catupiry'
  },
  {
    id: 'sanduiche',
    nome: 'Sanduíche Natural',
    cat: 'padaria',
    preco: 16.00,
    img: 'img/Sanduiche.jpg',
    popular: false,
    desc: 'Pão integral com recheio leve.',
    variedades: 'Frango, Presunto e Queijo, Vegetariano'
  },
  {
    id: 'torrada',
    nome: 'Torrada',
    cat: 'padaria',
    preco: 9.00,
    img: 'img/Torrada.jpg',
    popular: false,
    desc: 'Pão artesanal tostado na medida certa.',
    variedades: 'Manteiga, Geleia de Morango'
  },
  {
    id: 'coxinha',
    nome: 'Coxinha',
    cat: 'padaria',
    preco: 12.00,
    img: 'img/Coxinha.jpg',
    popular: true,
    desc: 'Crocante e com recheio delicioso.',
    variedades: 'Frango, Calabresa, Carne Seca'
  },
  {
    id: 'waffle',
    nome: 'Waffle',
    cat: 'padaria',
    preco: 18.00,
    img: 'img/Waffles.jpg',
    popular: true,
    desc: 'Waffle artesanal servido quentinho com coberturas especiais.',
    variedades: 'Chocolate, Manteiga, Mel, Frutas Diversas'
  },

  // Doces
  {
    id: 'bolo',
    nome: 'Bolo do Dia',
    cat: 'doces',
    preco: 9.00,
    img: 'img/Bolo.jpg',
    popular: false,
    desc: 'Fatia fresca preparada diariamente.',
    variedades: 'Cenoura, Chocolate, Laranja'
  },
  {
    id: 'cookie',
    nome: 'Cookie',
    cat: 'doces',
    preco: 6.00,
    img: 'img/Cookie.jpg',
    popular: false,
    desc: 'Crocante por fora e macio por dentro.',
    variedades: 'Tradicional, Chocolate'
  },
  {
    id: 'brownie',
    nome: 'Brownie',
    cat: 'doces',
    preco: 8.00,
    img: 'img/Brownie.jpg',
    popular: true,
    desc: 'Brownie de chocolate intenso.',
    variedades: 'Tradicional, Com Sorvete de Baunilha'
  },
  {
    id: 'cheesecake',
    nome: 'Cheesecake',
    cat: 'doces',
    preco: 12.00,
    img: 'img/Chessecake.jpg',
    popular: true,
    desc: 'Base crocante com creme suave.',
    variedades: 'Frutas Vermelhas, Goiabada, Maracujá'
  },
  {
    id: 'pudim',
    nome: 'Pudim',
    cat: 'doces',
    preco: 8.00,
    img: 'img/Pudim.jpg',
    popular: false,
    desc: 'Lisinho, suave e com calda.',
    variedades: 'Tradicional, Calda Extra'
  },
  {
    id: 'torta',
    nome: 'Torta',
    cat: 'doces',
    preco: 10.00,
    img: 'img/Torta.jpg',
    popular: false,
    desc: 'Base crocante com creme suave e geleia.',
    variedades: 'Blueberry, Morango, Maracujá'
  }
];

// ── mapa de ícones por id de item — usado como fallback quando
// não há foto (it.img vazio). Para o restaurante, reaproveita ICONS
// acima. Hospital/fábrica têm o próprio conjunto (ITEM_ICONS), com
// um ícone por item — se um id não estiver mapeado, cai no ícone da
// categoria (iconeCategoria), nunca no café do restaurante.
const ITEM_ICONS = {
  hospital: {
    dipirona:     '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M8 12h8"/>',
    paracetamol:  '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M8 12h8"/>',
    amoxicilina:  '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M8 12h8"/>',
    ibuprofeno:   '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M8 12h8"/>',
    omeprazol:    '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M8 12h8"/>',
    insulina:     '<path d="M18 6l-3-3-9 9-2 6 6-2 9-9z"/><path d="M13.5 8.5l2 2M4 20l3-3"/>',
    soro:         '<path d="M12 2v6M9 5h6"/><path d="M7 8h10l-1.2 11a2 2 0 01-2 1.8H10.2a2 2 0 01-2-1.8L7 8z"/>',
    soroglicosado:'<path d="M12 2v6M9 5h6"/><path d="M7 8h10l-1.2 11a2 2 0 01-2 1.8H10.2a2 2 0 01-2-1.8L7 8z"/>',
    gaze:         '<rect x="4" y="7" width="16" height="10" rx="1.5"/><path d="M9 7v10M15 7v10"/>',
    esparadrapo:  '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
    seringa:      '<path d="M18 6l-3-3-9 9-2 6 6-2 9-9z"/><path d="M13.5 8.5l2 2M4 20l3-3"/>',
    luvasester:   '<path d="M8 3v6l-3 1v9a2 2 0 002 2h8a2 2 0 002-2v-9l-3-1V3"/><path d="M8 3a2 2 0 014 0M12 3a2 2 0 014 0v6"/>',
    algodao:      '<circle cx="8" cy="9" r="4"/><circle cx="15" cy="8" r="3.5"/><circle cx="11" cy="15" r="4.5"/>',
    atadura:      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    refeicao:     '<path d="M7 2v7a4 4 0 004 4v9M7 2v5M9 2v5M7 6h2M17 4c-2 0-3 2-3 4.5S15 13 17 13v9"/>',
    dietaleve:    '<path d="M7 2v7a4 4 0 004 4v9M7 2v5M9 2v5M7 6h2M17 4c-2 0-3 2-3 4.5S15 13 17 13v9"/>',
    dietaliquida: '<path d="M14 12h20l-3 26a3 3 0 01-3 3H20a3 3 0 01-3-3z"/>',
    dietapastosa: '<path d="M14 12h20l-3 26a3 3 0 01-3 3H20a3 3 0 01-3-3z"/>',
    suplemento:   '<path d="M14 12h20l-3 26a3 3 0 01-3 3H20a3 3 0 01-3-3z"/>',
    agua:         '<path d="M14 12h20l-3 26a3 3 0 01-3 3H20a3 3 0 01-3-3z"/>',
    kitbanho:     '<path d="M8 10c0-3 1.8-6 4-6s4 3 4 6"/><rect x="5" y="10" width="14" height="8" rx="2"/><path d="M9 14h.01M12 14h.01M15 14h.01"/>',
    fralda:       '<path d="M4 6h16l-2 12a3 3 0 01-3 2.5H9A3 3 0 016 18L4 6z"/><path d="M4 6a8 4 0 0116 0"/>',
    lencolcama:   '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M3 10h18"/>',
    sabaocloro:   '<path d="M8 10c0-3 1.8-6 4-6s4 3 4 6"/><rect x="5" y="10" width="14" height="8" rx="2"/><path d="M9 14h.01M12 14h.01M15 14h.01"/>',
    alcoolgel:    '<path d="M12 2v6M9 5h6"/><path d="M7 8h10l-1.2 11a2 2 0 01-2 1.8H10.2a2 2 0 01-2-1.8L7 8z"/>',
  },
  fabrica: {
    rolamento:   '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    correia:     '<circle cx="7" cy="12" r="4"/><circle cx="17" cy="12" r="4"/><path d="M7 8a5 5 0 0110 0M7 16a5 5 0 0010 0"/>',
    parafuso:    '<path d="M8 3v18M16 3v18M3 8h5M16 8h5M3 16h5M16 16h5"/>',
    junta:       '<circle cx="12" cy="12" r="9"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
    engrenagem:  '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.6 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.6a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09c0 .68.39 1.28 1 1.51.6.23 1.3.15 1.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06c-.48.52-.56 1.22-.33 1.82.23.6.83 1 1.51 1H21a2 2 0 010 4h-.09c-.68 0-1.28.39-1.51 1z"/>',
    mangueira:   '<path d="M4 6c4 0 4 6 8 6s4-6 8-6M4 18c4 0 4-6 8-6s4 6 8 6"/>',
    fusivel:     '<rect x="9" y="3" width="6" height="18" rx="3"/><path d="M9 9h6M9 15h6"/>',
    filtroar:    '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9h16M4 14h16M9 4v16M14 4v16"/>',
    chavetorque: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>',
    chavefenda:  '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>',
    alicate:     '<path d="M6 3l12 12M18 3L6 15M9 15l-4 4a1.4 1.4 0 002 2l4-4M15 15l4 4a1.4 1.4 0 01-2 2l-4-4"/>',
    furadeira:   '<path d="M3 14l6-6 8 8-3 3-2-2-3 3-6-6z"/><path d="M17 10l4-4"/>',
    trena:       '<circle cx="12" cy="12" r="9"/><path d="M12 3v4M3 12h4"/>',
    multimetro:  '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="4"/><path d="M8 18h8"/>',
    oleo:        '<path d="M9 2h6v4l3 4v10a2 2 0 01-2 2H8a2 2 0 01-2-2V10l3-4z"/><path d="M9 14h6"/>',
    graxa:       '<path d="M9 2h6v4l3 4v10a2 2 0 01-2 2H8a2 2 0 01-2-2V10l3-4z"/><path d="M9 14h6"/>',
    fitaisolante:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    solvente:    '<path d="M9 2h6v4l3 4v10a2 2 0 01-2 2H8a2 2 0 01-2-2V10l3-4z"/><path d="M9 14h6"/>',
    silicone:    '<path d="M9 2h6v4l3 4v10a2 2 0 01-2 2H8a2 2 0 01-2-2V10l3-4z"/><path d="M9 14h6"/>',
    luva:        '<path d="M8 3v6l-3 1v9a2 2 0 002 2h8a2 2 0 002-2v-9l-3-1V3"/><path d="M8 3a2 2 0 014 0M12 3a2 2 0 014 0v6"/>',
    oculos:      '<circle cx="6.5" cy="14" r="3.5"/><circle cx="17.5" cy="14" r="3.5"/><path d="M10 14h4M3 12l1-4h3M21 12l-1-4h-3"/>',
    protetorauricular: '<path d="M4 12a8 8 0 0116 0v5a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2M4 12v5a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2"/>',
    capacete:    '<path d="M4 14a8 6 0 0116 0z"/><path d="M2 14h20"/>',
    mascara:     '<path d="M4 12a8 5 0 0116 0v3a8 5 0 01-16 0z"/><path d="M4 12h16"/>',
    botina:      '<path d="M6 4v9l-3 4v2h15a3 3 0 003-3v-1h-6l-3-3V4z"/>',
  },
};

function iconeFallback(id, sistemaId, cat) {
  if (sistemaId && ITEM_ICONS[sistemaId] && ITEM_ICONS[sistemaId][id]) {
    return ITEM_ICONS[sistemaId][id];
  }
  if (sistemaId && cat) return iconeCategoria(sistemaId, cat);
  return ICONS[id] || ICONS.cafe;
}

// ícones das abas de categoria, por sistema — extraídos fielmente
// dos protótipos aprovados (catalogo-hospital-v2, catalogo-fabrica)
// textos e destaques do hero (T1) por sistema — substituem o texto
// fixo "Sabor de verdade..." e os 3 selos "Grãos selecionados" etc,
// que eram hardcoded no HTML e só faziam sentido para o restaurante.
const HERO_TEXTO = {
  restaurante: 'Sabor de verdade, entregue por um robô simpático até a sua mesa.',
  hospital:    'Solicite medicamentos, materiais ou refeições — entrega feita pelo robô até o quarto do paciente.',
  fabrica:     'Solicite peças, ferramentas ou insumos — entrega direto na linha, sem sair do posto.',
};

const HERO_DESTAQUES = {
  restaurante: [
    { ic: '<circle cx="24" cy="24" r="10"/><path d="M24 14v-4M24 38v-4M14 24h-4M38 24h4"/>', lb: 'Grãos selecionados' },
    { ic: '<path d="M24 8l4 9 10 1-7.5 7 2 10L24 30l-8.5 5 2-10L10 18l10-1z"/>', lb: 'Receitas premiadas' },
    { ic: '<circle cx="24" cy="24" r="14"/><path d="M24 16v8l6 4"/>', lb: 'Entrega rápida' },
  ],
  hospital: [
    { ic: '<path d="M24 14v20M14 24h20"/>', lb: 'Rastreável em tempo real' },
    { ic: '<circle cx="24" cy="24" r="14"/><path d="M24 16v8l6 4"/>', lb: 'Entrega rápida' },
    { ic: '<path d="M24 6l16 8v10c0 10-7 16-16 18-9-2-16-8-16-18V14z"/>', lb: 'Registro seguro' },
  ],
  fabrica: [
    { ic: '<rect x="3" y="4" width="18" height="14" rx="1"/><path d="M8 21h8M12 18v3"/>', lb: 'Estoque monitorado' },
    { ic: '<circle cx="24" cy="24" r="14"/><path d="M24 16v8l6 4"/>', lb: 'Entrega rápida' },
    { ic: '<path d="M12 2L4 6v6c0 5 3.5 9 8 10 4.5-1 8-5 8-10V6z"/>', lb: 'Segurança do posto' },
  ],
};

// rótulos dos 3 números do painel de estatísticas em T1 (.t1-status),
// fiéis a catalogo-hospital-v2 ("leitos ativos"/"itens catálogo"/
// "estoque baixo") e catalogo-fabrica ("postos ativos"/"itens
// catálogo"/"estoque crítico"). Restaurante não usa este painel.
const STATUS_LABELS = {
  hospital: ['leitos ativos', 'itens catálogo', 'estoque baixo'],
  fabrica:  ['postos ativos', 'itens catálogo', 'estoque crítico'],
};

function renderHero(sistemaId) {
  const sub = document.getElementById('t1subTxt');
  if (sub) sub.textContent = HERO_TEXTO[sistemaId] || HERO_TEXTO.restaurante;

  renderStatusPainel(sistemaId);

  // a onda decorativa (.wave1) só existe visualmente no restaurante —
  // nos outros sistemas ela é escondida via CSS (ver camada de
  // identidade em cardapio-hospital.css / cardapio-fabrica.css),
  // então não precisa de lógica aqui além de manter o path coerente
  // com a cor de fundo de cada tema.
}

// painel de 3 números no herói (T1), fiel a .t1-status dos protótipos
// hospital/fábrica. Reaproveita #whyWrap: no restaurante ele mostra
// os 3 selos ("Grãos selecionados" etc — HERO_DESTAQUES); no hospital/
// fábrica ele vira o painel de estatísticas (.t1-status), que exibe
// os MESMOS 3 números que aparecem nos protótipos aprovados.
function renderStatusPainel(sistemaId) {
  const wrap = document.getElementById('whyWrap');
  if (!wrap) return;
  const labels = STATUS_LABELS[sistemaId];

  if (!labels) {
    // restaurante: selos de destaque (comportamento original)
    wrap.className = 'why';
    const destaques = HERO_DESTAQUES[sistemaId] || HERO_DESTAQUES.restaurante;
    wrap.innerHTML = destaques.map(d => `
      <div class="why-i"><div class="ic"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2">${d.ic}</svg></div><div class="lb">${d.lb}</div></div>`).join('');
    return;
  }

  const ativos = Object.keys(MESAS).length;
  const totalItens = MENU.length;
  const baixoEstoque = MENU.filter(it => it.estoque != null && it.estoque <= 10).length;
  const vals = [ativos, totalItens, baixoEstoque];

  wrap.className = 't1-status';
  wrap.innerHTML = labels.map((lb, i) => `
    <div class="t1-stat"><div class="t1-stat-val">${String(vals[i]).padStart(2,'0')}</div><div class="t1-stat-lb">${lb}</div></div>`).join('');
}

const ICONS_CATEGORIA = {
  restaurante: {
    cafes:    '<path d="M9 20h24v9a8 8 0 01-8 8h-8a8 8 0 01-8-8v-9z"/><path d="M33 22h3.5a4.5 4.5 0 010 9H33"/><path d="M15 14c0-1.8 1.5-2 1.5-3.8S15 7 15 7"/><path d="M21.5 14c0-1.8 1.5-2 1.5-3.8S21.5 7 21.5 7"/>',
    geladas:  '<path d="M15 12h18l-2.2 26a2 2 0 01-2 1.8H19.2a2 2 0 01-2-1.8L15 12z"/><path d="M13.5 12h21"/><path d="M24 8v4M20 8v4M28 8v4"/><path d="M17.5 20l13 0M18.3 27l11.4 0"/>',
    padaria:  '<path d="M24 12c6 0 9 3.5 9 7 3.5.5 6 3 6 6.5 0 4-3.5 6.5-8 6.5H17c-4.5 0-8-2.5-8-6.5 0-3.5 2.5-6 6-6.5 0-3.5 3-7 9-7z"/><path d="M15 27.5c1-2 2.5-3 4-3M24 24c1.5 0 3 1 4 2.5M31 25.5c1.2.3 2.2 1 2.8 2"/>',
    doces:    '<path d="M14 23a10 10 0 0120 0"/><path d="M11 23h26l-2.3 12.5a3 3 0 01-3 2.5H16.3a3 3 0 01-3-2.5L11 23z"/><path d="M18 28.5l1.2 5M24 28.5v5M30 28.5l-1.2 5"/><circle cx="24" cy="9" r="2" fill="currentColor" stroke="none"/><path d="M24 13v4"/>',
  },
  hospital: {
    medicamentos: '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M8 12h8"/>',
    curativos:    '<rect x="4" y="7" width="16" height="10" rx="1.5"/><path d="M9 7v10M15 7v10"/>',
    alimentacao:  '<path d="M7 2v7a4 4 0 004 4v9M7 2v5M9 2v5M7 6h2M17 4c-2 0-3 2-3 4.5S15 13 17 13v9"/>',
    higiene:      '<path d="M8 10c0-3 1.8-6 4-6s4 3 4 6"/><rect x="5" y="10" width="14" height="8" rx="2"/><path d="M9 14h.01M12 14h.01M15 14h.01"/>',
  },
  fabrica: {
    pecas:       '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.6 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.6a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09c0 .68.39 1.28 1 1.51.6.23 1.3.15 1.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06c-.48.52-.56 1.22-.33 1.82.23.6.83 1 1.51 1H21a2 2 0 010 4h-.09c-.68 0-1.28.39-1.51 1z"/>',
    ferramentas: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>',
    insumos:     '<path d="M3 3v18h18M7 16l4-6 3 3 5-8"/>',
    epi:         '<path d="M12 2L4 6v6c0 5 3.5 9 8 10 4.5-1 8-5 8-10V6z"/>',
  },
};

function iconeCategoria(sistemaId, cat) {
  return (ICONS_CATEGORIA[sistemaId] && ICONS_CATEGORIA[sistemaId][cat]) || ICONS_CATEGORIA.restaurante.cafes;
}

/* ════════════════════════════════════════════════════
   RESOLUÇÃO DO SISTEMA ATIVO
   Preenche MESAS, MENU e TERMOS a partir de SISTEMAS[id]
   (sistemas-config.js). Roda pela primeira vez em onPronto()
   e de novo em onMudou() se o sistema for trocado (BLOCO 12).

   MESAS/MENU internamente mantêm os MESMOS nomes de campo
   independente do sistema (nome/cor/preco/estoque etc.) para
   o resto do arquivo não precisar saber qual sistema está ativo.
   ════════════════════════════════════════════════════ */

function montarMesas(sistemaId, dadosSistema) {
  const out = {};
  Object.keys(dadosSistema.destinos).forEach(k => {
    const d = dadosSistema.destinos[k];
    out[k] = { nome: d.nome, label: d.corNome, cor: d.corRgb };
  });
  return out;
}

function montarMenu(sistemaId, dadosSistema) {
  if (sistemaId === 'restaurante') return MENU_RESTAURANTE;

  // hospital/fábrica: sistemas-config.js guarda os itens em
  // dadosSistema.catalogo, com campos próprios (estoque, urgente/
  // critico, registro/sku). Convertidos aqui para o formato que
  // o resto do arquivo já sabe usar — sem campo `preco` (o valor
  // some da UI para estes sistemas, por decisão de escopo). estoque/
  // registro/sku são preservados para renderMenuLista/renderMenuGrade
  // desenharem estoque, código de registro (hospital) e SKU (fábrica)
  // fiéis aos protótipos.
  return (dadosSistema.catalogo || []).map(it => ({
    id: it.id,
    nome: it.nome,
    cat: it.cat,
    preco: null, // ausência de preço → UI esconde o campo de valor
    img: it.img || '', // caminho em img/ — ver comentário no catálogo de cada item em sistemas-config.js
    popular: !!(it.urgente || it.critico),
    desc: it.desc || '',
    variedades: '', // catálogo de hospital/fábrica não usa variedades por enquanto
    estoque: typeof it.estoque === 'number' ? it.estoque : null,
    registro: it.registro || '',
    sku: it.sku || '',
  }));
}

function aplicarTemaCor(sistemaId) {
  const link = document.getElementById('linkTema');
  if (link) link.href = 'css/cardapio-' + sistemaId + '.css';
  // remove o traço de ECG (exclusivo do hospital) injetado por
  // renderMenuListaHospital ao trocar de sistema, senão ele persiste
  // visualmente ao voltar para o restaurante/fábrica
  const secHead = document.querySelector('.sec-head');
  if (secHead) {
    const ekg = secHead.querySelector('.sec-ekg');
    const count = secHead.querySelector('.sec-count');
    if (ekg) ekg.remove();
    if (count) count.remove();
  }
  inserirHazard(sistemaId);
}

// faixa "hazard stripe" entre o herói e o corpo de T1 — assinatura
// visual exclusiva da fábrica, fiel a catalogo-fabrica.html. Inserida/
// removida via JS (em vez de fixa no HTML) porque não existe em
// nenhum outro sistema.
function inserirHazard(sistemaId) {
  const hero = document.querySelector('.hero1');
  if (!hero) return;
  const existente = hero.nextElementSibling;
  if (existente && existente.classList.contains('hazard')) existente.remove();
  if (sistemaId === 'fabrica') {
    hero.insertAdjacentHTML('afterend', '<div class="hazard"></div>');
  }
}

function aplicarTextosFixos(dadosSistema) {
  const t = dadosSistema.termos;
  const el = id => document.getElementById(id);
  if (el('secEyebrow')) el('secEyebrow').textContent = 'nosso ' + t.catalogo.toLowerCase();
  if (el('t3Titulo'))   el('t3Titulo').textContent = 'Acompanhar ' + t.solicitacaoPlural.toLowerCase();
  if (el('acTotalLb'))  el('acTotalLb').textContent = 'total do(a) ' + t.destino.toLowerCase();
  // acTotalBar/acTotalVal mostram moeda — some do DOM se o sistema
  // não usa preço (hospital/fábrica), já que "total" não faz
  // sentido sem valor monetário
  const barra = el('acTotalBar');
  if (barra) barra.style.display = dadosSistema.id === 'restaurante' ? '' : 'none';
}

function inicializarSistema(sistemaId, dadosSistema) {
  aplicarTemaCor(sistemaId);
  aplicarTextosFixos(dadosSistema);
  MESAS = montarMesas(sistemaId, dadosSistema);
  MENU = montarMenu(sistemaId, dadosSistema);
  TERMOS = dadosSistema.termos;
  CAT_LABELS = dadosSistema.categoriaLabels;
  catAtual = dadosSistema.categorias[0];
  // zera o carrinho ao trocar de sistema: os ids de item de um
  // catálogo não existem no outro, então manter cart geraria itens
  // "fantasma" que quebram o drawer/glass (it undefined) — cabe ao
  // cliente refazer o pedido no catálogo novo
  cart = {};
  // renderHero depois de MESAS/MENU prontos: o painel de estatísticas
  // (.t1-status, hospital/fábrica) precisa contar mesas e itens
  renderHero(sistemaId);
  renderMesas();
  renderCategorias(sistemaId, dadosSistema);
}


/* ════════════════════════════════════════════════════
   BLOCO 2 — ESTADO
   ════════════════════════════════════════════════════ */

let mesa     = 0;
let telaNow  = 't1';
const SEP    = '###';
let cart     = {};
let pedidoId = 1;
let catAtual = ''; // preenchida em inicializarSistema() a partir do sistema ativo
let pedidos  = [];
let idParaCancelar = null;

function reduceMotion(){ return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

/* /* ════════════════════════════════════════════════════
   BLOCO 3 — TRANSPORTE (MQTT — config em js/config-broker.js)
   ════════════════════════════════════════════════════ */

// Paho MQTT precisa de um client_id único por aba/dispositivo.
// "cardapio_" + número aleatório evita que duas mesas abertas ao
// mesmo tempo derrubem uma a outra (o broker só aceita 1 conexão
// por client_id — se duas abas usarem o mesmo id, a mais nova
// desconecta a mais antiga).
const client = criarClienteMqtt('cardapio');

const badge = document.getElementById('connBadge');

// ── Tópicos que o CARDÁPIO assina (mensagens que ele recebe) ──────
// baseado na Tabela de Assinaturas do documento, linha "Cardápio"
const TOPICOS_ASSINADOS = [
  TOPICOS.CAIXA_CARDAPIO_MESA_LIBERADA,
  TOPICOS.ROBO_CARDAPIO_ROTA,
  TOPICOS.ROBO_CARDAPIO_ENTREGUE,
  // A cozinha também pode cancelar um pedido (botão "excluir" na tela
  // dela). Ela publica no mesmo tópico que o cardápio usa para
  // cancelar (TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO), mas o cardápio
  // nunca assinava esse tópico de volta — por isso o cliente nunca
  // via o pedido virar "cancelado" quando a cozinha cancelava.
  TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO,
];

// Dispara quando a conexão cai sozinha (wifi falhou, broker caiu, etc).
// O Paho não reconecta automático, então fazemos isso manualmente.
client.onConnectionLost = (resposta) => {
  brokerMarcarOffline();
  badge.className = 'offline';
  badge.textContent = 'mqtt: offline · ' + brokerNomeAtual();
  console.warn('MQTT desconectado:', resposta.errorMessage);
  timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs); // tenta de novo (ver config-broker.js)
};

// Dispara toda vez que uma mensagem chega em qualquer tópico assinado
client.onMessageArrived = (mensagem) => {
  let data;
  try {
    data = JSON.parse(mensagem.payloadString);
  } catch (err) {
    console.warn('payload MQTT inválido:', mensagem.payloadString);
    return;
  }

  const topico = mensagem.destinationName;

  // Roteamento por tópico → chama a função de negócio certa.
  // Essas 4 funções já existem prontas mais abaixo no arquivo
  // (BLOCO 11 — ACOMPANHAMENTO); aqui só conectamos os fios.
  if (topico === TOPICOS.ROBO_CARDAPIO_ROTA) {
    onRota(data); // { mesa, id } — pedido saiu para entrega
  }
  else if (topico === TOPICOS.ROBO_CARDAPIO_ENTREGUE) {
    onEntregue(data); // { mesa, id } — pedido chegou na mesa
  }
  else if (topico === TOPICOS.CAIXA_CARDAPIO_MESA_LIBERADA) {
    onMesaLiberada(data); // { mesa } — conta paga, reseta a tela
  }
  else if (topico === TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO) {
    // Este tópico é usado nos dois sentidos: o próprio cardápio
    // publica aqui quando o cliente cancela (motivo:'cliente'), e o
    // broker ecoa a mensagem de volta pra todo mundo, inclusive quem
    // publicou. Se ignorarmos esse eco, cancelarPedido() já tratou
    // o pedido localmente, então só reagimos quando foi a COZINHA
    // que cancelou (motivo:'cozinha').
    if (data.motivo === 'cozinha') {
      onCanceladoPelaCozinha(data); // { mesa, id } — cozinha cancelou
    }
  }
};

// Conecta ao broker. onSuccess só dispara depois que a conexão
// realmente foi aceita pelo servidor.
function conectar() {
  badge.className = 'tentando';
  badge.textContent = 'mqtt: conectando · ' + brokerNomeAtual();
  client.connect(opcoesConexao({
    onSuccess: () => {
      brokerMarcarOnline();
      badge.className = 'online';
      badge.textContent = 'mqtt: online · ' + brokerNomeAtual();

      // assina cada tópico da lista acima
      TOPICOS_ASSINADOS.forEach(t => client.subscribe(t));
    },
    onFailure: (err) => {
      badge.className = 'offline';
      badge.textContent = 'mqtt: falha · ' + brokerNomeAtual();
      console.warn('Falha ao conectar MQTT:', err.errorMessage);
      timerSegundoPlano(conectar, BROKER_CONFIG.reconectarMs);
    },
  }));
}
conectar();

// ── Função de publicação ───────────────────────────────────────────
// Substitui o antigo _publish() do BroadcastChannel. Recebe o mesmo
// objeto de sempre ({ tipo: '...', ...campos }) e decide sozinha em
// qual tópico publicar, baseado no campo "tipo".
function _publish(obj) {
  if (!client.isConnected()) {
    console.warn('MQTT não conectado — mensagem não enviada:', obj);
    return false;
  }

  let topico;
  if (obj.tipo === 'novo_pedido') {
    // dois destinos precisam saber do pedido: cozinha (para preparar/despachar)
    // e caixa (para cobrar) — por isso publicamos nos dois tópicos.
    topico = TOPICOS.CARDAPIO_COZINHA_PEDIDO;
    client.send(topico, JSON.stringify(obj));
    client.send(TOPICOS.CARDAPIO_CAIXA_PEDIDO, JSON.stringify(obj));
    return true;
  }
  else if (obj.tipo === 'pedido_cancelado') {
    topico = TOPICOS.CARDAPIO_COZINHA_CANCELAMENTO;
  }
  else {
    console.warn('tipo de mensagem sem tópico mapeado:', obj.tipo);
    return false;
  }

  client.send(topico, JSON.stringify(obj));
  return true;
}


// Estas 4 funções continuam prontas, só que hoje nada as chama — ficam
// esperando serem acionadas pelo callback de mensagem do MQTT acima.
// (implementações no BLOCO 11 — ACOMPANHAMENTO)

/* ════════════════════════════════════════════════════
   BLOCO 3B — TOASTS
   ════════════════════════════════════════════════════ */

function toast(msg) {
  const tw = document.getElementById('tw');
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg;
  tw.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

/* ════════════════════════════════════════════════════
   BLOCO 4 — COR DA MESA (chip do header)
   ════════════════════════════════════════════════════ */

function setAc(rgb) { document.documentElement.style.setProperty('--mc-current', rgb); }

/* ════════════════════════════════════════════════════
   BLOCO 5 — PASSOS E NAVEGAÇÃO
   ════════════════════════════════════════════════════ */

const STEP_LABELS = { t1: '01 <b>· MESA</b>', t2: '02 <b>· CARDÁPIO</b>', t3: '03 <b>· PEDIDO</b>' };
function updatePassos() { document.getElementById('stepLabel').innerHTML = STEP_LABELS[telaNow]; }

function irPara(id) {
  const doChange = () => {
    const de = document.getElementById(telaNow);
    de.classList.add('out');
    setTimeout(() => de.classList.remove('vis','out'), 260);
    document.getElementById(id).classList.add('vis');
    telaNow = id;
    updatePassos();
    syncCarr();
    if (id !== 't2') fecharDrawer();
  };
  if (document.startViewTransition && !reduceMotion()) document.startViewTransition(doChange);
  else doChange();
}
function irT2(){ if (mesa) irPara('t2'); }
function irT1(){
  if (pedidos.length > 0) {
    toast('feche a conta no caixa para trocar de mesa');
    return;
  }
  irPara('t1');
}
function irT3(){ irPara('t3'); }

function atualizarBtnV() {
  const btn = document.getElementById('btnV');
  if (!btn) return;
  const bloqueado = pedidos.length > 0;
  btn.classList.toggle('bloqueado', bloqueado);
  btn.title = bloqueado ? 'feche a conta no caixa para trocar de mesa' : '';
}

/* ════════════════════════════════════════════════════
   BLOCO 6 — MESA
   ════════════════════════════════════════════════════ */

// ícone de leito (hospital) e de posto (fábrica), fiel aos protótipos
// catalogo-hospital-v2 (.bm-ic maca) e catalogo-fabrica (.bm-ic bancada)
const BM_ICON = {
  hospital: '<path d="M3 18v-6a2 2 0 012-2h14a2 2 0 012 2v6M3 18v2M21 18v2M3 12V7a1 1 0 011-1h5v6"/>',
  fabrica:  '<rect x="3" y="4" width="18" height="14" rx="1"/><path d="M8 21h8M12 18v3"/>',
};

function renderMesas() {
  const wrap = document.getElementById('mesasWrap');
  const sistemaId = ServeBotSistema.atual();
  const comIcone = sistemaId === 'hospital' || sistemaId === 'fabrica';
  wrap.innerHTML = Object.keys(MESAS).map(n => {
    const cfg = MESAS[n];
    return `<button class="bm" style="--mc:${cfg.cor}" id="bm${n}">
      <div class="bm-dot"></div>
      ${comIcone ? `<div class="bm-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${BM_ICON[sistemaId]}</svg></div>` : ''}
      <div class="bm-info">
        <div class="bm-nome">${cfg.nome}</div>
        <div class="bm-cor">${cfg.label}</div>
      </div>
      <div class="bm-ck">✓</div>
    </button>`;
  }).join('');
}

// Delegação de evento — as .bm são recriadas a cada troca de sistema.
document.getElementById('mesasWrap').addEventListener('click', (e) => {
  const btn = e.target.closest('.bm');
  if (btn) selMesa(Number(btn.id.replace('bm', '')));
});

function selMesa(n) {
  mesa = n;
  const cfg = MESAS[n];
  setAc(cfg.cor);
  document.querySelectorAll('.bm').forEach(b => b.classList.remove('sel'));
  document.getElementById('bm' + n).classList.add('sel');
  document.getElementById('btnAv').disabled = false;
  document.getElementById('t1t').textContent = cfg.nome + ' · ' + cfg.label;
  const chip = document.getElementById('chip');
  chip.textContent = cfg.nome + ' · ' + cfg.label;
  chip.classList.remove('vis'); void chip.offsetWidth; chip.classList.add('vis');
}

/* ════════════════════════════════════════════════════
   BLOCO 7 — RENDERIZAR CARDÁPIO
   ════════════════════════════════════════════════════ */

// CAT_LABELS era fixo (só restaurante); agora vem de
// SISTEMAS[ativo].categoriaLabels, preenchido em inicializarSistema().
let CAT_LABELS = {};

function renderCategorias(sistemaId, dadosSistema) {
  const wrap = document.getElementById('catCircles');
  const vb = sistemaId === 'restaurante' ? '0 0 48 48' : '0 0 24 24';
  wrap.innerHTML = dadosSistema.categorias.map((cat, i) => `
    <div class="cc${i===0?' on':''}" data-cat="${cat}">
      <div class="cc-ring"><svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${iconeCategoria(sistemaId, cat)}</svg></div>
      <div class="cc-label">${CAT_LABELS[cat] || cat}</div>
    </div>`).join('');
}

// Delegação de evento no container pai — funciona mesmo quando as
// .cc são recriadas dinamicamente (renderCategorias substitui o
// innerHTML, mas o listener continua no #catCircles, que nunca muda).
document.getElementById('catCircles').addEventListener('click', (e) => {
  const btn = e.target.closest('.cc');
  if (btn) selecionarCat(btn.dataset.cat);
});

function selecionarCat(cat) {
  catAtual = cat;
  document.querySelectorAll('.cc').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
  document.getElementById('secTitle').textContent = CAT_LABELS[cat] || cat;
  renderMenu();
}

// renderMenu roteia para a função de renderização certa conforme o
// sistema ativo — cada uma gera uma estrutura HTML diferente (grid
// de cards no restaurante, lista de linhas no hospital/fábrica),
// fiel aos protótipos aprovados. Todas mantêm os MESMOS ids
// (ci-{id}, q-{id}) para a lógica de clique/badge abaixo continuar
// funcionando sem saber qual sistema está ativo.
function renderMenu() {
  const sistemaId = ServeBotSistema.atual();
  if (sistemaId === 'hospital') renderMenuListaHospital();
  else if (sistemaId === 'fabrica') renderMenuGradeFabrica();
  else renderMenuGrade();
  sincronizarBadgesMenu();
}

function sincronizarBadgesMenu() {
  MENU.forEach(it => {
    const total = varTotal(it.id);
    const qEl = document.getElementById('q-'+it.id); if (qEl){ qEl.textContent=total; qEl.classList.toggle('on', total>0); }
    const cEl = document.getElementById('ci-'+it.id); if (cEl) cEl.classList.toggle('on', total>0);
  });
}

// ── restaurante: grid de cards com foto ───────────────────────────
function renderMenuGrade() {
  const g = document.getElementById('grade');
  const itens = MENU.filter(it => it.cat === catAtual);
  g.innerHTML = itens.map((it,i) => `
    <div class="card" id="ci-${it.id}" style="animation-delay:${i*40}ms">
      <div class="card-photo${it.img?' has-img':''}" data-cat="${it.cat}" ${it.img?`style="background-image:url('${it.img}')"`:''}>
        ${it.popular?'<span class="card-tag">mais pedido</span>':''}
        <span class="card-badge" id="q-${it.id}">0</span>
      </div>
      <div class="card-body">
        <div class="card-nome">${it.nome}</div>
        <div class="card-desc">${it.desc}</div>
        ${it.preco != null ? `<div class="card-preco">${fmtValorItem(it.preco)}</div>` : ''}
      </div>
    </div>`).join('');
  itens.forEach(it => document.getElementById('ci-'+it.id).addEventListener('click', () => abrirVar(it.id)));
}

// limiar de estoque baixo/crítico usado tanto na lista do hospital
// quanto na grade da fábrica, para pintar a barra/estoque de vermelho
const ESTOQUE_BAIXO = 10;

// ── hospital: lista de linhas fiel a catalogo-hospital-v2.html ────
// item-mk (marcador lateral), item-foto, número de registro,
// descrição, estoque com barra de progresso, badge de quantidade.
// O cabeçalho de seção (#secTitle/#secEyebrow) já existe fixo no
// HTML — aqui só injeta o traço de ECG decorativo (.sec-ekg) e o
// contador de itens (.sec-count), únicos elementos extras do
// protótipo que o cabeçalho fixo não tinha.
function renderMenuListaHospital() {
  const secHead = document.getElementById('secHead') || document.querySelector('.sec-head');
  if (secHead && !secHead.querySelector('.sec-ekg')) {
    secHead.insertAdjacentHTML('beforeend', `
      <svg class="sec-ekg" viewBox="0 0 88 28" preserveAspectRatio="xMidYMid meet">
        <path d="M-4,14 L18,14 L23,14 L27,6 L32,22 L37,2 L42,24 L47,14 L55,14 L92,14"/>
        <circle cx="37" cy="2" r="1.6"/>
      </svg>
      <div class="sec-count" id="secCount"></div>`);
  }

  const g = document.getElementById('grade');
  const itens = MENU.filter(it => it.cat === catAtual);
  const destino = MESAS[mesa] ? MESAS[mesa].nome : '';
  const secCount = document.getElementById('secCount');
  if (secCount) secCount.textContent = `${itens.length} ${itens.length===1?'item':'itens'}${destino?' · '+destino:''}`;

  g.innerHTML = `<div class="lista">` + itens.map((it,i) => {
    const baixo = it.estoque != null && it.estoque <= ESTOQUE_BAIXO;
    const pct = it.estoque != null ? Math.max(4, Math.min(100, Math.round(it.estoque))) : 0;
    return `
    <div class="item" id="ci-${it.id}" style="animation-delay:${i*40}ms">
      <div class="item-mk"></div>
      <div class="item-foto"${it.img?` style="background-image:url('${it.img}')"`:''}></div>
      <div class="item-body">
        <div class="item-top">
          <div class="item-nome">${it.nome}</div>
          ${it.registro ? `<span class="item-reg">REG. ${it.registro}</span>` : ''}
          ${it.popular ? `<div class="item-urg">Urgente</div>` : ''}
        </div>
        <div class="item-desc">${it.desc}</div>
        ${it.estoque != null ? `
        <div class="item-meta">
          <span class="item-estoque${baixo?' baixo':''}">${it.estoque} disponíveis</span>
          <div class="item-bar"><div class="item-bar-fill${baixo?' baixo':''}" style="width:${pct}%"></div></div>
        </div>` : ''}
      </div>
      <div class="item-qtd-badge" id="q-${it.id}">0</div>
    </div>`;
  }).join('') + `</div>
  <div class="footer">
    <div class="footer-l"><span class="vital"></span>última sincronização · agora</div>
    <div class="footer-r"><span>terminais ativos <b>${Object.keys(MESAS).length}</b></span></div>
  </div>`;
  itens.forEach(it => document.getElementById('ci-'+it.id).addEventListener('click', () => abrirVar(it.id)));
}

// ── fábrica: grade de cards fiel a catalogo-fabrica.html ──────────
// card-photo com ícone técnico, tag "crítico", SKU visível, badge de
// quantidade; card-body com nome, descrição, estoque e minigráfico
// de barras decorativo.
function renderMenuGradeFabrica() {
  const g = document.getElementById('grade');
  const itens = MENU.filter(it => it.cat === catAtual);
  const destino = MESAS[mesa] ? MESAS[mesa].nome : '';

  // #secCount fica dentro do .sec-head fixo do HTML, ao lado de
  // #secTitle — mesmo padrão usado no hospital (ver renderMenuListaHospital)
  const secHead = document.querySelector('.sec-head');
  let secCount = document.getElementById('secCount');
  if (secHead && !secCount) {
    secHead.insertAdjacentHTML('beforeend', `<div class="sec-count" id="secCount"></div>`);
    secCount = document.getElementById('secCount');
  }
  if (secCount) secCount.textContent = `${itens.length} ${itens.length===1?'ITEM':'ITENS'}${destino?' · '+destino.toUpperCase():''}`;

  g.innerHTML = `<div class="grade-fabrica">` + itens.map((it,i) => {
    const critico = it.estoque != null && it.estoque <= ESTOQUE_BAIXO;
    // alturas pseudo-aleatórias mas estáveis (derivadas do id) para o
    // minigráfico decorativo .card-bars, igual ao protótipo
    const bars = [4,9,6,11,3].map((h,j) => `<span style="height:${((h + (it.id.charCodeAt(j%it.id.length)%5))%13)+3}px"></span>`).join('');
    return `
    <div class="card" id="ci-${it.id}" style="animation-delay:${i*40}ms">
      <div class="card-photo${it.img?' has-img':''}"${it.img?` style="background-image:url('${it.img}')"`:''}>
        ${critico ? '<span class="card-tag">crítico</span>' : ''}
        <svg class="card-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">${iconeFallback(it.id, 'fabrica', it.cat)}</svg>
        ${it.sku ? `<span class="card-sku">SKU·${it.sku}</span>` : ''}
        <span class="card-badge" id="q-${it.id}">0</span>
      </div>
      <div class="card-body">
        <div class="card-nome">${it.nome}</div>
        <div class="card-desc">${it.desc}</div>
        <div class="card-foot">
          ${it.estoque != null ? `<div class="card-estoque${critico?' baixo':''}">${String(it.estoque).padStart(2,'0')} EM ESTOQUE</div>` : '<span></span>'}
          <div class="card-bars">${bars}</div>
        </div>
      </div>
    </div>`;
  }).join('') + `</div>`;
  itens.forEach(it => document.getElementById('ci-'+it.id).addEventListener('click', () => abrirVar(it.id)));
}

function itemVars(id) {
  const item = MENU.find(i => i.id === id);
  if (!item) return [];

  // Se as variedades estiverem como texto:
  // "Tradicional, Forte"
  if (typeof item.variedades === "string" && item.variedades.trim()) {
    return item.variedades.split(",").map(v => v.trim());
  }

  // Se já forem um array:
  // ["Tradicional", "Forte"]
  if (Array.isArray(item.variedades) && item.variedades.length) {
    return item.variedades;
  }

  // Hospital/fábrica não têm "sabores" — o item em si já é a unidade
  // do pedido, então usa uma única linha de quantidade (rótulo por
  // TERMOS.unidade, ex. "unidades"/"caixas") em vez de ficar vazio,
  // que deixava impossível adicionar o item ao pedido.
  if (item.preco == null) {
    return [(TERMOS && TERMOS.unidade) || 'quantidade'];
  }

  return [];
}
function varTotal(id) { return itemVars(id).reduce((s,v) => s + (cart[id+SEP+v]||0), 0); }

/* ════════════════════════════════════════════════════
   BLOCO 8 — DETALHE DO ITEM (liquid glass + morph)
   ════════════════════════════════════════════════════ */

function preencherVar(it) {
  const bg = document.getElementById('glassBg');
  bg.classList.toggle('has-img', !!it.img);
  bg.style.backgroundImage = it.img ? `url('${it.img}')` : '';
  document.getElementById('glassIc').innerHTML = it.img ? '' : iconeFallback(it.id, ServeBotSistema.atual(), it.cat);

  const bgPhoto = document.getElementById('glassBgPhoto');
  bgPhoto.style.backgroundImage = it.img ? `url('${it.img}')` : 'linear-gradient(165deg,#4A3420,#1D140C)';

  document.getElementById('vNome').textContent  = it.nome;
  document.getElementById('vDesc').textContent  = it.desc;
  document.getElementById('vPreco').textContent = it.preco != null ? (fmtValorItem(it.preco) + ' / unidade') : '';

  const vars = itemVars(it.id);
  // item sem preço (hospital/fábrica) e uma única linha de variedade
  // = não há "sabores" de verdade, é só quantidade do próprio item.
  // Nesse caso o hint muda e a linha some o rótulo de nome repetido.
  const somenteQtd = it.preco == null && vars.length === 1;
  const hint = document.getElementById('vHint');
  if (hint) hint.textContent = somenteQtd ? 'escolha a quantidade' : 'escolha a variedade e quantidade';

  document.getElementById('vItens').innerHTML = vars.map(v => {
    const ck = it.id + SEP + v; const n = cart[ck] || 0;
    return `<div class="sv-row${n>0?' on':''}" id="svr-${ck}">
      <span class="sv-var">${somenteQtd ? 'Quantidade' : v}</span>
      <div class="sv-ctrl">
        <button class="svb m" data-ck="${ck}" data-d="-1">−</button>
        <span class="svn${n>0?' on':''}" id="svn-${ck}">${n}</span>
        <button class="svb p" data-ck="${ck}" data-d="1">+</button>
      </div></div>`;
  }).join('');
  document.getElementById('vItens').querySelectorAll('.svb').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); altVar(btn.dataset.ck, parseInt(btn.dataset.d)); });
  });
  document.getElementById('bkV').classList.add('vis');
}

function abrirVar(id) {
  const it = MENU.find(x => x.id === id); if (!it) return;
  const cardPhotoEl = document.querySelector('#ci-'+id+' .card-photo');
  const glassBgEl = document.getElementById('glassBg');
  if (document.startViewTransition && cardPhotoEl && !reduceMotion()) {
    cardPhotoEl.style.viewTransitionName = 'morph-plate';
    const vt = document.startViewTransition(() => {
      preencherVar(it);
      glassBgEl.style.viewTransitionName = 'morph-plate';
      cardPhotoEl.style.viewTransitionName = '';
    });
    vt.finished.finally(() => { glassBgEl.style.viewTransitionName = ''; });
  } else preencherVar(it);
}
function fecharVar(){ document.getElementById('bkV').classList.remove('vis'); }

function altVar(ck, d) {
  cart[ck] = Math.max(0, (cart[ck]||0) + d);
  const n = cart[ck];
  const nEl = document.getElementById('svn-'+ck); if (nEl){ nEl.textContent=n; nEl.classList.toggle('on', n>0); }
  const rEl = document.getElementById('svr-'+ck); if (rEl) rEl.classList.toggle('on', n>0);
  const id = ck.split(SEP)[0];
  const total = varTotal(id);
  const qEl = document.getElementById('q-'+id); if (qEl){ qEl.textContent=total; qEl.classList.toggle('on', total>0); }
  const cEl = document.getElementById('ci-'+id); if (cEl) cEl.classList.toggle('on', total>0);
  syncCarr();
}

/* ════════════════════════════════════════════════════
   BLOCO 9 — CARRINHO E GAVETA
   ════════════════════════════════════════════════════ */

function calcTotal() {
  return Object.entries(cart).reduce((s,[ck,v]) => {
    const it = MENU.find(x => x.id === ck.split(SEP)[0]);
    return s + (it && it.preco != null ? it.preco*v : 0);
  }, 0);
}
function totalItens(){ return Object.values(cart).reduce((s,v)=>s+v,0); }
function fmtBRL(v){ return 'R$ ' + v.toFixed(2).replace('.',','); }
// Retorna a linha de valor formatada, ou '' se o sistema ativo não
// usa preço (hospital/fábrica) — usar no lugar de fmtBRL sempre que
// o valor vier diretamente de um item do MENU (it.preco).
function fmtValorItem(preco){ return preco != null ? fmtBRL(preco) : ''; }

function syncCarr() {
  const t = totalItens();
  const hb = document.getElementById('hambBadge');
  const wasOn = hb.classList.contains('on');
  hb.textContent = t;
  hb.classList.toggle('on', t>0);
  if (t>0 && !wasOn) { hb.classList.remove('on'); void hb.offsetWidth; hb.classList.add('on'); }
  if (document.getElementById('drawer').classList.contains('vis')) renderDrawer();
}

function renderDrawer() {
  const cfg = MESAS[mesa];
  document.getElementById('drawerMesa').textContent = cfg ? (cfg.nome+' · '+cfg.label) : '';
  const entradas = Object.entries(cart).filter(([,v])=>v>0);
  const lista = document.getElementById('drawerLista');
  const vazio = document.getElementById('drawerEmpty');
  const btn   = document.getElementById('drawerEnviar');
  if (!entradas.length) { lista.innerHTML=''; vazio.style.display='flex'; btn.disabled=true; }
  else {
    vazio.style.display='none'; btn.disabled=false;
    const sistemaId = ServeBotSistema.atual();
    lista.innerHTML = entradas.map(([ck,v],i) => {
      const [id,variedade] = ck.split(SEP);
      const it = MENU.find(x=>x.id===id);
      if (!it) return ''; // item de outro sistema/catálogo — não deveria acontecer (cart é zerado ao trocar de sistema), mas evita crash
      const bg = it.img ? `style="background-image:url('${it.img}')"` : '';
      const icon = it.img ? '' : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${iconeFallback(it.id, sistemaId, it.cat)}</svg>`;
      const emClass = it.img ? 'dl-em has-img' : 'dl-em';
      // hospital/fábrica não têm preço (it.preco===null) nem
      // "sabores" reais — a variedade única gerada por itemVars()
      // vira apenas o rótulo da linha, sem repetir "Quantidade"
      const varLabel = it.preco == null ? '' : variedade;
      const subEl = it.preco != null ? `<span class="dl-sub">${fmtBRL(it.preco*v)}</span>` : '';
      return `<div class="dl-item" style="animation-delay:${i*30}ms">
        <div class="${emClass}" ${bg}>${icon}</div>
        <div><div class="dl-nome">${it.nome}</div>${varLabel ? `<div class="dl-var">${varLabel}</div>` : ''}</div>
        <span class="dl-qt">× ${v}</span>${subEl}
      </div>`;
    }).join('');
  }
  document.getElementById('drawerTotal').textContent = fmtBRL(calcTotal());
  // hospital/fábrica não usam preço — some a linha de total em vez
  // de mostrar "R$ 0,00" (que não faz sentido nesses sistemas)
  const totalRow = document.getElementById('drawerTotalRow');
  if (totalRow) totalRow.style.display = temPreco() ? 'flex' : 'none';
}

// true no restaurante (usa preço), false no hospital/fábrica —
// centraliza a checagem usada em vários pontos da UI do carrinho
function temPreco() {
  return MENU.length > 0 && MENU[0].preco != null;
}
function abrirDrawer(){ renderDrawer(); document.getElementById('drawer').classList.add('vis'); document.getElementById('drawerOv').classList.add('vis'); }
function fecharDrawer(){ document.getElementById('drawer').classList.remove('vis'); document.getElementById('drawerOv').classList.remove('vis'); }

function limpar() {
  cart = {};
  MENU.forEach(it => {
    const q = document.getElementById('q-'+it.id); if (q){ q.textContent='0'; q.classList.remove('on'); }
    const c = document.getElementById('ci-'+it.id); if (c) c.classList.remove('on');
  });
  syncCarr();
}

/* ════════════════════════════════════════════════════
   BLOCO 10 — ENVIO DO PEDIDO
   ════════════════════════════════════════════════════ */

function enviar() {
  fecharDrawer();
  const comPreco = temPreco();
  const itensList = Object.entries(cart).filter(([,v])=>v>0).map(([ck,v]) => {
    const [id,variedad] = ck.split(SEP);
    const it = MENU.find(x=>x.id===id);
    // hospital/fábrica: sem preço e sem "sabor" real — var/subtotal
    // ficam vazios/zerados em vez de "Quantidade"/NaN, tanto na tela
    // quanto no payload MQTT publicado para cozinha/central
    return {
      id, nome: it.nome,
      var: comPreco ? variedad : '',
      qtd: v,
      preco: it.preco,
      subtotal: comPreco ? it.preco*v : 0,
    };
  });
  const itensStr = itensList.map(i => i.nome + (i.var ? ' ('+i.var+')' : '') + (i.qtd>1?' x'+i.qtd:''));
  const idPedido = String(pedidoId++).padStart(3,'0');
  const total = calcTotal();

  _publish({
    tipo: 'novo_pedido',
    mesa, id: idPedido,
    itens: itensList,
    itens_str: itensStr.join(', '),
    itens_detalhe: itensList,
    total,
  });
  pedidos.push({ id:idPedido, mesa, itens:itensStr, itens_detalhe:itensList, total, status:'aguardando', ts:Date.now() });

  document.getElementById('ovS').classList.add('vis');
  setTimeout(() => {
    document.getElementById('ovS').classList.remove('vis');
    limpar(); renderPedidos(); irT3();
  }, T_SUCESSO);
}

/* ════════════════════════════════════════════════════
   BLOCO 11 — ACOMPANHAMENTO (T3)
   ════════════════════════════════════════════════════ */

// STATUS_INFO é uma função (não objeto fixo) porque o texto depende
// da terminologia do sistema ativo (TERMOS.origem, TERMOS.destino).
function statusInfo() {
  return {
    aguardando: { txt:`na fila do(a) ${TERMOS.origem.toLowerCase()}`, passo:1 },
    a_caminho:  { txt:`robô a caminho do(a) seu(sua) ${TERMOS.destino.toLowerCase()}`, passo:2 },
    entregue:   { txt:'entregue com sucesso!', passo:3 },
    cancelado:  { txt:'cancelado', passo:0 },
  };
}

function renderPedidos() {
  const wrap = document.getElementById('acList');
  const totalGeral = pedidos.filter(p=>p.status!=='cancelado').reduce((s,p)=>s+p.total,0);
  document.getElementById('acTotalVal').textContent = fmtBRL(totalGeral);
  // barra de total só existe no restaurante (usa preço) — em
  // hospital/fábrica fica sempre oculta, independente de haver
  // pedidos, senão volta a aparecer com "R$ 0,00" a cada renderização
  document.getElementById('acTotalBar').style.display = (pedidos.length && temPreco()) ? 'flex' : 'none';
  atualizarBtnV();
  if (!pedidos.length) { wrap.innerHTML = `<div class="ac-vazio">nenhum pedido ainda</div>`; return; }
  wrap.innerHTML = pedidos.slice().reverse().map((p,i) => {
    const info = statusInfo()[p.status];
    const podeCancelar = p.status==='aguardando' || p.status==='a_caminho';
    const cancelado = p.status==='cancelado';
    return `<div class="ac-card${cancelado?' ac-cancelado':''}" style="animation-delay:${i*60}ms" onclick="abrirDetalhePedido('${p.id}')">
      <div class="ac-card-head"><span class="ac-id">#${p.id}</span>
        ${podeCancelar?`<button class="ac-x" onclick="event.stopPropagation();pedirConfirmacaoCancelar('${p.id}')">✕ cancelar</button>`:''}
      </div>
      <div class="ac-steps">
        <div class="ac-step${info.passo>1?' done':''}${info.passo===1?' on':''}"><span class="ac-dot"></span><span>enviado</span></div>
        <div class="ac-step${info.passo>2?' done':''}${info.passo===2?' on':''}"><span class="ac-dot"></span><span>a caminho</span></div>
        <div class="ac-step${info.passo>3?' done':''}${info.passo===3?' on':''}"><span class="ac-dot"></span><span>entregue</span></div>
      </div>
      <div class="ac-status">${info.txt}</div>
    </div>`;
  }).join('');
}

function abrirDetalhePedido(id) {
  const p = pedidos.find(x=>x.id===id); if (!p) return;
  const info = statusInfo()[p.status];
  document.getElementById('detId').textContent = '#'+p.id;
  const statusEl = document.getElementById('detStatus');
  statusEl.textContent = info.txt;
  statusEl.classList.toggle('cancelado', p.status==='cancelado');
  document.getElementById('detMesa').textContent = TERMOS.destino.toLowerCase()+' '+p.mesa;

  const lista = document.getElementById('detLista');
  if (p.itens_detalhe && p.itens_detalhe.length) {
    lista.innerHTML = p.itens_detalhe.map(it => `
      <div class="det-item">
        <div>
          <div class="det-item-nome">${it.nome}</div>
          ${temPreco() && it.var ? `<div class="det-item-var">${it.var}</div>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px">
          <span class="det-item-qt">× ${it.qtd}</span>
          ${temPreco() ? `<span class="det-item-sub">${fmtBRL(it.subtotal)}</span>` : ''}
        </div>
      </div>`).join('');
  } else {
    lista.innerHTML = (p.itens||[]).map(txt => `
      <div class="det-item"><div class="det-item-nome">${txt}</div></div>`).join('');
  }
  // total geral do pedido só faz sentido com preço (restaurante) —
  // hospital/fábrica não mostram esse rodapé
  const detTotalRow = document.getElementById('detTotalRow');
  if (detTotalRow) detTotalRow.style.display = temPreco() ? 'flex' : 'none';
  document.getElementById('detTotal').textContent = fmtBRL(p.total);
  document.getElementById('bkDetalhe').classList.add('vis');
}
function fecharDetalhePedido(){ document.getElementById('bkDetalhe').classList.remove('vis'); }

function pedirConfirmacaoCancelar(id) {
  const p = pedidos.find(x=>x.id===id); if (!p) return;
  idParaCancelar = id;
  document.getElementById('confId').textContent = '#'+id;
  document.getElementById('bkConfirmCancel').classList.add('vis');
}
function fecharConfirmacaoCancelar(){ idParaCancelar=null; document.getElementById('bkConfirmCancel').classList.remove('vis'); }

function cancelarPedido() {
  const p = pedidos.find(x=>x.id===idParaCancelar);
  if (!p) { fecharConfirmacaoCancelar(); return; }
  _publish({ tipo: 'pedido_cancelado', mesa: p.mesa, id: p.id, motivo: 'cliente' });
  p.status = 'cancelado';
  fecharConfirmacaoCancelar(); renderPedidos(); toast('pedido cancelado');
}
function novoPedido(){ irT2(); }

// As 4 funções abaixo são chamadas pelo callback de mensagem do MQTT
// (definido no BLOCO 3), uma vez que você mapear tópico → tipo de mensagem.
// Hoje nada as dispara automaticamente.
function onRota(data) {
  const p = data.id
    ? pedidos.find(x=>x.id===data.id)
    : pedidos.find(x=>x.mesa===data.mesa && (x.status==='aguardando'));
  if (!p || data.mesa!==p.mesa) return;
  p.status='a_caminho'; renderPedidos(); toast('o robô está a caminho!');
}
function onEntregue(data) {
  const p = data.id
    ? pedidos.find(x=>x.id===data.id)
    : pedidos.find(x=>x.mesa===data.mesa && (x.status==='a_caminho' || x.status==='aguardando'));
  if (!p || data.mesa!==p.mesa) return;
  p.status='entregue'; renderPedidos(); toast(`${TERMOS.solicitacao.toLowerCase()} entregue!`);
}
function onMesaLiberada(data) {
  if (!mesa || data.mesa!==mesa) return;
  toast(`${TERMOS.destino.toLowerCase()} liberado(a) — sessão reiniciada`);
  pedidos=[]; mesa=0; limpar();
  document.querySelectorAll('.bm').forEach(b=>b.classList.remove('sel'));
  document.getElementById('btnAv').disabled = true;
  document.getElementById('t1t').textContent = 'Bem-vindo!';
  document.getElementById('chip').classList.remove('vis');
  atualizarBtnV();
  irT1();
}
function onCanceladoPelaCozinha(data) {
  const p = data.id
    ? pedidos.find(x=>x.id===data.id)
    : pedidos.find(x=>x.mesa===data.mesa && x.status!=='cancelado' && x.status!=='entregue');
  if (!p || data.mesa!==p.mesa || p.status==='cancelado') return;
  p.status='cancelado'; renderPedidos(); toast(`${TERMOS.solicitacao.toLowerCase()} cancelado(a) pelo(a) ${TERMOS.origem.toLowerCase()}`);
}

/* ════════════════════════════════════════════════════
   BLOCO 12 — INICIALIZAÇÃO E EVENTOS
   ════════════════════════════════════════════════════ */

// (clique nas mesas agora é feito por delegação de evento em
// #mesasWrap, ver renderMesas() no BLOCO 6 — não precisa mais
// registrar aqui, já que os botões são gerados dinamicamente)
document.getElementById('btnAv').addEventListener('click', irT2);
document.getElementById('btnV').addEventListener('click', irT1);
// (clique nas categorias agora é feito por delegação de evento em
// #catCircles, ver renderCategorias() no BLOCO 7 — não precisa mais
// registrar aqui, já que as .cc são geradas dinamicamente)
document.getElementById('vClose').addEventListener('click', fecharVar);
document.getElementById('vOk').addEventListener('click', fecharVar);
document.getElementById('bkV').addEventListener('click', e => { if (e.target===document.getElementById('bkV')) fecharVar(); });
document.getElementById('hambBtn').addEventListener('click', abrirDrawer);
document.getElementById('drawerClose').addEventListener('click', fecharDrawer);
document.getElementById('drawerOv').addEventListener('click', fecharDrawer);
document.getElementById('drawerEnviar').addEventListener('click', enviar);
document.getElementById('acNovo').addEventListener('click', novoPedido);
document.getElementById('confVoltar').addEventListener('click', fecharConfirmacaoCancelar);
document.getElementById('confOk').addEventListener('click', cancelarPedido);
document.getElementById('bkConfirmCancel').addEventListener('click', e => { if (e.target===document.getElementById('bkConfirmCancel')) fecharConfirmacaoCancelar(); });
document.getElementById('detClose').addEventListener('click', fecharDetalhePedido);
document.getElementById('bkDetalhe').addEventListener('click', e => { if (e.target===document.getElementById('bkDetalhe')) fecharDetalhePedido(); });

/* Abre a gaveta de pedido automaticamente quando o celular vira para paisagem */
const mqLandscape = window.matchMedia('(orientation: landscape)');
function handleOrientationChange(e) {
  if (e.matches) abrirDrawer();
}
mqLandscape.addEventListener('change', handleOrientationChange);
if (mqLandscape.matches) abrirDrawer();

// A partir daqui, tudo depende de saber qual sistema está ativo
// (MESAS/MENU/TERMOS preenchidos). onPronto() dispara assim que o
// sistema-runtime.js resolve isso — ou pelo valor retido no broker,
// ou pelo padrão "restaurante" depois de um timeout de segurança.
ServeBotSistema.onPronto((sistemaId, dadosSistema) => {
  inicializarSistema(sistemaId, dadosSistema);
  renderMenu();
  atualizarBtnV();
});

// Se alguém trocar de sistema enquanto esta tela já está aberta
// (ex: mudou no controle-sistema.html), recomeça do zero: volta
// pra T1, limpa carrinho/pedidos da sessão anterior (que pertencem
// a outro sistema) e recarrega tudo com os novos dados.
ServeBotSistema.onMudou((sistemaId, dadosSistema) => {
  inicializarSistema(sistemaId, dadosSistema);
  cart = {};
  pedidos = [];
  mesa = 0;
  document.getElementById('btnAv').disabled = true;
  document.getElementById('chip').classList.remove('vis');
  atualizarBtnV();
  renderMenu();
  irT1();
});
