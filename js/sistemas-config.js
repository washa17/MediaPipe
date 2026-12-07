/* ════════════════════════════════════════════════════════════════
   SISTEMAS-CONFIG.JS — ServeBot
   Fonte única de verdade sobre os 3 sistemas (restaurante, hospital,
   fábrica): terminologia, tema visual, catálogo de itens e destinos.

   Este arquivo NÃO tem lógica de MQTT nem manipula o DOM — é só
   dados. Cada tela importa este arquivo e lê o bloco do sistema
   ativo (ver window.SISTEMA_ATIVO, setado por sistema-runtime.js).

   Carregar ANTES de qualquer JS de tela que precise ler SISTEMAS.
   ════════════════════════════════════════════════════════════════ */

const SISTEMAS = {

  // ══════════════════════════════════════════════════════════════
  // RESTAURANTE (sistema padrão/referência)
  // ══════════════════════════════════════════════════════════════
  restaurante: {
    id: 'restaurante',
    nome: 'Restaurante',
    icone: '🍽️',

    // terminologia — usada nos textos de UI das telas
    termos: {
      origem: 'Cozinha',
      destino: 'Mesa',
      destinoPlural: 'Mesas',
      solicitacao: 'Pedido',
      solicitacaoPlural: 'Pedidos',
      catalogo: 'Cardápio',
      quemSolicita: 'Cliente',
      quemDespacha: 'Cozinha',
      valorLabel: 'Preço',       // rótulo do campo de valor/estoque no card de item
      filaLabel: 'Fila de pedidos',
      painelLabel: 'Cozinha',    // nome da tela central (cozinha.html)
    },

    // telas disponíveis neste sistema — usado pelo index/hub de atalhos
    telas: [
      { arquivo: 'cardapio.html', nome: 'Cardápio',  desc: 'Seleção de mesa e pedido' },
      { arquivo: 'cozinha.html',  nome: 'Cozinha',   desc: 'Fila e despacho de pedidos' },
      { arquivo: 'caixa.html',    nome: 'Caixa',     desc: 'Pagamento e liberação de mesa' },
      { arquivo: 'display.html',  nome: 'Display do Robô', desc: 'Rosto e status ao vivo' },
    ],

    // destinos identificados por cor (mesas) — cor em RGB, mesmo
    // formato usado pelo sensor TCS34725 no firmware
    destinos: {
      1: { nome: 'Mesa 1', corNome: 'vermelho', corRgb: '214,72,72' },
      2: { nome: 'Mesa 2', corNome: 'verde',     corRgb: '76,178,110' },
      3: { nome: 'Mesa 3', corNome: 'azul',      corRgb: '90,140,224' },
    },

    // catálogo — mesma estrutura do MENU em cardapio.js. Mantido
    // aqui como referência para quando cardapio.js for migrado a
    // ler do sistemas-config.js em vez de ter o MENU hardcoded.
    categorias: ['cafes', 'geladas', 'padaria', 'doces'],
    categoriaLabels: {
      cafes: 'Cafés', geladas: 'Geladas', padaria: 'Padaria', doces: 'Doces',
    },
  },

  // ══════════════════════════════════════════════════════════════
  // HOSPITAL
  // ══════════════════════════════════════════════════════════════
  hospital: {
    id: 'hospital',
    nome: 'Hospital',
    icone: '⚕️',

    termos: {
      origem: 'Posto de Enfermagem',
      destino: 'Quarto',
      destinoPlural: 'Quartos',
      solicitacao: 'Solicitação',
      solicitacaoPlural: 'Solicitações',
      catalogo: 'Catálogo',
      quemSolicita: 'Enfermeiro',
      quemDespacha: 'Posto de Enfermagem',
      valorLabel: 'Estoque disponível',
      filaLabel: 'Fila de solicitações',
      painelLabel: 'Central de Enfermagem',
      unidade: 'unidades', // rótulo da linha de quantidade no popup do item (não há "sabores" no hospital)
    },

    // sem "caixa" — não existe etapa de pagamento no hospital
    telas: [
      { arquivo: 'cardapio.html', nome: 'Catálogo', desc: 'Seleção de leito e solicitação' },
      { arquivo: 'cozinha.html',  nome: 'Central de Enfermagem', desc: 'Fila e despacho de solicitações' },
      { arquivo: 'display.html',  nome: 'Display do Robô', desc: 'Rosto e status ao vivo' },
    ],

    destinos: {
      1: { nome: 'Quarto 204', corNome: 'vermelho', corRgb: '198,72,58' },
      2: { nome: 'Quarto 205', corNome: 'verde',     corRgb: '60,140,90' },
      3: { nome: 'Quarto 206', corNome: 'azul',      corRgb: '90,140,224' },
    },

    categorias: ['medicamentos', 'curativos', 'alimentacao', 'higiene'],
    categoriaLabels: {
      medicamentos: 'Medicamentos', curativos: 'Curativos',
      alimentacao: 'Alimentação',   higiene: 'Higiene',
    },

    // catálogo de exemplo validado no protótipo catalogo-hospital-v2
    catalogo: [
      // medicamentos
      { id:'dipirona',     nome:'Dipirona 500mg',         cat:'medicamentos', estoque:8,  urgente:true,  registro:'1.0068.0192', desc:'Analgésico e antitérmico — via oral', img:'img/Dipirona_500mg.jpg' },
      { id:'paracetamol',  nome:'Paracetamol 750mg',      cat:'medicamentos', estoque:42, urgente:false, registro:'1.0068.0433', desc:'Analgésico e antitérmico — via oral', img:'img/Paracetamol_750mg.jpg' },
      { id:'soro',         nome:'Soro Fisiológico 0,9%',  cat:'medicamentos', estoque:27, urgente:false, registro:'1.0068.0071', desc:'Solução injetável — 500ml', img:'img/Soro_Fisiologico.jpg' },
      { id:'amoxicilina',  nome:'Amoxicilina 500mg',      cat:'medicamentos', estoque:16, urgente:false, registro:'1.0068.0255', desc:'Antibiótico — via oral, 8/8h', img:'img/Amoxicilina_500mg.jpg' },
      { id:'ibuprofeno',   nome:'Ibuprofeno 600mg',       cat:'medicamentos', estoque:34, urgente:false, registro:'1.0068.0517', desc:'Anti-inflamatório — via oral, 8/8h', img:'img/Ibuprofeno_600mg.jpg' },
      { id:'omeprazol',    nome:'Omeprazol 20mg',         cat:'medicamentos', estoque:25, urgente:false, registro:'1.0068.0344', desc:'Protetor gástrico — via oral, jejum', img:'img/Omeprazol_20mg.jpg' },
      { id:'soroglicosado',nome:'Soro Glicosado 5%',      cat:'medicamentos', estoque:19, urgente:false, registro:'1.0068.0082', desc:'Solução injetável — 500ml', img:'img/Soro_Glicosado.jpg' },
      { id:'insulina',     nome:'Insulina NPH',           cat:'medicamentos', estoque:5,  urgente:true,  registro:'1.0068.0910', desc:'Injetável — refrigerada, uso controlado', img:'img/Insulina_NPH.jpg' },

      // curativos
      { id:'gaze',         nome:'Gaze estéril',           cat:'curativos', estoque:60, urgente:false, desc:'Pacote com 10 unidades', img:'img/Gaze_Esteril.jpg' },
      { id:'esparadrapo',  nome:'Esparadrapo',            cat:'curativos', estoque:30, urgente:false, desc:'Rolo 10cm x 4,5m', img:'img/Esparadrapo.jpg' },
      { id:'seringa',      nome:'Seringa 10ml',           cat:'curativos', estoque:80, urgente:false, desc:'Descartável, embalagem individual', img:'img/Seringa_10ml.jpg' },
      { id:'luvasester',   nome:'Luva Estéril',           cat:'curativos', estoque:55, urgente:false, desc:'Par, tamanho M — procedimento', img:'img/Luva_Esteril.jpg' },
      { id:'algodao',      nome:'Algodão Hidrófilo',      cat:'curativos', estoque:38, urgente:false, desc:'Pacote 500g', img:'img/Algodao_Hidrofilo.jpg' },
      { id:'atadura',      nome:'Atadura de Crepe',       cat:'curativos', estoque:22, urgente:false, desc:'15cm x 1,8m — imobilização', img:'img/Atadura_de_Crepe.jpg' },

      // alimentação
      { id:'refeicao',     nome:'Refeição normal',        cat:'alimentacao', estoque:99, urgente:false, desc:'Cardápio do dia', img:'img/Refeicao_Normal.jpg' },
      { id:'dietaleve',    nome:'Dieta leve',             cat:'alimentacao', estoque:99, urgente:false, desc:'Baixo teor de gordura', img:'img/Dieta_Leve.jpg' },
      { id:'dietaliquida', nome:'Dieta líquida',          cat:'alimentacao', estoque:99, urgente:false, desc:'Restrição de sólidos', img:'img/Dieta_Liquida.jpg' },
      { id:'dietapastosa', nome:'Dieta pastosa',          cat:'alimentacao', estoque:60, urgente:false, desc:'Consistência pastosa — disfagia leve', img:'img/Dieta_Pastosa.jpg' },
      { id:'suplemento',   nome:'Suplemento Nutricional', cat:'alimentacao', estoque:40, urgente:false, desc:'Frasco 200ml — via oral', img:'img/Suplemento_Nutricional.jpg' },
      { id:'agua',         nome:'Água mineral',           cat:'alimentacao', estoque:99, urgente:false, desc:'Garrafa 500ml', img:'img/Agua_Mineral.jpg' },

      // higiene
      { id:'kitbanho',     nome:'Kit de banho',           cat:'higiene', estoque:20, urgente:false, desc:'Sabonete, toalha e escova', img:'img/Kit_de_Banho.jpg' },
      { id:'fralda',       nome:'Fralda geriátrica',      cat:'higiene', estoque:45, urgente:false, desc:'Tamanho G', img:'img/Fralda_Geriatrica.jpg' },
      { id:'lencolcama',   nome:'Lençol Descartável',     cat:'higiene', estoque:32, urgente:false, desc:'70cm x 50m — rolo', img:'img/Lencol_Descartavel.jpg' },
      { id:'sabaocloro',   nome:'Sabonete Antisséptico',  cat:'higiene', estoque:28, urgente:false, desc:'Clorexidina 2% — 250ml', img:'img/Sabonete_Antisseptico.jpg' },
      { id:'alcoolgel',    nome:'Álcool em Gel 70%',      cat:'higiene', estoque:50, urgente:false, desc:'Frasco 500ml', img:'img/Alcool_em_Gel.jpg' },
    ],
  },

  // ══════════════════════════════════════════════════════════════
  // FÁBRICA
  // ══════════════════════════════════════════════════════════════
  fabrica: {
    id: 'fabrica',
    nome: 'Fábrica',
    icone: '🏭',

    termos: {
      origem: 'Almoxarifado',
      destino: 'Posto de Trabalho',
      destinoPlural: 'Postos de Trabalho',
      solicitacao: 'Solicitação',
      solicitacaoPlural: 'Solicitações',
      catalogo: 'Catálogo',
      quemSolicita: 'Operador',
      quemDespacha: 'Almoxarifado',
      valorLabel: 'Estoque disponível',
      filaLabel: 'Fila de solicitações',
      painelLabel: 'Painel de Controle',
      unidade: 'unidades', // rótulo da linha de quantidade no popup do item (não há "sabores" na fábrica)
    },

    // sem "caixa" — não existe etapa de pagamento na fábrica
    telas: [
      { arquivo: 'cardapio.html', nome: 'Catálogo', desc: 'Seleção de posto e peças' },
      { arquivo: 'cozinha.html',  nome: 'Painel de Controle', desc: 'Fila e despacho' },
      { arquivo: 'display.html',  nome: 'Display do Robô', desc: 'Rosto e status ao vivo' },
    ],

    destinos: {
      1: { nome: 'Posto 03', corNome: 'vermelho', corRgb: '198,72,58' },
      2: { nome: 'Posto 04', corNome: 'verde',     corRgb: '76,178,110' },
      3: { nome: 'Posto 05', corNome: 'azul',      corRgb: '90,140,224' },
    },

    categorias: ['pecas', 'ferramentas', 'insumos', 'epi'],
    categoriaLabels: {
      pecas: 'Peças', ferramentas: 'Ferramentas', insumos: 'Insumos', epi: 'EPI',
    },

    // catálogo de exemplo validado no protótipo catalogo-fabrica
    catalogo: [
      // peças
      { id:'rolamento',   nome:'Rolamento 6204',       cat:'pecas', estoque:6,   critico:true,  sku:'RL-6204', desc:'Rolamento de esferas — eixo principal', img:'img/Rolamento_6204.jpg' },
      { id:'correia',     nome:'Correia Dentada',      cat:'pecas', estoque:31,  critico:false, sku:'CD-1200', desc:'Correia sincronizadora — 120 dentes', img:'img/Correia_Dentada.jpg' },
      { id:'parafuso',    nome:'Parafuso M6x20',       cat:'pecas', estoque:148, critico:false, sku:'PF-M620', desc:'Sextavado, aço inox — cx. c/ 100un', img:'img/Parafuso_M6x20.jpg' },
      { id:'junta',       nome:'Junta de Vedação',     cat:'pecas', estoque:19,  critico:false, sku:'JV-F300', desc:'Junta de borracha — flange 3"', img:'img/Junta_de_Vedacao.jpg' },
      { id:'engrenagem',  nome:'Engrenagem Z24',       cat:'pecas', estoque:4,   critico:true,  sku:'EG-Z024', desc:'Módulo 2 — aço temperado', img:'img/Engrenagem_Z24.jpg' },
      { id:'mangueira',   nome:'Mangueira Hidráulica', cat:'pecas', estoque:12,  critico:false, sku:'MH-3800', desc:'3/8" — pressão 3000 PSI', img:'img/Mangueira_Hidraulica.jpg' },
      { id:'fusivel',     nome:'Fusível 20A',          cat:'pecas', estoque:56,  critico:false, sku:'FS-020A', desc:'Cartucho — painel elétrico', img:'img/Fusivel_20A.jpg' },
      { id:'filtroar',    nome:'Filtro de Ar',         cat:'pecas', estoque:9,   critico:false, sku:'FA-1150', desc:'Compressor industrial', img:'img/Filtro_de_Ar.jpg' },

      // ferramentas
      { id:'chavetorque', nome:'Chave de Torque',      cat:'ferramentas', estoque:3,  critico:false, sku:'CT-1060', desc:'10-60 Nm — ferramenta compartilhada', img:'img/Chave_de_Torque.jpg' },
      { id:'chavefenda',  nome:'Chave de Fenda',       cat:'ferramentas', estoque:12, critico:false, desc:'Conjunto de pontas', img:'img/Chave_de_Fenda.jpg' },
      { id:'alicate',     nome:'Alicate Universal',    cat:'ferramentas', estoque:8,  critico:false, desc:'Isolado 1000V', img:'img/Alicate_Universal.jpg' },
      { id:'furadeira',   nome:'Furadeira de Bancada', cat:'ferramentas', estoque:2,  critico:false, sku:'FB-0500', desc:'Ferramenta compartilhada — bancada 3', img:'img/Furadeira_de_Bancada.jpg' },
      { id:'trena',       nome:'Trena 5m',             cat:'ferramentas', estoque:15, critico:false, desc:'Fita de aço — trava automática', img:'img/Trena_5m.jpg' },
      { id:'multimetro',  nome:'Multímetro Digital',   cat:'ferramentas', estoque:4,  critico:false, sku:'MD-2200', desc:'Ferramenta compartilhada — bancada elétrica', img:'img/Multimetro_Digital.jpg' },

      // insumos
      { id:'oleo',        nome:'Óleo Lubrificante',    cat:'insumos', estoque:14, critico:false, desc:'500ml — uso geral', img:'img/Oleo_Lubrificante.jpg' },
      { id:'graxa',       nome:'Graxa Industrial',     cat:'insumos', estoque:9,  critico:false, desc:'Pote 1kg', img:'img/Graxa_Industrial.jpg' },
      { id:'fitaisolante',nome:'Fita Isolante',        cat:'insumos', estoque:44, critico:false, desc:'Rolo 20m — uso elétrico', img:'img/Fita_Isolante.jpg' },
      { id:'solvente',    nome:'Solvente Desengraxante', cat:'insumos', estoque:11, critico:false, desc:'Aerossol 300ml', img:'img/Solvente_Desengraxante.jpg' },
      { id:'silicone',    nome:'Silicone Industrial',  cat:'insumos', estoque:17, critico:false, desc:'Tubo 300g — vedação', img:'img/Silicone_Industrial.jpg' },

      // EPI
      { id:'luva',        nome:'Luva de Proteção',     cat:'epi', estoque:40, critico:false, desc:'Tamanho M — par', img:'img/Luva_de_Protecao.jpg' },
      { id:'oculos',      nome:'Óculos de Segurança',  cat:'epi', estoque:25, critico:false, desc:'Antirrisco', img:'img/Oculos_de_Seguranca.jpg' },
      { id:'protetorauricular', nome:'Protetor Auricular', cat:'epi', estoque:60, critico:false, desc:'Tipo plug, descartável', img:'img/Protetor_Auricular.jpg' },
      { id:'capacete',    nome:'Capacete de Segurança', cat:'epi', estoque:18, critico:false, desc:'Classe B — com jugular', img:'img/Capacete_de_Seguranca.jpg' },
      { id:'mascara',     nome:'Máscara PFF2',         cat:'epi', estoque:70, critico:false, desc:'Descartável — proteção respiratória', img:'img/Mascara_PFF2.jpg' },
      { id:'botina',      nome:'Botina de Segurança',  cat:'epi', estoque:6,  critico:true,  desc:'Bico de aço — par, numeração 42', img:'img/Botina_de_Seguranca.jpg' },
    ],
  },
};

// ── Ordem de exibição no seletor de sistema (index/hub) ───────────
const SISTEMAS_ORDEM = ['restaurante', 'hospital', 'fabrica'];
