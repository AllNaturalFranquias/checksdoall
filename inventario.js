'use strict';

// ── Configuração Supabase ─────────────────────────────────────
// Cole aqui as credenciais do seu projeto Supabase
const SUPABASE_URL = 'https://nhuotdwfzowydrjeyttc.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5odW90ZHdmem93eWRyamV5dHRjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA0MTM2NDAsImV4cCI6MjA5NTk4OTY0MH0.JovSWvkJ5OdX1tauz7sYOuyDIm1Mbcx5gJF8Zb20oe4';
const SUPABASE_CONFIGURED = !SUPABASE_URL.includes('COLE');

// ── Gemini (chave no Supabase — nunca no código) ──────────────
function getGeminiKey() { return localStorage.getItem('gemini_api_key') || ''; }
function setGeminiKey(k) { localStorage.setItem('gemini_api_key', k.trim()); }

async function loadGeminiKey() {
  if (!SUPABASE_CONFIGURED) return;
  // Sempre busca do Supabase — sobrescreve localStorage com a versão mais recente
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.config_gemini&select=estado`,
      { headers: supabaseHeaders() }
    );
    const rows = await res.json();
    const key = rows?.[0]?.estado?.key;
    if (key) setGeminiKey(key);
  } catch(e) {}
}

async function saveGeminiKeyToCloud(key) {
  if (!SUPABASE_CONFIGURED) return;
  const body = JSON.stringify({ chave: 'config_gemini', estado: { key } });
  await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
    method: 'POST',
    headers: { ...supabaseHeaders(), 'Prefer': 'resolution=merge-duplicates' },
    body
  });
}

// ── Unidade (via URL ?u=batel) ────────────────────────────────
const UNIT_ID    = new URLSearchParams(location.search).get('u') || 'batel';
const UNIT_NAMES = { batel:'Batel', maringa:'Maringá', parkshopping:'Park Shopping', bigorrilho:'Bigorrilho', cascavel:'Cascavel', cozinhacentral:'Cozinha Central' };
const UNIT_NAME  = UNIT_NAMES[UNIT_ID] || UNIT_ID;
const LOCAL_KEY  = 'inventario_' + UNIT_ID + '_v1';
const CLOUD_DADOS = 'dados_' + UNIT_ID;
const CLOUD_CFG   = 'config_' + UNIT_ID;

// ── Sessão de admin (setada pelo login) ───────────────────────
let _session = null;
try { _session = JSON.parse(sessionStorage.getItem('inv_session') || 'null'); } catch(e) {}
const IS_ADMIN = Boolean(_session && _session.isAdmin && (
  _session.unidade === UNIT_ID ||
  _session.isGlobal ||
  (_session.units && _session.units.includes(UNIT_ID))
));

// ── PIN LOJA (acesso restrito: Contagem + Etiquetas + Checklist) ──
const IS_LOJA = Boolean(_session && _session.isLoja && _session.unidade === UNIT_ID);

// ── Feature flag: módulo de Etiquetas — teste isolado, só Batel ──
const ETIQUETAS_ENABLED = (UNIT_ID === 'batel');
const CHECKLIST_URL = ''; // TODO: colar aqui a URL pública do checklist/index.html (Batel) — Kauê precisa confirmar

// ── PINs de admin por unidade ─────────────────────────────────
let UNIT_ADMINS = {
  global: [
    { nome: 'Kauê',        pin: '2009' },
    { nome: 'Supervisora', pin: '3333', units: ['bigorrilho', 'parkshopping'] },
  ],
  batel:        [{ nome: 'Admin 1', pin: '1111' }, { nome: 'Admin 2', pin: '2222' }],
  maringa:      [{ nome: 'Admin 1', pin: '1111' }, { nome: 'Admin 2', pin: '2222' }],
  parkshopping: [{ nome: 'Admin 1', pin: '1111' }, { nome: 'Admin 2', pin: '2222' }],
  bigorrilho:   [{ nome: 'Admin 1', pin: '1111' }, { nome: 'Admin 2', pin: '2222' }],
  cascavel:     [{ nome: 'Admin 1', pin: '1111' }, { nome: 'Admin 2', pin: '2222' }],
};

// ── Config de unidade (itens customizados) ────────────────────
let editMode           = false;
let unitConfig         = { added: {}, deleted: {} };
let currentEditSection = null;

// ── Dados de estoque (base — igual para todas as unidades) ────
const BASE_SECTIONS = [
  {
    key: 'HORTI',
    label: 'HORTI',
    groups: [
      {
        group: 'Verduranet',
        items: [
          { name: 'Abobrinha Espaguete', unit: 'pct' },
          { name: 'Alface Americana', unit: 'pct' },
          { name: 'Arroz de Pupunha', unit: 'kg' },
          { name: 'Cenoura Espaguete', unit: 'pct' },
          { name: 'Cenoura Ralada', unit: 'pct' },
          { name: 'Escarola', unit: 'pct' },
          { name: 'Mix de Folhas', unit: 'pct' },
          { name: 'Pupunha Espaguete', unit: 'pct' },
        ]
      },
      {
        group: 'Ceasa',
        items: [
          { name: 'Abacate', unit: 'kg' },
          { name: 'Abóbora Cabotia', unit: 'un' },
          { name: 'Abobrinha', unit: 'un' },
          { name: 'Alho Poró', unit: 'maço' },
          { name: 'Alho Sem Casca', unit: 'un' },
          { name: 'Batata Branca Inglesa', unit: 'kg' },
          { name: 'Batata Doce', unit: 'kg' },
          { name: 'Brócolis', unit: 'pct' },
          { name: 'Cebola Branca', unit: 'kg' },
          { name: 'Cebola Roxa', unit: 'kg' },
          { name: 'Cebolinha', unit: 'maço' },
          { name: 'Cenoura Inteira', unit: 'kg' },
          { name: 'Couve', unit: 'maço' },
          { name: 'Couve-Flor', unit: 'pct' },
          { name: 'Limão', unit: 'kg' },
          { name: 'Maçã Fuji para Geleia', unit: 'un' },
          { name: 'Mandioca Descascada', unit: 'kg' },
          { name: 'Manga', unit: 'kg' },
          { name: 'Manjericão', unit: 'maço' },
          { name: 'Maracujá', unit: 'kg' },
          { name: 'Ovo', unit: 'cx' },
          { name: 'Pepino Japonês', unit: 'kg' },
          { name: 'Pimenta Dedo de Moça', unit: 'bdj' },
          { name: 'Repolho Roxo', unit: 'kg' },
          { name: 'Repolho Branco', unit: 'kg' },
          { name: 'Salsinha', unit: 'maço' },
          { name: 'Tomate Cereja', unit: 'kg' },
          { name: 'Tomate Italiano', unit: 'kg' },
        ]
      },
      {
        group: 'Sobremesas',
        items: [
          { name: 'Strogonozes', unit: 'un' },
          { name: 'Brownie', unit: 'un' },
          { name: 'Mousse Chocolate com Pasta', unit: 'un' },
        ]
      },
    ]
  },
  {
    key: 'COZINHA',
    label: 'COZINHA',
    groups: [
      {
        group: 'Secos',
        items: [
          { name: 'Açúcar Demerara', unit: 'pct' },
          { name: 'Adoçante Zero Cal', unit: 'un' },
          { name: 'Arroz Integral', unit: 'pct' },
          { name: 'Arroz Parbolizado', unit: 'kg' },
          { name: 'Azeite de Oliva Misto (Cozinha)', unit: 'gal' },
          { name: 'Azeite de Oliva Puro (Cliente)', unit: 'gal' },
          { name: 'Bifum', unit: 'pct' },
          { name: 'Café', unit: 'pct' },
          { name: 'Conhaque', unit: 'lt' },
          { name: 'Creme de Leite 0 Lactose', unit: 'un' },
          { name: 'Extrato de Tomate', unit: 'pct' },
          { name: 'Farelo de Aveia', unit: 'un' },
          { name: 'Farinha de Mandioca', unit: 'un' },
          { name: 'Farinha de Trigo', unit: 'pct' },
          { name: 'Feijão Preto', unit: 'pct' },
          { name: 'Grão de Bico', unit: 'kg' },
          { name: 'Leite de Coco', unit: 'un' },
          { name: 'Macarrão Fusilli', unit: 'pct' },
          { name: 'Maionese Hellmans', unit: 'bag' },
          { name: 'Mel', unit: 'kg' },
          { name: 'Milho Verde Conserva', unit: 'un' },
          { name: 'Molho Inglês', unit: 'lt' },
          { name: 'Mostarda Amarela', unit: 'gal' },
          { name: 'Pepino Conserva (Picles)', unit: 'un' },
          { name: 'Pimenta Clientes', unit: 'un' },
          { name: 'Pimenta do Reino', unit: 'un' },
          { name: 'Sal', unit: 'pct' },
          { name: 'Shoyu Light', unit: 'gal' },
          { name: 'Tapioca Granulada', unit: 'pct' },
          { name: 'Tomate Seco', unit: 'balde' },
          { name: 'Tortilha de Wrap', unit: 'pct' },
          { name: 'Vinagre Balsâmico', unit: 'gal' },
          { name: 'Vinagre de Vinho Tinto', unit: 'un' },
          { name: 'Vinho Branco Culinário', unit: 'lt' },
          { name: 'Alho Frito', unit: 'kg' },
        ]
      },
      {
        group: 'Grãos e Sementes',
        items: [
          { name: 'Amêndoas Laminadas', unit: 'pct' },
          { name: 'Chia', unit: 'pct' },
          { name: 'Edamame', unit: 'pct' },
          { name: 'Ervas Finas', unit: 'pct' },
          { name: 'Farinha de Linhaça', unit: 'pct' },
          { name: 'Lemon Pepper', unit: 'pct' },
          { name: 'Louro', unit: 'pct' },
          { name: 'Mix Gergelim', unit: 'pct' },
          { name: 'Nozes', unit: 'kg' },
          { name: 'Orégano', unit: 'pct' },
          { name: 'Páprica Defumada', unit: 'kg' },
          { name: 'Semente de Girassol', unit: 'kg' },
          { name: 'Semente de Linhaça', unit: 'pct' },
          { name: 'Quinoa', unit: 'kg' },
        ]
      },
      {
        group: 'Laticínios',
        items: [
          { name: 'Iogurte Natural', unit: 'un' },
          { name: 'Leite Desnatado', unit: 'lt' },
          { name: 'Manteiga Sem Sal', unit: 'un' },
          { name: 'Muçarela Búfala', unit: 'un' },
          { name: 'Queijo Muçarela', unit: 'kg' },
          { name: 'Queijo Parmesão', unit: 'pct' },
          { name: 'Requeijão Light', unit: 'un' },
          { name: 'Ricota', unit: 'kg' },
          { name: 'Gorgonzola', unit: 'kg' },
        ]
      },
      {
        group: 'Proteínas',
        items: [
          { name: 'Bacon Cubos', unit: 'pct' },
          { name: 'Bacon Manta Feijoada', unit: 'un' },
          { name: 'Calabresa', unit: 'pct' },
          { name: 'Camarão Cru', unit: 'kg' },
          { name: 'Cogumelos', unit: 'kg' },
          { name: 'Costelinha', unit: 'pct' },
          { name: 'Mignon Cubos', unit: 'kg' },
          { name: 'Mignon Tiras', unit: 'kg' },
          { name: 'Peito de Frango', unit: 'kg' },
          { name: 'Posta Branca', unit: 'kg' },
          { name: 'Presunto Parma', unit: 'pct' },
          { name: 'Salmão', unit: 'kg' },
        ]
      },
      {
        group: 'Pães',
        items: [
          { name: 'Pão Integral Charlotte', unit: 'pct' },
        ]
      },
      {
        group: 'Snacks',
        items: [
          { name: 'Coxinha', unit: 'un' },
          { name: 'Palitinhos de Tapioca', unit: 'porção' },
          { name: 'Sanduíche Natural', unit: 'un' },
          { name: 'Tortinha Frango e Legumes', unit: 'un' },
          { name: 'Tortinha Legumes', unit: 'un' },
        ]
      }
    ]
  },
  {
    key: 'PRODUCAO',
    label: 'PRODUÇÃO',
    groups: [
      {
        group: 'Itens Produzidos',
        items: [
          { name: 'Abobrinha do Balcão de Saladas', unit: 'pct' },
          { name: 'Arroz Integral Cozido', unit: 'pct' },
          { name: 'Bacon ao Forno', unit: 'kg' },
          { name: 'Base Creme Abóbora (porções 0,350g)', unit: 'kg' },
          { name: 'Base Creme Mandioca (porções 0,350g)', unit: 'kg' },
          { name: 'Batata Chips - Frita', unit: 'kg' },
          { name: 'Batata Palha - Frita', unit: 'pct' },
          { name: 'Bifum Cozido', unit: 'pct' },
          { name: 'Caldo de Legumes', unit: 'lt' },
          { name: 'Camarão Porcionado 90g', unit: 'pct' },
          { name: 'Cebola Roxa (pré-preparo Mahalo)', unit: 'pct' },
          { name: 'Cebolinha Picada', unit: 'pct' },
          { name: 'Cogumelos Fatiados', unit: 'pct' },
          { name: 'Cogumelos Grelhados', unit: 'kg' },
          { name: 'Couve Branqueada Wrap', unit: 'un' },
          { name: 'Couve Flor Triturada/Porcionada', unit: 'pct' },
          { name: 'Couve Refogada Feijoada', unit: 'un' },
          { name: 'Coxinha Massa', unit: 'un' },
          { name: 'Croutons', unit: 'kg' },
          { name: 'Farofa Brasileirinho (porções 0,030g)', unit: 'pct' },
          { name: 'Farofa de Cebola Feijoada', unit: 'un' },
          { name: 'Feijão Temperado', unit: 'kg' },
          { name: 'Feijoadinha', unit: 'kg' },
          { name: 'Frango Desfiado', unit: 'pct' },
          { name: 'Frango Desfiado Porcionado 30g', unit: 'pct' },
          { name: 'Frango em Cubos (Puxado)', unit: 'kg' },
          { name: 'Frango Cru em Cubos', unit: 'kg' },
          { name: 'Geléia de Pimenta (porções 0,030g)', unit: 'pct' },
          { name: 'Grão de Bico Cozido', unit: 'kg' },
          { name: 'Guacamole', unit: 'kg' },
          { name: 'Lasanha Bolonhesa', unit: 'un' },
          { name: 'Lasanha Vegetariana', unit: 'un' },
          { name: 'Legumes Brasileirinho Fatiados', unit: 'pct' },
          { name: 'Legumes Brasileirinho Grelhados', unit: 'pct' },
          { name: 'Maionese de Alho', unit: 'kg' },
          { name: 'Manga em Cubos', unit: 'pct' },
          { name: 'Mignon em Cubos 120g', unit: 'pct' },
          { name: 'Mignon em Cubos 70g', unit: 'pct' },
          { name: 'Mix de Sementes e Amêndoas', unit: 'pct' },
          { name: 'Mix de Spaghetti', unit: 'un' },
          { name: 'Molho Balsâmico Mostarda e Mel', unit: 'kg' },
          { name: 'Molho Cítrico de Manga', unit: 'kg' },
          { name: 'Molho Golf', unit: 'kg' },
          { name: 'Molho Lemon Pepper', unit: 'kg' },
          { name: 'Molho Mostarda e Mel', unit: 'kg' },
          { name: 'Molho Pesto', unit: 'kg' },
          { name: 'Molho Pomodoro', unit: 'pct' },
          { name: 'Molho Ranch', unit: 'kg' },
          { name: 'Molho Sakura', unit: 'gal' },
          { name: 'Palitinho de Tapioca (6un / 0,025g)', unit: 'porção' },
          { name: 'Patê Pronto Sanduíche Natural', unit: 'kg' },
          { name: 'Parmegiana Congelado Pré-Assado', unit: 'un' },
          { name: 'Parmegiana Pré-Assado', unit: 'un' },
          { name: 'Posta Desfiada Porcionada 0,030g', unit: 'pct' },
          { name: 'Queijo Parmesão Ralado (0,020g)', unit: 'pct' },
          { name: 'Risoto Base', unit: 'kg' },
          { name: 'Salada Colorida Strogonoff Delivery', unit: 'pct' },
          { name: 'Salmão Porcionado 70g', unit: 'pct' },
          { name: 'Strogonoff de Frango Pré-Pronto (0,170g)', unit: 'kg' },
          { name: 'Strogonoff de Mignon Pré-Pronto (0,170g)', unit: 'kg' },
          { name: 'Tempero All', unit: 'kg' },
          { name: 'Tilápia na Farinha para Congelar', unit: 'un' },
          { name: 'Tortilla Crocante e Picada', unit: 'un' },
          { name: 'Tortinha Frango c/ Legumes Congelada', unit: 'un' },
          { name: 'Tortinha Legumes Congelada', unit: 'un' },
          { name: 'Vinagrete', unit: 'un' },
          { name: 'Vinagrete de Maracujá', unit: 'kg' },
        ]
      }
    ]
  },
  {
    key: 'DESCARTAVEIS',
    label: 'DESCART.',
    groups: [
      {
        group: 'Descartáveis e Embalagens',
        items: [
          { name: 'Adesivo Cenoura', unit: 'un' },
          { name: 'Bobina de Impressora Térmica', unit: 'cx' },
          { name: 'Bobina de Seladora', unit: 'un' },
          { name: 'Bobina Máquina de Cartão', unit: 'un' },
          { name: 'Bobina Plástica Grande 7kg', unit: 'un' },
          { name: 'Bobina Plástica Média 5kg', unit: 'un' },
          { name: 'Bobina Plástica Pequena 2kg', unit: 'un' },
          { name: 'Canudos de Papel', unit: 'pct' },
          { name: 'Cartão Fidelidade', unit: 'milh' },
          { name: 'Colher Descartável', unit: 'pct' },
          { name: 'Copo Papel Descartável', unit: 'pct' },
          { name: 'Durex', unit: 'un' },
          { name: 'Embalagem 3 Divisórias', unit: 'cx' },
          { name: 'Embalagem Retangular', unit: 'cx' },
          { name: 'Etiqueta Validade', unit: 'un' },
          { name: 'Folha Enrolar Wrap', unit: 'fardo' },
          { name: 'Grampo Grampeador', unit: 'cx' },
          { name: 'Guardanapos', unit: 'cx' },
          { name: 'Lacre de Delivery', unit: 'un' },
          { name: 'Limpa Alumínio', unit: 'gal' },
          { name: 'Limpa Forno', unit: 'un' },
          { name: 'Palito de Dente', unit: 'cx' },
          { name: 'Pano de Chão', unit: 'un' },
          { name: 'Papel Interfolhado (Dispenser)', unit: 'rolo' },
          { name: 'Perfex', unit: 'rolo' },
          { name: 'Pilha', unit: 'un' },
          { name: 'Pote de Caldo', unit: 'pct' },
          { name: 'Pote Molho Salada', unit: 'cx' },
          { name: 'Pote Proteína', unit: 'un' },
          { name: 'Rolo de Papel', unit: 'un' },
          { name: 'Rolo de Papel Toalha', unit: 'un' },
          { name: 'Rolo de Plástico Filme Grande', unit: 'un' },
          { name: 'Saco de Snacks', unit: 'un' },
          { name: 'Saco para Talher', unit: 'pct' },
          { name: 'Sacola de Delivery', unit: 'un' },
          { name: 'Sacola Plástica (Sobremesas/Sucos)', unit: 'un' },
          { name: 'Sal Sachê', unit: 'cx' },
          { name: 'Saladeira', unit: 'un' },
          { name: 'Saquinho para Croutons de Farofa', unit: 'un' },
          { name: 'Talher Descartável', unit: 'pct' },
          { name: 'Tampa Proteína', unit: 'un' },
          { name: 'Touca Descartável', unit: 'cx' },
        ]
      }
    ]
  },
  {
    key: 'LIMPEZA',
    label: 'LIMPEZA',
    groups: [
      {
        group: 'Produtos de Limpeza',
        items: [
          { name: 'Água Sanitária QBOA', unit: 'lt' },
          { name: 'Álcool Líquido', unit: 'lt' },
          { name: 'Desinfetante', unit: 'lt' },
          { name: 'Detergente', unit: 'un' },
          { name: 'Esponja de Louça', unit: 'un' },
          { name: 'Esponja Grossa (Fibração)', unit: 'un' },
          { name: 'Luva Descartável Plástico', unit: 'cx' },
          { name: 'Palha de Aço', unit: 'un' },
          { name: 'Rodo', unit: 'un' },
          { name: 'Sabonete Líquido', unit: 'lt' },
          { name: 'Saco de Lixo Azul', unit: 'pct' },
          { name: 'Saco de Lixo Preto', unit: 'pct' },
          { name: 'Vassoura', unit: 'un' },
        ]
      }
    ]
  },
  {
    key: 'UNIFORMES',
    label: 'UNIF.',
    groups: [
      {
        group: 'Balcão',
        items: [
          { name: 'Avental (Balcão)', unit: 'un' },
          { name: 'Avental Gerência', unit: 'un' },
          { name: 'Calça Jeans G', unit: 'un' },
          { name: 'Calça Jeans GG', unit: 'un' },
          { name: 'Calça Jeans M', unit: 'un' },
          { name: 'Calça Jeans P', unit: 'un' },
          { name: 'Camiseta Preta G', unit: 'un' },
          { name: 'Camiseta Preta GG', unit: 'un' },
          { name: 'Camiseta Preta M', unit: 'un' },
          { name: 'Camiseta Preta P', unit: 'un' },
          { name: 'Polo Gerência', unit: 'un' },
          { name: 'Touca Jeans', unit: 'un' },
        ]
      },
      {
        group: 'Cozinha',
        items: [
          { name: 'Avental Jeans (Cozinha)', unit: 'un' },
          { name: 'Avental Branco (Plástico)', unit: 'un' },
          { name: 'Calça Xadrez G', unit: 'un' },
          { name: 'Calça Xadrez GG', unit: 'un' },
          { name: 'Calça Xadrez M', unit: 'un' },
          { name: 'Calça Xadrez P', unit: 'un' },
          { name: 'Camiseta Branca G', unit: 'un' },
          { name: 'Camiseta Branca GG', unit: 'un' },
          { name: 'Camiseta Branca M', unit: 'un' },
          { name: 'Camiseta Branca P', unit: 'un' },
          { name: 'Crocs (Sapato de Borracha Preto)', unit: 'par' },
          { name: 'Dólmã', unit: 'un' },
          { name: 'Touca Xadrez', unit: 'un' },
        ]
      }
    ]
  },
  {
    key: 'BEBIDAS',
    label: 'BEBIDAS',
    groups: [
      {
        group: 'Água e Refrigerantes',
        items: [
          { name: 'Água com Gás', unit: 'un' },
          { name: 'Água Sem Gás', unit: 'un' },
          { name: 'Água Mineral 500ml', unit: 'cx' },
          { name: 'Água Mineral 1,5L', unit: 'cx' },
          { name: 'Coca Zero', unit: 'un' },
          { name: 'Refrigerante Lata', unit: 'cx' },
          { name: 'Refrigerante PET 2L', unit: 'un' },
          { name: 'Energético', unit: 'un' },
        ]
      },
      {
        group: 'Sucos e Chás',
        items: [
          { name: 'Chá de Hibisco', unit: 'un' },
          { name: 'Chá Mate', unit: 'pct' },
          { name: 'Suco de Caixinha', unit: 'cx' },
          { name: 'Suco de Laranja Natural', unit: 'pct' },
          { name: 'Suco Detox', unit: 'un' },
          { name: 'Suco Refrescante', unit: 'un' },
          { name: 'Suco Thermofresh', unit: 'un' },
        ]
      },
      {
        group: 'Kombuchas',
        items: [
          { name: 'Kombucha Maracujá c/ Gengibre', unit: 'un' },
          { name: 'Kombucha Açaí c/ Cravo', unit: 'un' },
          { name: 'Kombucha Guaraná c/ Laranja', unit: 'un' },
          { name: 'Kombucha Berry c/ Hibisco', unit: 'un' },
        ]
      },
      {
        group: 'Cervejas e Vinhos',
        items: [
          { name: 'Cerveja', unit: 'un' },
          { name: 'Cerveja Lata', unit: 'cx' },
          { name: 'Vinho', unit: 'un' },
          { name: 'Vinho Branco', unit: 'un' },
          { name: 'Vinho Rosé', unit: 'un' },
          { name: 'Vinho Tinto', unit: 'un' },
        ]
      }
    ]
  },
  {
    key: 'FUNC_COMIDA',
    label: 'FUNC.',
    groups: [
      {
        group: 'Alimentação de Funcionários',
        items: [
          { name: 'Arroz', unit: 'kg' },
          { name: 'Feijão', unit: 'kg' },
          { name: 'Macarrão', unit: 'kg' },
          { name: 'Óleo de Soja', unit: 'lt' },
          { name: 'Sal', unit: 'kg' },
          { name: 'Tempero Completo', unit: 'un' },
          { name: 'Carne Moída', unit: 'kg' },
          { name: 'Carne para Funcionários', unit: 'kg' },
          { name: 'Frango para Funcionários', unit: 'kg' },
          { name: 'Ovos', unit: 'dz' },
          { name: 'Pão de Forma', unit: 'un' },
          { name: 'Manteiga', unit: 'un' },
        ]
      }
    ]
  },
  {
    key: 'CMV',
    label: 'CMV',
    groups: []
  },
  {
    key: 'RESUMO',
    label: 'RESUMO',
    groups: []
  }
];

// ── Seções exclusivas — Cozinha Central ──────────────────────
const BASE_SECTIONS_CC = [
  {
    key: 'EXPEDICAO',
    label: 'EXPEDIÇÃO',
    groups: [
      {
        group: 'Proteínas e Pratos Prontos',
        items: [
          { name: 'Lasanha Bolonhesa', unit: 'un' },
          { name: 'Lasanha Vegetariana', unit: 'un' },
          { name: 'Strogonoff Frango', unit: 'pct 2kg' },
          { name: 'Strogonoff Mignon', unit: 'pct 2kg' },
          { name: 'Tilápia', unit: 'pct 1,2kg' },
          { name: 'Frango Desfiado', unit: 'kg' },
          { name: 'Filé Frango Parmegiana', unit: 'pct 1,2kg' },
        ]
      },
      {
        group: 'Vegetais e Acompanhamentos',
        items: [
          { name: 'Cogumelo', unit: 'kg' },
          { name: 'Abóbora', unit: 'kg' },
          { name: 'Mandioca', unit: 'kg' },
          { name: 'Spaghetti de Vegetais', unit: 'pct 1,16kg' },
          { name: 'Spaghetti Vegetais Yakissoba', unit: 'pct 0,58kg' },
        ]
      },
      {
        group: 'Snacks',
        items: [
          { name: 'Tortinha de Legumes', unit: 'pct 6un' },
          { name: 'Tortinha de Frango', unit: 'pct 6un' },
          { name: 'Coxinha', unit: 'pct 10un' },
          { name: 'Palitinho de Tapioca', unit: 'pct 10 porções' },
        ]
      },
      {
        group: 'Granéis e Croutons',
        items: [
          { name: 'Batata Palha', unit: 'pct 3kg' },
          { name: 'Batata Chips', unit: 'kg' },
          { name: 'Croutons', unit: 'kg' },
          { name: 'Mix de Sementes e Amêndoas', unit: 'kg' },
        ]
      },
      {
        group: 'Molhos',
        items: [
          { name: 'Molho Pomodoro', unit: 'kg' },
          { name: 'Molho Ranch', unit: 'kg' },
          { name: 'Mostarda e Mel', unit: 'kg' },
          { name: 'Molho Golf', unit: 'kg' },
          { name: 'Balsâmico com Mostarda', unit: 'kg' },
        ]
      },
    ]
  },
  {
    key: 'PROTEINAS_CC',
    label: 'PROTEÍNAS',
    groups: [
      {
        group: 'Aves',
        items: [
          { name: 'File de Peito de Frango', unit: 'kg' },
        ]
      },
      {
        group: 'Bovinos',
        items: [
          { name: 'Mignon Cubos (Limpo)', unit: 'kg' },
          { name: 'Carne Moída Primeira', unit: 'kg' },
        ]
      },
      {
        group: 'Peixes',
        items: [
          { name: 'Tilápia', unit: 'kg' },
        ]
      },
    ]
  },
  {
    key: 'HORTI_CC',
    label: 'HORTI',
    groups: [
      {
        group: 'Legumes',
        items: [
          { name: 'Abobrinha', unit: 'kg' },
          { name: 'Abóbora', unit: 'kg' },
          { name: 'Berinjela', unit: 'kg' },
          { name: 'Cenoura', unit: 'kg' },
          { name: 'Cogumelos Paris', unit: 'kg' },
        ]
      },
      {
        group: 'Aromáticos',
        items: [
          { name: 'Alho', unit: 'kg' },
          { name: 'Cebola', unit: 'kg' },
          { name: 'Cebolinha', unit: 'mc' },
          { name: 'Limão', unit: 'kg' },
          { name: 'Manjericão', unit: 'mc' },
          { name: 'Salsinha', unit: 'mc' },
        ]
      },
      {
        group: 'Tubérculos e Raízes',
        items: [
          { name: 'Aipim (Mandioca)', unit: 'kg' },
          { name: 'Batata Doce', unit: 'kg' },
          { name: 'Pupunha Laminada', unit: 'kg' },
          { name: 'Pupunha Spaghetti', unit: 'kg' },
          { name: 'Tomate Pelado', unit: 'kg' },
        ]
      },
    ]
  },
  {
    key: 'LATIC_CC',
    label: 'LATICÍNIOS',
    groups: [
      {
        group: 'Zero Lactose',
        items: [
          { name: 'Creme de Leite Zero Lactose', unit: 'kg' },
          { name: 'Iogurte Natural Desnatado', unit: 'kg' },
          { name: 'Leite Desnatado', unit: 'litro' },
        ]
      },
      {
        group: 'Queijos e Derivados',
        items: [
          { name: 'Ricota', unit: 'kg' },
          { name: 'Parmesão', unit: 'kg' },
          { name: 'Requeijão Light', unit: 'kg' },
        ]
      },
      {
        group: 'Outros',
        items: [
          { name: 'Manteiga', unit: 'kg' },
          { name: 'Ovos', unit: '30 un' },
          { name: 'Leite de Coco', unit: 'litro' },
        ]
      },
    ]
  },
  {
    key: 'SECOS_CC',
    label: 'SECOS',
    groups: [
      {
        group: 'Farinhas e Panificação',
        items: [
          { name: 'Farelo de Aveia', unit: 'kg' },
          { name: 'Farinha de Linhaça', unit: 'kg' },
          { name: 'Pão Integral', unit: 'kg' },
          { name: 'Tapioca', unit: 'kg' },
          { name: 'Trigo', unit: 'kg' },
        ]
      },
      {
        group: 'Nuts e Sementes',
        items: [
          { name: 'Amêndoa Laminada', unit: 'kg' },
          { name: 'Linhaça', unit: 'kg' },
          { name: 'Semente de Girassol', unit: 'kg' },
        ]
      },
      {
        group: 'Outros Secos',
        items: [
          { name: 'Açúcar Demerara', unit: 'kg' },
        ]
      },
    ]
  },
  {
    key: 'CONDIMT_CC',
    label: 'CONDIMT.',
    groups: [
      {
        group: 'Óleos e Azeites',
        items: [
          { name: 'Azeite de Oliva', unit: 'litro' },
          { name: 'Óleo de Algodão', unit: 'litro' },
        ]
      },
      {
        group: 'Bases e Molhos',
        items: [
          { name: 'Balsâmico', unit: 'litro' },
          { name: 'Conhaque', unit: 'litro' },
          { name: 'Extrato de Tomate', unit: 'kg' },
          { name: 'Maionese', unit: 'kg' },
          { name: 'Mel', unit: 'kg' },
          { name: 'Molho Inglês', unit: 'litro' },
          { name: 'Mostarda Amarela', unit: 'kg' },
        ]
      },
      {
        group: 'Temperos',
        items: [
          { name: 'Ervas Finas', unit: 'kg' },
          { name: 'Louro', unit: 'kg' },
          { name: 'Orégano', unit: 'kg' },
          { name: 'Pimenta do Reino', unit: 'kg' },
          { name: 'Sal', unit: 'kg' },
          { name: 'Tempero All', unit: 'kg' },
        ]
      },
    ]
  },
  {
    key: 'CMV',
    label: 'CMV',
    groups: []
  },
  {
    key: 'RESUMO',
    label: 'RESUMO',
    groups: []
  }
];

// SECTIONS é a versão aplicada da unidade (base + customizações)
let SECTIONS = UNIT_ID === 'cozinhacentral' ? BASE_SECTIONS_CC.slice() : BASE_SECTIONS.slice();

// ── Estado ────────────────────────────────────────────────────
let state = {
  semana: 1,
  mesAtual: null, // 'YYYY-MM' — mês do ciclo atual
  data: {},       // { HORTI: { semana_1: { 'Alface': { i: 5, e: 3, f: 2 } } } }
  cotacoes: {},   // { q1: { HORTI: { 'Alface': 4.50 } }, q2: { ... } }
  cmv: {},        // { semana_1: { faturamento: 100000, meta_pct: 30, notas: [] } }
  dre: {},        // { 'YYYY-MM': { impostos_pct, mao_obra_propria, mao_obra_terceiros, despesas: {} } }
  fichasMapping: {} // { 'Nome do prato (PDV)': 'Nome da ficha técnica' }
};

// ── DRE: mês de navegação ─────────────────────────────────────
let dreMesKey = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
})();

// ── Calendário de semanas ─────────────────────────────────────
// ── Semanas ISO (Segunda a Domingo) ──────────────────────────
function getISOWeekNum(d) {
  const date = new Date(d);
  date.setHours(0,0,0,0);
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7);
  const week1 = new Date(date.getFullYear(), 0, 4);
  return 1 + Math.round(((date - week1) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
}

function getWeekKey(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1); // vai para segunda-feira
  return `${d.getFullYear()}-W${String(getISOWeekNum(d)).padStart(2, '0')}`;
}

function getWeekMonday(weekKey) {
  const [yr, wStr] = weekKey.split('-W');
  const week = parseInt(wStr);
  const jan4 = new Date(parseInt(yr), 0, 4);
  const jan4Day = jan4.getDay() || 7;
  const week1Mon = new Date(jan4 - (jan4Day - 1) * 86400000);
  return new Date(week1Mon.getTime() + (week - 1) * 7 * 86400000);
}

function getWeekLabel(weekKey) {
  const mon = getWeekMonday(weekKey);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  const f = d => d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
  const wNum = getISOWeekNum(mon);
  return `Sem. ${wNum} · ${f(mon)} – ${f(sun)}`;
}

function prevWeek() {
  const mon = getWeekMonday(state.semana);
  mon.setDate(mon.getDate() - 7);
  switchWeek(getWeekKey(mon));
}

function nextWeek() {
  const mon = getWeekMonday(state.semana);
  mon.setDate(mon.getDate() + 7);
  switchWeek(getWeekKey(mon));
}

function getNextWeekKey(weekKey) {
  const mon = getWeekMonday(weekKey);
  mon.setDate(mon.getDate() + 7);
  return getWeekKey(mon);
}

// Retorna true se nota.data (DD/MM/YYYY) cai dentro do mês 'YYYY-MM'
function notaInMes(nota, mesKey) {
  if (!nota?.data) return false;
  const p = nota.data.split('/');
  if (p.length !== 3) return false;
  return `${p[2]}-${p[1].padStart(2,'0')}` === mesKey;
}

// Agrega notas de todas as semanas filtrando por data real da nota
function getNotasMes(mesKey) {
  const notas = [];
  Object.values(state.cmv || {}).forEach(dw => {
    (dw?.notas || []).forEach(n => { if (notaInMes(n, mesKey)) notas.push(n); });
  });
  return notas;
}

// Soma faturamento semanal das semanas com segunda-feira no mês (denominador operacional)
function getFatMes(mesKey) {
  let fat = 0;
  const [yr, mo] = mesKey.split('-').map(Number);
  Object.entries(state.cmv || {}).forEach(([key, dw]) => {
    if (!/^\d{4}-W\d{2}$/.test(key)) return;
    const mon = getWeekMonday(key);
    if (mon.getFullYear() === yr && mon.getMonth() + 1 === mo && dw?.faturamento > 0)
      fat += dw.faturamento;
  });
  return fat;
}

// ── Helpers de cotação ────────────────────────────────────────
function getQuinzena(semana) {
  if (typeof semana === 'string' && semana.includes('-W')) {
    return parseInt(semana.split('-W')[1]) % 2 === 0 ? 'q2' : 'q1';
  }
  return semana <= 2 ? 'q1' : 'q2';
}
function getRefSemana(semana)     { return semana <= 2 ? 1 : 3; }
function isCotacaoRequired(semana){ return false; }

function getItemPrice(sectionKey, itemName) {
  const q = getQuinzena(state.semana);
  return (((state.cotacoes || {})[q] || {})[sectionKey] || {})[itemName];
}

function getLastPrice(sectionKey, itemName) {
  const cotacoes = state.cotacoes || {};
  const q        = getQuinzena(state.semana);
  const other    = q === 'q1' ? 'q2' : 'q1';
  const cur  = ((cotacoes[q]     || {})[sectionKey] || {})[itemName];
  const prev = ((cotacoes[other] || {})[sectionKey] || {})[itemName];
  // Retorna o mais recente disponível
  return cur !== undefined ? cur : prev;
}

function getPriceVariationPct(sectionKey, itemName) {
  const cotacoes = state.cotacoes || {};
  const q        = getQuinzena(state.semana);
  const other    = q === 'q1' ? 'q2' : 'q1';
  const cur  = ((cotacoes[q]     || {})[sectionKey] || {})[itemName];
  const prev = ((cotacoes[other] || {})[sectionKey] || {})[itemName];
  if (cur === undefined || prev === undefined || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

let saveTimer = null;

// ── Inicialização ─────────────────────────────────────────────
async function init() {
  const unitNameEl = document.getElementById('invUnitName');
  if (unitNameEl) unitNameEl.textContent = UNIT_NAME;

  if (IS_ADMIN || IS_LOJA) {
    const logoutBtn = document.getElementById('invLogoutBtn');
    if (logoutBtn) {
      logoutBtn.style.display = 'inline-flex';
      if (_session && _session.nome) logoutBtn.textContent = `↩ ${_session.nome}`;
    }
  }

  loadState();
  updateCloudStatus('sync');
  await Promise.all([loadGeminiKey(), loadPins(), loadLinhas()]);

  await loadUnitConfig();
  applyUnitConfig();
  initFichas();

  // Garante semana ISO válida; migra formato antigo (1/2/3/4)
  if (!state.semana || !/^\d{4}-W\d{2}$/.test(state.semana)) {
    state.semana = getWeekKey(); // semana atual (segunda-feira desta semana)
  }

  buildTabs();
  buildSections();
  updateAllBadges();
  updateWeekNav();
  if (!IS_ADMIN) {
    const dreBtn = document.querySelector('[data-view="dre"]');
    if (dreBtn) dreBtn.style.display = 'none';
  }
  setupEtiquetasNav();
  await loadFromCloud();
  // Corrige semana novamente caso cloud tenha sobrescrito com formato antigo
  if (!state.semana || !/^\d{4}-W\d{2}$/.test(String(state.semana))) {
    state.semana = getWeekKey();
  }
  updateWeekNav();
  switchView('dashboard');
}

// ── Views (bottom nav) ────────────────────────────────────────

const LOJA_ALLOWED_VIEWS = ['dashboard', 'contagem', 'etiquetas'];

function switchView(view) {
  if (view === 'dre' && !IS_ADMIN) return;
  if (view === 'etiquetas' && !ETIQUETAS_ENABLED) return;
  if (IS_LOJA && !LOJA_ALLOWED_VIEWS.includes(view)) return;
  document.querySelectorAll('.app-nav-item').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.view === view));

  ['dashboard','contagem','cmv','notas','config','comparativo','dre','etiquetas'].forEach(v => {
    const el = document.getElementById('view-' + v);
    if (el) el.style.display = v === view ? '' : 'none';
  });

  // Tabs de seção e barra de pesquisa só na contagem
  const invTabs   = document.getElementById('invTabs');
  const searchBar = document.querySelector('.inv-search-bar');
  if (invTabs)   invTabs.style.display   = view === 'contagem' ? '' : 'none';
  if (searchBar) searchBar.style.display = view === 'contagem' ? '' : 'none';

  if (view === 'dashboard')   renderDashboard();
  if (view === 'contagem')    renderContagemDash();
  if (view === 'cmv')         renderCMVPanel();
  if (view === 'notas')       renderNotasPanel();
  if (view === 'config')      renderConfigView();
  if (view === 'comparativo') renderComparativo();
  if (view === 'dre')         renderDRE();
  if (view === 'etiquetas')   renderEtiquetas();
}

function renderDashboard() {
  const el = document.getElementById('dashboardContent');
  if (!el) return;

  const d     = getCMVData();
  const fat   = d.faturamento;
  const notas = d.notas || [];
  const total = notas.reduce((s, n) => s + (n.valor || 0), 0);
  const pct   = d.meta_pct || 30;
  const cmvReal = fat > 0 ? total / fat * 100 : null;
  const meta    = fat ? fat * pct / 100 : null;
  const saldo   = meta !== null ? meta - total : null;
  const barColor = cmvReal == null ? '#9ca3af'
    : cmvReal > pct * 1.1 ? '#ef4444'
    : cmvReal > pct       ? '#f59e0b' : '#22c55e';

  const hoje = new Date();
  const mesCur = `${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,'0')}`;
  const notasMes = getNotasMes(mesCur);
  const gastoYTD = notasMes.reduce((s, n) => s + (n.valor || 0), 0);
  const fatYTD   = state.dre?.[mesCur]?.faturamento_real || 0;
  const cmvYTD  = fatYTD > 0 ? gastoYTD / fatYTD * 100 : null;
  const ytdColor = cmvYTD == null ? '#9ca3af'
    : cmvYTD > pct * 1.1 ? '#ef4444'
    : cmvYTD > pct       ? '#f59e0b' : '#22c55e';

  const allNotas = Object.values(state.cmv || {}).flatMap(d => d?.notas || []);
  // Dashboard usa apenas ts (momento do lançamento no app), nunca a data da NF
  const notasComTs = allNotas.filter(n => n.ts).sort((a, b) => b.ts - a.ts);
  const lastNotaObj = notasComTs[0];
  const lastNota = lastNotaObj
    ? new Date(lastNotaObj.ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—';
  const lastCount = state.lastCountDate
    ? new Date(state.lastCountDate).toLocaleDateString('pt-BR') : '—';

  try { el.innerHTML = `
    <div class="dash-header">
      <div class="dash-unit">${UNIT_NAME}</div>
      <div class="dash-week">${getWeekLabel(state.semana)}</div>
    </div>
    <div class="dash-kpis">
      <div class="dash-kpi">
        <span class="dash-kpi-label">CMV semana</span>
        <span class="dash-kpi-val" style="color:${barColor}">${cmvReal != null ? cmvReal.toFixed(1) + '%' : '—'}</span>
        <span class="dash-kpi-sub">meta ${pct}%</span>
      </div>
      <div class="dash-kpi">
        <span class="dash-kpi-label">CMV mês</span>
        <span class="dash-kpi-val" style="color:${ytdColor}">${cmvYTD != null ? cmvYTD.toFixed(1) + '%' : '—'}</span>
        <span class="dash-kpi-sub">R$ ${fmt(gastoYTD)}</span>
      </div>
    </div>
    <div class="dash-metrics">
      <div class="dash-metric">
        <span class="dash-metric-label">Gasto semana</span>
        <span class="dash-metric-val">R$ ${fmt(total)}</span>
      </div>
      <div class="dash-metric">
        <span class="dash-metric-label">Faturamento</span>
        <span class="dash-metric-val">${fat ? 'R$ ' + fmt(fat) : '—'}</span>
      </div>
      <div class="dash-metric">
        <span class="dash-metric-label">${saldo != null ? (saldo >= 0 ? 'Saldo' : 'Excesso') : 'Meta gasto'}</span>
        <span class="dash-metric-val" style="color:${saldo != null ? (saldo >= 0 ? '#16a34a' : '#dc2626') : 'inherit'}">
          ${saldo != null ? (saldo >= 0 ? '' : '−') + 'R$ ' + fmt(Math.abs(saldo)) : meta ? 'R$ ' + fmt(meta) : '—'}
        </span>
      </div>
      <div class="dash-metric">
        <span class="dash-metric-label">Última nota</span>
        <span class="dash-metric-val">${lastNota}</span>
      </div>
      <div class="dash-metric">
        <span class="dash-metric-label">Última contagem</span>
        <span class="dash-metric-val">${lastCount}</span>
      </div>
      <div class="dash-metric dash-metric-action" onclick="switchView('cmv')">
        <span class="dash-metric-label">Notas semana</span>
        <span class="dash-metric-val">${notas.length} nota${notas.length !== 1 ? 's' : ''} →</span>
      </div>
    </div>
  `; } catch(e) { el.innerHTML = '<p style="padding:20px;color:red;font-size:13px">Erro dashboard: ' + e.message + '</p>'; }
}

function renderConfigView() {
  const el = document.getElementById('configViewContent');
  if (!el) return;
  if (!IS_ADMIN) {
    el.innerHTML = '<p style="padding:40px 24px;text-align:center;color:#9ca3af;font-size:15px">Apenas administradores têm acesso às configurações.</p>';
    return;
  }
  el.innerHTML = `
    <div class="config-view">
      <div class="config-section-title">Conta</div>
      <button class="config-btn" onclick="openTrocarPin()">👤 Trocar meu PIN</button>
      <div class="config-section-title" style="margin-top:20px">CMV</div>
      <button class="config-btn" onclick="openCMVConfig()">⚙️ Faturamento e Meta CMV</button>
      <button class="config-btn" onclick="openLinhas()">📦 Linhas de produto</button>
      <button class="config-btn" onclick="openFichas()">📋 Fichas Técnicas</button>
      <div class="config-section-title" style="margin-top:20px">Integrações</div>
      <button class="config-btn" onclick="openGeminiKeyModal()">🔑 Chave Gemini (IA)</button>
      <div class="config-section-title" style="margin-top:20px"></div>
      <button class="config-btn config-btn-danger" onclick="logout()">↩ Sair</button>
    </div>
  `;
}

// ── Persistência ──────────────────────────────────────────────
function loadState() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = parsed;
    }
  } catch (e) { /* ignore */ }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(doSaveNow, 300);
}

function doSave() {
  state.lastSaved = new Date().toISOString();
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    updateSavedLabel();
    showToast('Salvo ✓');
    scheduleCloudSync();
  } catch (e) { /* ignore */ }
}

function doSaveNow() {
  state.lastSaved = new Date().toISOString();
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    updateSavedLabel();
    showToast('Salvo ✓');
    clearTimeout(cloudSyncTimer);
    syncToCloud();
  } catch (e) { /* ignore */ }
}

function updateSavedLabel() {
  const el = document.getElementById('invSaved');
  if (!el) return;
  if (state.lastSaved) {
    const d = new Date(state.lastSaved);
    el.textContent = 'Salvo ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
}

// ── Nav do módulo de Etiquetas (feature flag Batel-only + PIN LOJA) ──
function setupEtiquetasNav() {
  const bottomNav = document.getElementById('appBottomNav');
  if (!bottomNav) return;

  if (ETIQUETAS_ENABLED) {
    const configBtn = bottomNav.querySelector('[data-view="config"]');

    const etiquetasBtn = document.createElement('button');
    etiquetasBtn.className = 'app-nav-item';
    etiquetasBtn.dataset.view = 'etiquetas';
    etiquetasBtn.setAttribute('onclick', "switchView('etiquetas')");
    etiquetasBtn.innerHTML = `<span class="app-nav-icon">🏷️</span><span class="app-nav-label">Etiquetas</span>`;
    bottomNav.insertBefore(etiquetasBtn, configBtn || null);

    const checklistBtn = document.createElement('button');
    checklistBtn.className = 'app-nav-item';
    checklistBtn.setAttribute('onclick', 'abrirChecklist()');
    checklistBtn.innerHTML = `<span class="app-nav-icon">📋</span><span class="app-nav-label">Checklist</span>`;
    bottomNav.insertBefore(checklistBtn, configBtn || null);
  }

  if (IS_LOJA) {
    ['cmv', 'notas', 'comparativo', 'dre', 'config'].forEach(v => {
      const btn = bottomNav.querySelector(`[data-view="${v}"]`);
      if (btn) btn.style.display = 'none';
    });
  }
}

function abrirChecklist() {
  if (!CHECKLIST_URL) { showToast('Link do checklist ainda não configurado'); return; }
  window.open(CHECKLIST_URL, '_blank');
}

// ── Construção de tabs ────────────────────────────────────────
function buildTabs() {
  const nav = document.getElementById('invTabs');
  nav.innerHTML = SECTIONS.filter(s => s.key !== 'CMV' && s.key !== 'PRODUCAO').map(s => `
    <button class="inv-tab" data-key="${s.key}" onclick="switchTab('${s.key}')">
      ${s.label}
      ${s.key !== 'RESUMO' ? `<span class="inv-tab-badge" id="badge_${s.key}">0</span>` : ''}
    </button>
  `).join('');
}

// ── Mini dashboard de contagem ────────────────────────────────
function renderContagemDash() {
  const el = document.getElementById('contagemDash');
  if (!el) return;

  const weekKey = state.semana;
  let totalAll = 0, startedAll = 0, completedAll = 0;
  const sectionStats = [];

  for (const section of SECTIONS) {
    if (section.key === 'RESUMO' || section.key === 'CMV' || section.key === 'PRODUCAO') continue;
    const sData = (state.data[section.key] || {})[weekKey] || {};
    let started = 0, completed = 0, total = 0;
    for (const g of section.groups) {
      for (const item of g.items) {
        total++;
        const d = sData[item.name] || {};
        if (d.i !== undefined) started++;
        if (d.i !== undefined && d.f !== undefined) completed++;
      }
    }
    sectionStats.push({ key: section.key, label: section.label, started, completed, total });
    totalAll += total;
    startedAll += started;
    completedAll += completed;
  }

  const pct      = totalAll > 0 ? Math.round(startedAll / totalAll * 100) : 0;
  const missing  = totalAll - startedAll;
  const pctColor = pct === 100 ? '#16a34a' : pct >= 60 ? '#f59e0b' : '#dc2626';

  const lastCount = state.lastCountDate
    ? new Date(state.lastCountDate).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null;

  const chipsHtml = sectionStats.map(s => {
    const cls = (s.completed === s.total && s.total > 0) ? 'cntdash-chip-done'
      : s.started > 0 ? 'cntdash-chip-partial'
      : 'cntdash-chip-empty';
    const icon = (s.completed === s.total && s.total > 0) ? '✓ ' : '';
    return `<span class="cntdash-chip ${cls}" onclick="switchTab('${s.key}')">${icon}${escHtml(s.label)} <em>${s.started}/${s.total}</em></span>`;
  }).join('');

  const completedPct = totalAll > 0 ? Math.round(completedAll / totalAll * 100) : 0;

  el.innerHTML = `
    <div class="cntdash-card">
      <div class="cntdash-top-row">
        <div class="cntdash-pct-block">
          <span class="cntdash-pct" style="color:${pctColor}">${pct}%</span>
          <span class="cntdash-pct-sub">iniciado</span>
        </div>
        <div class="cntdash-info-block">
          <span class="cntdash-counts">${startedAll} de ${totalAll} itens iniciados</span>
          ${completedAll > 0 && completedAll < totalAll
            ? `<span class="cntdash-missing">${completedAll} completos · ${totalAll - startedAll} pendentes</span>`
            : completedAll === totalAll && totalAll > 0
            ? `<span class="cntdash-done">Contagem completa ✓</span>`
            : missing > 0
            ? `<span class="cntdash-missing">${missing} item${missing !== 1 ? 'ns' : ''} sem inicial</span>`
            : ''}
          ${lastCount ? `<span class="cntdash-last">Últ. atualização: ${lastCount}</span>` : ''}
        </div>
      </div>
      <div class="cntdash-bar-bg">
        <div class="cntdash-bar-fill" style="width:${pct}%;background:${pctColor}"></div>
        ${completedPct > 0 ? `<div class="cntdash-bar-complete" style="width:${completedPct}%"></div>` : ''}
      </div>
      <div class="cntdash-chips">${chipsHtml}</div>
      <button class="cntdash-relat-btn" onclick="openRelatorioSemanal()">📊 Relatório semana vs semana</button>
    </div>`;
}

// ── Construção de seções ──────────────────────────────────────
function buildSections() {
  const main = document.getElementById('view-contagem');
  let html = '<div id="contagemDash" class="contagem-dash-wrap"></div>';

  for (const section of SECTIONS) {
    if (section.key === 'RESUMO') {
      html += `<div class="inv-section" id="sec_RESUMO"><div id="resumoContent"></div></div>`;
      continue;
    }
    if (section.key === 'CMV') continue;

    let groupsHtml = '';
    for (const g of section.groups) {
      groupsHtml += `<p class="inv-section-title">${g.group}</p>`;
      for (const item of g.items) {
        const id = makeId(section.key, item.name);
        groupsHtml += itemCard(section.key, item, id);
      }
      if (IS_ADMIN) {
        groupsHtml += `<button class="inv-add-item-btn" data-section="${escHtml(section.key)}" data-group="${escHtml(g.group)}" onclick="openAddItemFromBtn(this)">+ Incluir insumo em ${escHtml(g.group)}</button>`;
      }
    }

    html += `<div class="inv-section" id="sec_${section.key}">${groupsHtml}</div>`;
  }

  main.innerHTML = html;

  // Restore saved values
  restoreValues();
  renderContagemDash();
  updateSavedLabel();
}

function itemCard(sectionKey, item, id) {
  const adminControls = IS_ADMIN ? `
    <div class="inv-item-admin-btns">
      <button class="inv-item-btn-del" data-section="${escHtml(sectionKey)}" data-name="${escHtml(item.name)}"
              onclick="deleteItemFromCard(this)" title="Remover insumo">🗑</button>
    </div>` : '';

  return `
    <div class="inv-item" id="card_${id}">
      <div class="inv-item-header">
        <div class="inv-item-name">
          ${escHtml(item.name)}
          <span class="inv-item-unit">${escHtml(item.unit)}</span>
        </div>
        ${adminControls}
      </div>

      <!-- Preço — último valor pago + variação -->
      <div class="inv-preco-row-simple">
        <span class="inv-preco-label">Preço</span>
        <span class="inv-preco-prefix-simple">R$</span>
        <input class="inv-preco-input-simple" type="number" inputmode="decimal"
               min="0" step="0.01" id="p_${id}" placeholder="—"
               oninput="onPriceChange('${sectionKey}','${escHtml(item.name)}',this.value)">
        <span class="inv-preco-unit-label">/ ${escHtml(item.unit)}</span>
        <span class="inv-preco-hint" id="hint_${id}"></span>
        <span class="inv-preco-var" id="var_${id}"></span>
      </div>

      <!-- Campos de contagem: Inicial e Entradas são somente leitura -->
      <div class="inv-fields">
        <div class="inv-field inv-field-locked">
          <label>Inicial <span class="inv-lock-badge">sem. ant.</span></label>
          <input type="number" inputmode="decimal" min="0" step="any"
                 id="i_${id}" placeholder="—" readonly>
        </div>
        <div class="inv-field entrada inv-field-locked">
          <label>Entradas <span class="inv-lock-badge">NF</span>${IS_ADMIN ? ` <button class="inv-entry-unlock" onclick="unlockEntrada('${id}','${sectionKey}','${escHtml(item.name)}')" title="Editar entrada manualmente">✏</button>` : ''}</label>
          <input type="number" inputmode="decimal" min="0" step="any"
                 id="e_${id}" placeholder="—" readonly
                 oninput="onFieldChange('${sectionKey}','${escHtml(item.name)}','e',this.value)">
        </div>
        <div class="inv-field">
          <label>Final</label>
          <input type="number" inputmode="decimal" min="0" step="any"
                 id="f_${id}" placeholder="—"
                 oninput="onFieldChange('${sectionKey}','${escHtml(item.name)}','f',this.value)">
        </div>
      </div>
      <div class="inv-consumo">
        <span class="inv-consumo-label">Consumo:</span>
        <span class="inv-consumo-value zero" id="c_${id}">—</span>
        <span style="font-size:10px;color:#aaa;margin-left:4px" id="cf_${id}"></span>
        <span style="font-size:11px;font-weight:600;color:#D97706;margin-left:8px" id="custo_${id}"></span>
      </div>
    </div>`;
}

function restoreValues() {
  for (const section of SECTIONS) {
    if (section.key === 'RESUMO') continue;
    const weekKey = state.semana;
    const sData = (state.data[section.key] || {})[weekKey] || {};

    for (const g of section.groups) {
      for (const item of g.items) {
        const id = makeId(section.key, item.name);
        const saved = sData[item.name] || {};

        const iEl  = document.getElementById('i_' + id);
        const eEl  = document.getElementById('e_' + id);
        const fEl  = document.getElementById('f_' + id);
        const pEl  = document.getElementById('p_' + id);
        if (iEl) iEl.value = saved.i !== undefined ? saved.i : '';
        if (eEl) eEl.value = saved.e !== undefined ? saved.e : '';
        if (fEl) fEl.value = saved.f !== undefined ? saved.f : '';

        // Restaurar preço da quinzena atual
        const price = getItemPrice(section.key, item.name);
        if (pEl && price !== undefined) pEl.value = price;

        // Último valor pago (outra quinzena) como hint
        updatePriceHint(section.key, item.name, id);

        updateCotacaoBadge(id);
        updateLockState(section.key, item.name, id);
        updateConsumption(id);
        updateCardFilled(id);
      }
    }
  }
}

// ── Mudança de campo ──────────────────────────────────────────
function onFieldChange(sectionKey, itemName, field, rawValue) {
  const weekKey = state.semana;
  if (!state.data[sectionKey]) state.data[sectionKey] = {};
  if (!state.data[sectionKey][weekKey]) state.data[sectionKey][weekKey] = {};
  if (!state.data[sectionKey][weekKey][itemName]) state.data[sectionKey][weekKey][itemName] = {};

  const val = rawValue === '' ? undefined : parseFloat(rawValue);
  if (val === undefined) {
    delete state.data[sectionKey][weekKey][itemName][field];
  } else {
    state.data[sectionKey][weekKey][itemName][field] = val;
  }

  // Quando Final é preenchido, propaga automaticamente como Inicial da semana seguinte
  if (field === 'f' && val !== undefined) {
    const nextKey = getNextWeekKey(weekKey);
    if (!state.data[sectionKey][nextKey]) state.data[sectionKey][nextKey] = {};
    if (!state.data[sectionKey][nextKey][itemName]) state.data[sectionKey][nextKey][itemName] = {};
    // Só preenche se o Inicial da próxima semana ainda não foi tocado pelo usuário
    if (state.data[sectionKey][nextKey][itemName].i === undefined) {
      state.data[sectionKey][nextKey][itemName].i = val;
    }
  }

  state.lastCountDate = new Date().toISOString();
  const id = makeId(sectionKey, itemName);
  updateConsumption(id);
  updateCardFilled(id);
  updateBadge(sectionKey);
  renderContagemDash();
  scheduleSave();
}

// Desbloqueia campo Entradas para edição manual (somente admin)
function unlockEntrada(id, sectionKey, itemName) {
  if (!IS_ADMIN) return;
  const inp   = document.getElementById('e_' + id);
  const field = inp?.closest('.inv-field');
  if (!inp) return;
  inp.removeAttribute('readonly');
  if (field) field.classList.remove('inv-field-locked');
  inp.focus();
}

// ── Cotação de preço ──────────────────────────────────────────
function onPriceChange(sectionKey, itemName, rawValue) {
  const q = getQuinzena(state.semana);
  if (!state.cotacoes)            state.cotacoes = {};
  if (!state.cotacoes[q])         state.cotacoes[q] = {};
  if (!state.cotacoes[q][sectionKey]) state.cotacoes[q][sectionKey] = {};

  const val = rawValue === '' ? undefined : parseFloat(rawValue);
  if (val === undefined) {
    delete state.cotacoes[q][sectionKey][itemName];
  } else {
    state.cotacoes[q][sectionKey][itemName] = val;
    // Histórico semanal de preços para Comparativo
    if (!state.precoSem) state.precoSem = {};
    if (!state.precoSem[state.semana]) state.precoSem[state.semana] = {};
    if (!state.precoSem[state.semana][sectionKey]) state.precoSem[state.semana][sectionKey] = {};
    state.precoSem[state.semana][sectionKey][itemName] = val;
  }

  const id = makeId(sectionKey, itemName);
  updateLockState(sectionKey, itemName, id);
  updatePriceHint(sectionKey, itemName, id);
  updateConsumption(id);
  scheduleSave();
}

function updatePriceHint(sectionKey, itemName, id) {
  const hintEl = document.getElementById('hint_' + id);
  const varEl  = document.getElementById('var_' + id);
  if (!hintEl) return;

  const cotacoes = state.cotacoes || {};
  const q        = getQuinzena(state.semana);
  const other    = q === 'q1' ? 'q2' : 'q1';
  const cur  = ((cotacoes[q]     || {})[sectionKey] || {})[itemName];
  const prev = ((cotacoes[other] || {})[sectionKey] || {})[itemName];

  // Hint: mostra preço da outra quinzena se não há preço atual
  if (cur === undefined && prev !== undefined) {
    hintEl.textContent = `Últ: R$ ${prev.toFixed(2).replace('.',',')}`;
    hintEl.style.display = 'inline';
  } else {
    hintEl.textContent = '';
    hintEl.style.display = 'none';
  }

  // Variação de preço
  if (varEl) {
    if (cur !== undefined && prev !== undefined && prev > 0) {
      const pct = ((cur - prev) / prev) * 100;
      if (Math.abs(pct) >= 10) {
        const up   = pct > 0;
        varEl.textContent = `${up ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}%`;
        varEl.className   = 'inv-preco-var ' + (up ? 'up' : 'down');
        varEl.style.display = 'inline';
      } else {
        varEl.textContent   = '';
        varEl.style.display = 'none';
      }
    } else {
      varEl.textContent   = '';
      varEl.style.display = 'none';
    }
  }
}

function updateLockState(sectionKey, itemName, id) {
  // cotação não é mais obrigatória — nunca bloqueia
  const card = document.getElementById('card_' + id);
  if (card) card.classList.remove('locked');
  ['i_', 'e_', 'f_'].forEach(prefix => {
    const el = document.getElementById(prefix + id);
    if (el) el.disabled = false;
  });
}

function updateCotacaoBadge(id) {
  // sem badge obrigatório — nada a fazer
}

function updateConsumption(id) {
  const iEl = document.getElementById('i_' + id);
  const eEl = document.getElementById('e_' + id);
  const fEl = document.getElementById('f_' + id);
  const cEl = document.getElementById('c_' + id);
  const cfEl = document.getElementById('cf_' + id);
  if (!iEl || !fEl || !cEl) return;

  const i = iEl.value !== '' ? parseFloat(iEl.value) : null;
  const e = eEl && eEl.value !== '' ? parseFloat(eEl.value) : 0;
  const f = fEl.value !== '' ? parseFloat(fEl.value) : null;

  const custoEl = document.getElementById('custo_' + id);

  if (i === null || f === null) {
    cEl.textContent = '—';
    cEl.className = 'inv-consumo-value zero';
    if (cfEl)   cfEl.textContent = '';
    if (custoEl) custoEl.textContent = '';
    return;
  }

  // Consumo = Inicial + Entradas - Final
  const c = i + e - f;
  if (cfEl) cfEl.textContent = e > 0 ? `(${formatNum(i)}+${formatNum(e)}−${formatNum(f)})` : '';

  if (c > 0) {
    cEl.textContent = formatNum(c);
    cEl.className = 'inv-consumo-value positive';
  } else if (c < 0) {
    cEl.textContent = formatNum(c);
    cEl.className = 'inv-consumo-value negative';
  } else {
    cEl.textContent = '0';
    cEl.className = 'inv-consumo-value zero';
  }

  // Custo estimado = consumo × preço
  if (custoEl) {
    const pEl = document.getElementById('p_' + id);
    const price = pEl && pEl.value !== '' ? parseFloat(pEl.value) : null;
    if (price !== null && c > 0) {
      custoEl.textContent = '≈ R$ ' + (c * price).toFixed(2).replace('.', ',');
    } else {
      custoEl.textContent = '';
    }
  }
}

function updateCardFilled(id) {
  const card = document.getElementById('card_' + id);
  if (!card) return;
  const iEl = document.getElementById('i_' + id);
  const fEl = document.getElementById('f_' + id);
  // Entradas é opcional — card preenchido se tiver Inicial e Final
  const filled = iEl && fEl && iEl.value !== '' && fEl.value !== '';
  card.classList.toggle('filled', filled);
}

// ── Badges ────────────────────────────────────────────────────
function updateBadge(sectionKey) {
  const section = SECTIONS.find(s => s.key === sectionKey);
  if (!section || section.key === 'RESUMO') return;

  const weekKey = state.semana;
  const sData = (state.data[sectionKey] || {})[weekKey] || {};

  let filled = 0, total = 0;
  for (const g of section.groups) {
    for (const item of g.items) {
      total++;
      const d = sData[item.name] || {};
      if (d.i !== undefined && d.f !== undefined) filled++;
    }
  }

  const badge = document.getElementById('badge_' + sectionKey);
  if (badge) badge.textContent = `${filled}/${total}`;
}

function updateAllBadges() {
  for (const s of SECTIONS) {
    if (s.key !== 'RESUMO') updateBadge(s.key);
  }
}

// ── Navegação de abas ─────────────────────────────────────────
function filterInventory(q) {
  const query = q.toLowerCase().trim();
  const clearBtn = document.getElementById('invSearchClear');
  if (clearBtn) clearBtn.style.display = query ? 'block' : 'none';

  document.querySelectorAll('#view-contagem .inv-item').forEach(card => {
    const name = (card.querySelector('.inv-item-name')?.textContent || '').toLowerCase();
    card.style.display = (!query || name.includes(query)) ? '' : 'none';
  });

  // Mostra/esconde títulos de grupo sem itens visíveis
  document.querySelectorAll('#view-contagem .inv-section').forEach(sec => {
    sec.querySelectorAll('.inv-section-title').forEach(title => {
      if (!query) { title.style.display = ''; return; }
      let sib = title.nextElementSibling;
      let hasVisible = false;
      while (sib && !sib.classList.contains('inv-section-title')) {
        if (sib.classList.contains('inv-item') && sib.style.display !== 'none') hasVisible = true;
        sib = sib.nextElementSibling;
      }
      title.style.display = hasVisible ? '' : 'none';
    });
  });

  // Se pesquisando, mostra todas as sections; se não, volta à tab ativa
  if (query) {
    document.querySelectorAll('#view-contagem .inv-section').forEach(s => {
      if (s.id !== 'sec_CMV' && s.id !== 'sec_RESUMO') s.classList.add('active');
    });
  } else {
    const activeTab = document.querySelector('.inv-tab.active');
    if (activeTab) switchTab(activeTab.dataset.key);
  }
}

function clearInventorySearch() {
  const inp = document.getElementById('invSearch');
  if (inp) { inp.value = ''; filterInventory(''); inp.focus(); }
}

function switchTab(key) {
  // Limpa pesquisa ao trocar de tab
  const inp = document.getElementById('invSearch');
  if (inp && inp.value) { inp.value = ''; filterInventory(''); }

  document.querySelectorAll('.inv-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.key === key);
  });
  document.querySelectorAll('.inv-section').forEach(s => {
    s.classList.toggle('active', s.id === 'sec_' + key);
  });

  if (key === 'RESUMO') {
    document.getElementById('invOverlay').classList.add('open');
    document.getElementById('invPin').value = '';
    document.getElementById('invPin').classList.remove('error');
    setTimeout(() => document.getElementById('invPin').focus(), 100);
  }
}

// ── Semana ────────────────────────────────────────────────────
function getCurrentView() {
  const views = ['dashboard','contagem','cmv','notas','config','comparativo','dre','etiquetas'];
  for (const v of views) {
    const el = document.getElementById('view-' + v);
    if (el && el.style.display !== 'none') return v;
  }
  return 'dashboard';
}

function switchWeek(weekKey) {
  state.semana = weekKey;
  updateWeekNav();
  updateAllBadges();
  const view = getCurrentView();
  if (view === 'contagem')    { restoreValues(); renderContagemDash(); }
  if (view === 'dashboard')   renderDashboard();
  if (view === 'cmv')         renderCMVPanel();
  if (view === 'notas')       renderNotasPanel();
  if (view === 'comparativo') renderComparativo();
  if (view === 'dre')         renderDRE();
  scheduleSave();
}

function updateWeekNav() {
  const label = document.getElementById('invWeekLabel');
  if (label && state.semana) label.textContent = getWeekLabel(state.semana);
}

function updateWeekButtons() { updateWeekNav(); } // alias compat

// ── PIN / Resumo ──────────────────────────────────────────────
function checkPin() {
  const val = document.getElementById('invPin').value;
  const globalAdmins = UNIT_ADMINS.global || [];
  const unitAdmins   = UNIT_ADMINS[UNIT_ID] || [];

  const globalMatch = globalAdmins.find(a => a.pin === val);
  const unitMatch   = !globalMatch && unitAdmins.find(a => a.pin === val);

  if (globalMatch || unitMatch) {
    document.getElementById('invOverlay').classList.remove('open');

    // Se já é admin (re-autenticação para ação específica), só executa callback
    if (IS_ADMIN) {
      if (window._pinCallback) {
        window._pinCallback();
        window._pinCallback = null;
      } else {
        renderResumo();
      }
      return;
    }

    // Primeiro login: salva sessão e recarrega para IS_ADMIN ser reavaliado
    const matchedAdmin = globalMatch || unitMatch;
    const session = {
      isAdmin:  true,
      isGlobal: Boolean(globalMatch && !globalMatch.units),
      units:    globalMatch?.units || null,
      unidade:  UNIT_ID,
      nome:     matchedAdmin.nome,
    };
    sessionStorage.setItem('inv_session', JSON.stringify(session));
    location.reload();
  } else {
    const input = document.getElementById('invPin');
    input.classList.add('error');
    input.value = '';
    setTimeout(() => input.classList.remove('error'), 400);
  }
}

function closePin() {
  document.getElementById('invOverlay').classList.remove('open');
  switchTab(SECTIONS[0].key);
}

function renderResumo() {
  const container = document.getElementById('resumoContent');

  const cards = SECTIONS.filter(s => s.key !== 'RESUMO').map(section => {
    const weekKey = state.semana;
    const sData = (state.data[section.key] || {})[weekKey] || {};
    let filled = 0, total = 0, totalConsumo = 0, totalCusto = 0;

    for (const g of section.groups) {
      for (const item of g.items) {
        total++;
        const d     = sData[item.name] || {};
        const price = getItemPrice(section.key, item.name);
        if (d.i !== undefined && d.f !== undefined) {
          filled++;
          const c = d.i + (d.e || 0) - d.f;
          totalConsumo += c;
          if (price !== undefined && c > 0) totalCusto += c * price;
        }
      }
    }

    const pct = total > 0 ? filled / total : 0;
    let statusClass, statusText;
    if (pct === 1) { statusClass = 'completo'; statusText = 'Completo'; }
    else if (pct > 0) { statusClass = 'andamento'; statusText = 'Em andamento'; }
    else { statusClass = 'nao-iniciado'; statusText = 'Não iniciado'; }

    return `
      <div class="inv-resumo-card" onclick="toggleDetail('${section.key}')">
        <div class="inv-resumo-card-title">${section.label}</div>
        <div class="inv-resumo-card-count">${filled}<span style="font-size:14px;font-weight:500;color:#999">/${total}</span></div>
        <div class="inv-resumo-card-sub">Consumo: ${formatNum(totalConsumo)} · Custo: R$ ${totalCusto > 0 ? totalCusto.toFixed(2).replace('.',',') : '—'}</div>
        <span class="inv-resumo-status ${statusClass}">${statusText}</span>
        <div class="inv-resumo-detail" id="detail_${section.key}">
          ${renderDetailTable(section, sData)}
        </div>
      </div>`;
  }).join('');

  container.innerHTML = `
    <p class="inv-section-title" style="margin-bottom:16px">${getWeekLabel(state.semana)} — Resumo Geral</p>
    <div class="inv-resumo-cards">${cards}</div>
    <div class="inv-resumo-actions">
      <button class="inv-btn inv-btn-primary" onclick="exportCSV()">⬇ Exportar CSV</button>
      <button class="inv-btn inv-btn-danger" onclick="confirmClear()">Limpar dados da semana</button>
    </div>
    <div class="inv-footer">PIN: ${OWNER_PIN} · Dados salvos neste dispositivo</div>`;
}

function renderDetailTable(section, sData) {
  let rows = '';
  for (const g of section.groups) {
    for (const item of g.items) {
      const d = sData[item.name] || {};
      const hasData = d.i !== undefined && d.f !== undefined;
      if (!hasData) continue;
      const e     = d.e || 0;
      const c     = d.i + e - d.f;
      const price = getItemPrice(section.key, item.name);
      const custo = (price !== undefined && c > 0) ? (c * price).toFixed(2).replace('.', ',') : '—';
      const cls   = c > 0 ? 'td-positive' : c < 0 ? 'td-negative' : 'td-zero';
      rows += `<tr>
        <td>${escHtml(item.name)}</td>
        <td>${formatNum(d.i)}</td>
        <td>${e > 0 ? formatNum(e) : '—'}</td>
        <td>${formatNum(d.f)}</td>
        <td class="${cls}">${formatNum(c)}</td>
        <td>${price !== undefined ? 'R$ ' + price.toFixed(2).replace('.',',') : '—'}</td>
        <td>${custo !== '—' ? 'R$ ' + custo : '—'}</td>
      </tr>`;
    }
  }
  if (!rows) return '<p style="font-size:12px;color:#999;padding:8px">Nenhum item preenchido</p>';
  return `<table class="inv-detail-table">
    <thead><tr><th>Item</th><th>Inicial</th><th>Entradas</th><th>Final</th><th>Consumo</th><th>Preço</th><th>Custo</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function toggleDetail(sectionKey) {
  const el = document.getElementById('detail_' + sectionKey);
  if (el) el.classList.toggle('open');
}

// ── Exportar CSV ──────────────────────────────────────────────
function exportCSV() {
  const rows = ['Secao,Item,Unidade,Semana,Preco,Inicial,Entradas,Final,Consumo,Custo'];
  const weekKey = state.semana;

  for (const section of SECTIONS) {
    if (section.key === 'RESUMO') continue;
    const sData = (state.data[section.key] || {})[weekKey] || {};

    for (const g of section.groups) {
      for (const item of g.items) {
        const d     = sData[item.name] || {};
        const price = getItemPrice(section.key, item.name);
        const i     = d.i !== undefined ? d.i : '';
        const e     = d.e !== undefined ? d.e : '';
        const f     = d.f !== undefined ? d.f : '';
        const eVal  = d.e || 0;
        const c     = (d.i !== undefined && d.f !== undefined) ? d.i + eVal - d.f : '';
        const custo = (price !== undefined && typeof c === 'number' && c > 0)
                      ? (c * price).toFixed(2) : '';
        rows.push([
          csvCell(section.label),
          csvCell(item.name),
          csvCell(item.unit),
          state.semana,
          price !== undefined ? price.toFixed(2) : '',
          i, e, f, c, custo
        ].join(','));
      }
    }
  }

  const csv = rows.join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `inventario_semana_${state.semana}_${today}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function confirmClear() {
  if (confirm(`Tem certeza que quer apagar todos os dados de ${getWeekLabel(state.semana)}? Esta ação não pode ser desfeita.`)) {
    const weekKey = state.semana;
    for (const section of SECTIONS) {
      if (state.data[section.key]) {
        delete state.data[section.key][weekKey];
      }
    }
    doSave();
    restoreValues();
    updateAllBadges();
    renderResumo();
    showToast('Semana apagada');
  }
}

// ── CMV ───────────────────────────────────────────────────────
function getCMVData(weekKey) {
  const key = weekKey || state.semana;
  if (!state.cmv) state.cmv = {};
  if (!state.cmv[key]) state.cmv[key] = { faturamento: null, meta_pct: 30, notas: [] };
  return state.cmv[key];
}

function renderCMV() {
  const container = document.getElementById('cmvContent');
  if (!container) return;
  const d      = getCMVData();
  const fat    = d.faturamento;
  const pct    = d.meta_pct || 30;
  const notas  = d.notas || [];
  const total  = notas.reduce((s, n) => s + (n.valor || 0), 0);
  const meta   = fat ? fat * pct / 100 : null;
  const saldo  = meta !== null ? meta - total : null;
  const cmvReal = fat ? (total / fat * 100) : null;
  const progPct = meta ? Math.min(total / meta * 100, 100) : 0;
  const _prevMon = getWeekMonday(state.semana);
  _prevMon.setDate(_prevMon.getDate() - 7);
  const semRef = getWeekLabel(getWeekKey(_prevMon));

  // Cor da barra
  let barColor = '#22c55e';
  if (progPct >= 100) barColor = '#ef4444';
  else if (progPct >= 80) barColor = '#f59e0b';

  // Card de configuração (sempre visível, campos bloqueados sem PIN)
  const configHtml = `
    <div class="cmv-config-card" id="cmvConfigCard">
      <div class="cmv-config-header">
        <span class="cmv-config-title">Configuração (${semRef})</span>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="cmv-config-pin-btn" id="cmvConfigBtn" onclick="openCMVConfig()">🔒 Configurar</button>
        </div>
      </div>
      <div class="cmv-config-fields" id="cmvConfigFields" style="display:none">
        <div class="cmv-config-row">
          <label>Faturamento da ${semRef}</label>
          <div class="cmv-input-wrap">
            <span class="cmv-prefix">R$</span>
            <input type="number" inputmode="decimal" id="cmvFaturamento" placeholder="0,00"
                   value="${fat || ''}" oninput="onCMVConfigChange()">
          </div>
        </div>
        <div class="cmv-config-row">
          <label>Meta CMV (%)</label>
          <div class="cmv-input-wrap">
            <input type="number" inputmode="decimal" id="cmvMetaPct" placeholder="30"
                   value="${pct}" min="1" max="100" oninput="onCMVConfigChange()">
            <span class="cmv-suffix">%</span>
          </div>
        </div>
        ${meta !== null ? `<div class="cmv-meta-result">Meta de gasto: <strong>R$ ${fmt(meta)}</strong></div>` : ''}
      </div>
    </div>`;

  // Painel de progresso
  const painelHtml = fat ? `
    <div class="cmv-painel">
      <div class="cmv-painel-top">
        <div>
          <div class="cmv-painel-label">Gasto até agora</div>
          <div class="cmv-painel-valor">R$ ${fmt(total)}</div>
        </div>
        <div style="text-align:right">
          <div class="cmv-painel-label">Meta</div>
          <div class="cmv-painel-valor">R$ ${fmt(meta)}</div>
        </div>
      </div>
      <div class="cmv-bar-bg">
        <div class="cmv-bar-fill" style="width:${progPct}%;background:${barColor}"></div>
      </div>
      <div class="cmv-painel-bottom">
        <span class="cmv-cmv-real" style="color:${barColor}">CMV: ${cmvReal.toFixed(1)}%</span>
        <span class="cmv-saldo ${saldo < 0 ? 'negativo' : ''}">
          ${saldo >= 0 ? `Saldo: R$ ${fmt(saldo)}` : `⚠ Estourou R$ ${fmt(Math.abs(saldo))}`}
        </span>
      </div>
    </div>` : `
    <div class="cmv-painel cmv-painel-vazio">
      <span>Configure o faturamento para ver o painel</span>
    </div>`;

  // Lista de notas
  const notasHtml = notas.length ? notas.map(n => `
    <div class="cmv-nota">
      <div class="cmv-nota-info">
        <span class="cmv-nota-fornecedor">${escHtml(n.fornecedor)}</span>
        <span class="cmv-nota-data">${n.data || ''}</span>
      </div>
      <div class="cmv-nota-right">
        <span class="cmv-nota-valor">R$ ${fmt(n.valor)}</span>
        <button class="cmv-nota-del" onclick="deleteNota('${n.id}')">✕</button>
      </div>
    </div>`).join('') : `<p class="cmv-notas-vazio">Nenhuma nota inserida ainda</p>`;

  container.innerHTML = `
    <p class="inv-section-title" style="margin-bottom:12px">CMV — ${getWeekLabel(state.semana)}</p>
    ${configHtml}
    ${painelHtml}
    <div class="cmv-notas-header">
      <span class="inv-section-title">Notas Fiscais · Total: R$ ${fmt(total)}</span>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="cmv-foto-btn" onclick="openCameraForNF()">📷 Foto NF</button>
        <button class="cmv-add-btn" onclick="openAddNota()">+ Manual</button>
      </div>
    </div>
    <div class="cmv-notas-list">${notasHtml}</div>`;
}

function openCMVConfig() {
  document.getElementById('invOverlay').classList.add('open');
  document.getElementById('invPin').value = '';
  document.getElementById('invPin').classList.remove('error');
  window._pinCallback = () => {
    const d = getCMVData();
    const sem = state.semana;
    document.getElementById('cmvConfigSemRef').textContent = `Semana ${getWeekLabel(sem)}`;
    document.getElementById('cmvFaturamento').value = d.faturamento != null ? d.faturamento : '';
    document.getElementById('cmvMetaPct').value = d.meta_pct || 30;
    updateCMVConfigResult();
    document.getElementById('invCMVConfigOverlay').classList.add('open');
  };
  setTimeout(() => document.getElementById('invPin').focus(), 100);
}

function updateCMVConfigResult() {
  const fat = parseFloat(document.getElementById('cmvFaturamento').value);
  const pct = parseFloat(document.getElementById('cmvMetaPct').value) || 30;
  const el  = document.getElementById('cmvConfigResult');
  if (el && !isNaN(fat) && fat > 0) {
    el.innerHTML = `Meta de gasto: <strong>R$ ${fmt(fat * pct / 100)}</strong>`;
  } else if (el) {
    el.textContent = '';
  }
}

function onCMVConfigChange() {
  const d   = getCMVData();
  const fat = document.getElementById('cmvFaturamento');
  const pct = document.getElementById('cmvMetaPct');
  if (fat) d.faturamento = fat.value !== '' ? parseFloat(fat.value) : null;
  if (pct) d.meta_pct    = pct.value !== '' ? parseFloat(pct.value) : 30;
  scheduleSave();
  updateCMVConfigResult();
  renderCMVPanel();
}

function closeCMVConfig() {
  document.getElementById('invCMVConfigOverlay').classList.remove('open');
}

function openAddNota() {
  document.getElementById('invNotaOverlay').classList.add('open');
  document.getElementById('notaFornecedor').value = '';
  document.getElementById('notaValor').value = '';
  document.getElementById('notaData').value = new Date().toISOString().slice(0,10);
  populateLinhaSelect('notaLinha');
  setTimeout(() => document.getElementById('notaFornecedor').focus(), 100);
}

function closeAddNota() {
  document.getElementById('invNotaOverlay').classList.remove('open');
}

function saveNota() {
  const fornecedor = document.getElementById('notaFornecedor').value.trim();
  const valor      = parseFloat(document.getElementById('notaValor').value);
  const data       = document.getElementById('notaData').value;
  const linha      = document.getElementById('notaLinha')?.value || 'Outros';

  if (!fornecedor || isNaN(valor) || valor <= 0 || !linha) {
    document.getElementById('notaFornecedor').classList.toggle('error', !fornecedor);
    document.getElementById('notaValor').classList.toggle('error', isNaN(valor) || valor <= 0);
    if (!linha) {
      const linhaEl = document.getElementById('notaLinha');
      if (linhaEl) { linhaEl.style.outline = '2px solid #f59e0b'; setTimeout(() => linhaEl.style.outline='', 2000); }
      const hint = document.getElementById('notaLinhaHint');
      if (hint) hint.innerHTML = '<span style="color:#d97706">⚠ Selecione a linha do produto</span>';
    }
    return;
  }

  learnFornecedorLinha(fornecedor, linha);
  const d = getCMVData();
  if (!d.notas) d.notas = [];
  const notaId = Date.now().toString(36);
  d.notas.push({
    id: notaId,
    fornecedor, linha, valor,
    data: data ? new Date(data).toLocaleDateString('pt-BR') : '',
    ts: Date.now()
  });
  closeAddNota();
  doSaveNow();
  renderCMVPanel();
  renderNotasPanel();
  showBoletoPrompt(notaId, state.semana);
}

function openEditNota(id) {
  const d = getCMVData();
  const nota = (d.notas || []).find(n => n.id === id);
  if (!nota) return;

  document.getElementById('editNotaId').value = id;
  document.getElementById('editNotaFornecedor').value = nota.fornecedor || '';
  document.getElementById('editNotaValor').value = nota.valor || '';

  // Data: converte DD/MM/YYYY → YYYY-MM-DD para o input date
  if (nota.data) {
    const p = nota.data.split('/');
    document.getElementById('editNotaData').value = p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : '';
  } else {
    document.getElementById('editNotaData').value = '';
  }

  populateLinhaSelect('editNotaLinha');
  document.getElementById('editNotaLinha').value = nota.linha || '';

  document.getElementById('invEditNotaOverlay').classList.add('open');
  setTimeout(() => document.getElementById('editNotaFornecedor').focus(), 100);
}

function saveEditNota() {
  const id         = document.getElementById('editNotaId').value;
  const fornecedor = document.getElementById('editNotaFornecedor').value.trim();
  const valor      = parseFloat(document.getElementById('editNotaValor').value);
  const data       = document.getElementById('editNotaData').value;
  const linha      = document.getElementById('editNotaLinha').value;

  if (!fornecedor || isNaN(valor) || valor <= 0) return;

  const d = getCMVData();
  const nota = (d.notas || []).find(n => n.id === id);
  if (!nota) return;

  nota.fornecedor = fornecedor;
  nota.valor      = valor;
  nota.linha      = linha;
  nota.data       = data ? new Date(data).toLocaleDateString('pt-BR') : nota.data;

  learnFornecedorLinha(fornecedor, linha);
  closeEditNota();
  doSaveNow();
  renderCMVPanel();
  renderNotasPanel();
  showToast('Nota atualizada ✓');
}

function closeEditNota() {
  document.getElementById('invEditNotaOverlay').classList.remove('open');
}

function deleteNota(id) {
  if (!confirm('Remover esta nota?')) return;
  const d = getCMVData();
  d.notas = (d.notas || []).filter(n => n.id !== id);
  doSaveNow();
  renderCMVPanel();
  renderNotasPanel();
}

function fmt(n) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ── Supabase Cloud Sync ───────────────────────────────────────
let cloudSyncTimer = null;

function supabaseHeaders() {
  return {
    'apikey':        SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    'Content-Type':  'application/json'
  };
}

async function loadFromCloud() {
  if (!SUPABASE_CONFIGURED) { updateCloudStatus('nao-configurado'); return; }
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.${CLOUD_DADOS}&select=estado,atualizado_em`,
      { headers: supabaseHeaders() }
    );
    if (!res.ok) { updateCloudStatus('erro'); return; }

    const rows = await res.json();
    if (!rows.length || !rows[0].estado) { updateCloudStatus('ok'); return; }

    const cloudState   = rows[0].estado;
    const cloudTime    = new Date(rows[0].atualizado_em);
    const localTime    = state.lastSaved ? new Date(state.lastSaved) : new Date(0);

    // Nuvem mais recente → atualiza tela e localStorage
    if (cloudTime > localTime) {
      state = { ...state, ...cloudState };
      localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
      restoreValues();
      updateAllBadges();
      renderContagemDash();
      updateSavedLabel();
      const dash = document.getElementById('view-dashboard');
      if (dash && dash.style.display !== 'none') renderDashboard();
      renderCMVPanel();
    }
    updateCloudStatus('ok');
  } catch (e) {
    updateCloudStatus('offline');
  }
}

async function syncToCloud() {
  if (!SUPABASE_CONFIGURED) return;
  updateCloudStatus('sync');
  try {
    const payload = {
      chave:        CLOUD_DADOS,
      estado:       state,
      atualizado_em: new Date().toISOString()
    };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
      method:  'POST',
      headers: { ...supabaseHeaders(), 'Prefer': 'resolution=merge-duplicates' },
      body:    JSON.stringify(payload)
    });
    updateCloudStatus(res.ok ? 'ok' : 'erro');
  } catch (e) {
    updateCloudStatus('offline');
  }
}

function scheduleCloudSync() {
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(syncToCloud, 3000); // sincroniza 3s após último input
}

function updateCloudStatus(status) {
  const el = document.getElementById('invCloudStatus');
  if (!el) return;
  const map = {
    'ok':             { icon: '☁',  color: '#4ade80', title: 'Sincronizado com a nuvem' },
    'sync':           { icon: '↻',  color: '#93c5fd', title: 'Sincronizando...' },
    'offline':        { icon: '⚡', color: '#fbbf24', title: 'Sem internet — dados salvos localmente' },
    'erro':           { icon: '⚠', color: '#f87171', title: 'Erro ao sincronizar — verifique a conexão' },
    'nao-configurado':{ icon: '○',  color: '#888',    title: 'Nuvem não configurada (apenas local)' }
  };
  const s = map[status] || map['offline'];
  el.textContent   = s.icon;
  el.style.color   = s.color;
  el.title         = s.title;
}

// ── Toast ─────────────────────────────────────────────────────
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('invToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
}

// ── Helpers ───────────────────────────────────────────────────
function makeId(sectionKey, itemName) {
  return (sectionKey + '_' + itemName)
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNum(n) {
  if (n === null || n === undefined || n === '') return '—';
  const num = parseFloat(n);
  if (isNaN(num)) return '—';
  return Number.isInteger(num) ? num : num.toFixed(2).replace('.', ',');
}

function csvCell(val) {
  const s = String(val);
  return s.includes(',') || s.includes('"') ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// ── Config de itens por unidade ───────────────────────────────
async function loadUnitConfig() {
  if (!SUPABASE_CONFIGURED) return;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.${CLOUD_CFG}&select=estado`,
      { headers: supabaseHeaders() }
    );
    if (!res.ok) return;
    const rows = await res.json();
    if (rows.length && rows[0].estado) {
      unitConfig = { added: {}, deleted: {}, ...rows[0].estado };
    }
  } catch(e) {}
}

async function saveUnitConfig() {
  if (!SUPABASE_CONFIGURED) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
      method:  'POST',
      headers: { ...supabaseHeaders(), 'Prefer': 'resolution=merge-duplicates' },
      body:    JSON.stringify({ chave: CLOUD_CFG, estado: unitConfig, atualizado_em: new Date().toISOString() })
    });
  } catch(e) {}
}

function applyUnitConfig() {
  const added   = unitConfig.added   || {};
  const deleted = unitConfig.deleted || {};

  const _BASE = UNIT_ID === 'cozinhacentral' ? BASE_SECTIONS_CC : BASE_SECTIONS;
  SECTIONS = _BASE.map(section => {
    if (section.key === 'CMV' || section.key === 'RESUMO') return section;

    const sAdded   = added[section.key]   || [];
    const sDeleted = new Set(deleted[section.key] || []);

    const groups = section.groups.map(g => ({
      group: g.group,
      items: g.items.filter(item => !sDeleted.has(item.name)).map(i => ({ ...i }))
    }));

    for (const newItem of sAdded) {
      const g = groups.find(gr => gr.group === newItem.group);
      if (g) {
        if (!g.items.find(i => i.name === newItem.name)) {
          g.items.push({ name: newItem.name, unit: newItem.unit || 'un' });
        }
      } else {
        groups.push({ group: newItem.group, items: [{ name: newItem.name, unit: newItem.unit || 'un' }] });
      }
    }

    return { key: section.key, label: section.label, groups };
  });
}

// ── Modo edição de itens ──────────────────────────────────────
function toggleEditMode() {
  if (!IS_ADMIN) return;
  editMode = !editMode;
  updateEditModeUI();
}

function updateEditModeUI() {
  document.body.classList.toggle('edit-mode', editMode);
  const btn = document.getElementById('editModeBtn');
  if (btn) {
    btn.textContent = editMode ? '✓ Fechar Edição' : '✏ Editar Lista';
    btn.style.background = editMode ? '#22c55e' : '#f59e0b';
  }
}

function openAddItemFromBtn(btn) {
  openAddItem(btn.dataset.section, btn.dataset.group);
}

function openAddItem(sectionKey, groupName) {
  currentEditSection = { sectionKey, groupName };
  const lbl = document.getElementById('addItemGroupLabel');
  if (lbl) lbl.textContent = 'Grupo: ' + groupName;
  const nameEl = document.getElementById('addItemName');
  const unitEl = document.getElementById('addItemUnit');
  if (nameEl) { nameEl.value = ''; nameEl.classList.remove('error'); }
  if (unitEl) unitEl.value = '';
  document.getElementById('invAddItemOverlay').classList.add('open');
  setTimeout(() => nameEl && nameEl.focus(), 100);
}

function closeAddItem() {
  document.getElementById('invAddItemOverlay').classList.remove('open');
  currentEditSection = null;
}

function saveNewItem() {
  const nameEl = document.getElementById('addItemName');
  const unitEl = document.getElementById('addItemUnit');
  const name = nameEl.value.trim();
  const unit = unitEl.value.trim() || 'un';

  if (!name) { nameEl.classList.add('error'); return; }
  if (!currentEditSection) return;

  const { sectionKey, groupName } = currentEditSection;
  if (!unitConfig.added[sectionKey]) unitConfig.added[sectionKey] = [];
  if (unitConfig.added[sectionKey].find(i => i.name === name)) {
    showToast('Item já existe!'); return;
  }

  if (unitConfig.deleted[sectionKey]) {
    unitConfig.deleted[sectionKey] = unitConfig.deleted[sectionKey].filter(n => n !== name);
  }
  unitConfig.added[sectionKey].push({ group: groupName, name, unit });

  saveUnitConfig();
  closeAddItem();
  rebuildSections();
  showToast('Item adicionado ✓');
}

function deleteItemFromCard(btn) {
  deleteItem(btn.dataset.section, btn.dataset.name);
}

function deleteItem(sectionKey, itemName) {
  if (!confirm(`Remover "${itemName}" desta unidade?`)) return;

  if (!unitConfig.deleted[sectionKey]) unitConfig.deleted[sectionKey] = [];
  if (!unitConfig.deleted[sectionKey].includes(itemName)) {
    unitConfig.deleted[sectionKey].push(itemName);
  }
  if (unitConfig.added[sectionKey]) {
    unitConfig.added[sectionKey] = unitConfig.added[sectionKey].filter(i => i.name !== itemName);
  }

  saveUnitConfig();
  rebuildSections();
  showToast('Item removido');
}

function rebuildSections() {
  const activeKey = (document.querySelector('.inv-tab.active') || {}).dataset?.key || SECTIONS[0]?.key;
  applyUnitConfig();
  buildSections();
  document.querySelectorAll('.inv-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.key === activeKey));
  document.querySelectorAll('.inv-section').forEach(s =>
    s.classList.toggle('active', s.id === 'sec_' + activeKey));
  updateAllBadges();
}

function logout() {
  sessionStorage.removeItem('inv_session');
  window.location.href = 'index.html';
}

// ── Leitura de NF por foto (Gemini Vision) ────────────────────
let mapeamentos     = {};
let nfExtractedItems = [];

async function loadPins() {
  if (!SUPABASE_CONFIGURED) return;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.config_pins&select=estado`,
      { headers: supabaseHeaders() }
    );
    const rows = await res.json();
    if (rows?.[0]?.estado) Object.assign(UNIT_ADMINS, rows[0].estado);
  } catch(e) {}
}

async function loadMapeamentos() {
  if (!SUPABASE_CONFIGURED) return;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.mapeamentos&select=estado`,
      { headers: supabaseHeaders() }
    );
    if (!res.ok) return;
    const rows = await res.json();
    if (rows.length && rows[0].estado) mapeamentos = rows[0].estado;
  } catch(e) {}
}

async function saveMapeamentos() {
  if (!SUPABASE_CONFIGURED) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
      method:  'POST',
      headers: { ...supabaseHeaders(), 'Prefer': 'resolution=merge-duplicates' },
      body:    JSON.stringify({ chave: 'mapeamentos', estado: mapeamentos, atualizado_em: new Date().toISOString() })
    });
  } catch(e) {}
}

function openCameraForNF() {
  document.getElementById('nfCamera').click();
}

function openGaleriaForNF() {
  document.getElementById('nfGaleria').click();
}

async function handleNFPhoto(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  input.value = '';

  document.getElementById('nfReviewLoading').style.display = 'block';
  document.getElementById('nfStep1').style.display = 'none';
  document.getElementById('nfStep2').style.display = 'none';
  document.getElementById('invNFReviewOverlay').classList.add('open');

  if (!getGeminiKey()) {
    document.getElementById('invNFReviewOverlay').classList.remove('open');
    openGeminiKeyModal();
    return;
  }
  try {
    const base64 = await fileToBase64(file);
    await loadMapeamentos();
    const geminiData = await callGemini(base64, 'image/jpeg');
    showNFReview(geminiData);
  } catch(e) {
    document.getElementById('invNFReviewOverlay').classList.remove('open');
    const msg = e?.message || String(e);
    console.error('Gemini error completo:', msg);
    showToast('Erro: ' + msg.slice(0, 80));
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const img    = new Image();
    const url    = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX  = 1280;
      let w = img.width, h = img.height;
      if (w > MAX || h > MAX) {
        if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
        else        { w = Math.round(w * MAX / h); h = MAX; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
    };
    img.onerror = reject;
    img.src = url;
  });
}

function setNFLoadingMsg(msg) {
  const el = document.querySelector('#nfReviewLoading p');
  if (el) el.textContent = msg;
}

async function countdownWait(seconds) {
  for (let s = seconds; s > 0; s--) {
    setNFLoadingMsg(`Limite atingido — aguardando ${s}s para tentar novamente...`);
    await new Promise(r => setTimeout(r, 1000));
  }
  setNFLoadingMsg('Tentando novamente...');
}

async function callGemini(base64Data, mimeType, attempt = 1) {
  const MAX_ATTEMPTS = 8;
  const prompt = `Você está lendo uma nota fiscal ou cupom fiscal brasileiro. Extraia os dados e retorne APENAS um JSON válido (sem markdown, sem explicação):
{
  "fornecedor": "nome da empresa emitente",
  "data": "DD/MM/YYYY",
  "itens": [
    { "descricao": "descrição do produto", "quantidade": 1.0, "unidade": "UN", "preco_unitario": 0.00, "preco_total": 0.00 }
  ],
  "valor_total": 0.00
}
Se não conseguir ler algum campo, use null. Retorne APENAS o JSON, sem texto adicional.`;

  const key = getGeminiKey();
  const reqBody = JSON.stringify({
    contents: [{ parts: [
      { inline_data: { mime_type: mimeType, data: base64Data } },
      { text: prompt }
    ]}],
    generationConfig: { temperature: 0.1 }
  });

  const MODELS = [
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-preview-05-20',
    'gemini-1.5-flash',
    'gemini-1.5-flash-latest',
  ];
  const ROOT = 'https://generativelanguage.googleapis.com/v1/models/';

  // Tenta cada modelo até um responder (não 404)
  let resp, BASE;
  for (const model of MODELS) {
    BASE = `${ROOT}${model}:generateContent`;
    resp = await fetch(BASE,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: reqBody });
    if (resp.status === 401) {
      resp = await fetch(`${BASE}?key=${encodeURIComponent(key)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: reqBody });
    }
    if (resp.status === 401) {
      resp = await fetch(BASE,
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` }, body: reqBody });
    }
    if (resp.status !== 404) break; // modelo encontrado (pode ser 200, 503, 429, etc.)
    setNFLoadingMsg(`Modelo ${model} indisponível, tentando próximo...`);
  }

  if (!resp.ok) {
    if (attempt < MAX_ATTEMPTS) {
      if (resp.status === 429) {
        // Rate limit: respeita Retry-After ou aguarda 60s com countdown
        const retryAfter = parseInt(resp.headers.get('Retry-After') || '0') || 60;
        await countdownWait(retryAfter);
        return callGemini(base64Data, mimeType, attempt + 1);
      }
      if (resp.status === 503) {
        const delay = Math.min(5000 * attempt, 30000);
        setNFLoadingMsg(`Serviço ocupado — tentativa ${attempt}/${MAX_ATTEMPTS - 1}, aguardando ${delay/1000}s...`);
        await new Promise(r => setTimeout(r, delay));
        setNFLoadingMsg('Tentando novamente...');
        return callGemini(base64Data, mimeType, attempt + 1);
      }
    }
    const errText = await resp.text();
    throw new Error('Gemini ' + resp.status + ': ' + errText);
  }

  const data = await resp.json();
  const text = (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  const clean = text.replace(/^```json\n?/,'').replace(/^```\n?/,'').replace(/```$/,'').trim();
  return JSON.parse(clean);
}

function normalizeForMatch(s) {
  return String(s).toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function findBestMatch(description) {
  const normDesc = normalizeForMatch(description);

  // Mapeamento salvo tem prioridade
  if (mapeamentos[normDesc]) {
    const m = mapeamentos[normDesc];
    return { sectionKey: m.sectionKey, itemName: m.itemName, score: 1.0 };
  }

  const words = normDesc.split(' ').filter(w => w.length > 2);
  let bestScore = 0, bestMatch = null;

  for (const section of SECTIONS) {
    if (section.key === 'CMV' || section.key === 'RESUMO') continue;
    for (const g of section.groups) {
      for (const item of g.items) {
        const itemNorm  = normalizeForMatch(item.name);
        const itemWords = itemNorm.split(' ').filter(w => w.length > 2);
        const matches   = words.filter(w => itemWords.some(iw => iw.includes(w) || w.includes(iw)));
        const score     = matches.length / Math.max(words.length, itemWords.length, 1);
        if (score > bestScore) { bestScore = score; bestMatch = { sectionKey: section.key, itemName: item.name, score }; }
      }
    }
  }

  return bestScore >= 0.35 ? bestMatch : null;
}

function openNFManual() {
  document.getElementById('nfReviewLoading').style.display = 'none';
  document.getElementById('invNFReviewOverlay').classList.add('open');
  showNFReview({ fornecedor: '', data: '', itens: [] });
}

function addNFManualItem() {
  const idx = nfExtractedItems.length;
  nfExtractedItems.push({
    id: idx, descricao: '', quantidade: 1, unidade: 'UN',
    preco_unitario: 0, preco_total: 0, match: null, incluir: true
  });
  renderNFItems();
  // Foca na descrição do novo item
  setTimeout(() => {
    const inputs = document.querySelectorAll('.nf-item-desc-input');
    if (inputs.length) inputs[inputs.length - 1].focus();
  }, 50);
}

function parseNFDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  // DD/MM/YYYY
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  // YYYY-MM-DD
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;
  // DD-MM-YYYY
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  return null;
}

function checkNFDate(val, ocrFailed) {
  const warnEl = document.getElementById('nfDataWarn');
  const hintEl = document.getElementById('nfDataHint');
  const fieldEl = document.getElementById('nfRevData');
  if (!val) {
    if (warnEl) warnEl.textContent = '⚠ preencha a data';
    if (fieldEl) fieldEl.classList.add('nf-data-alert');
    return;
  }
  const d = new Date(val + 'T12:00:00');
  const today = new Date();
  const diffDays = Math.round((today - d) / 86400000);
  let warn = '';
  let hint = d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
  if (ocrFailed) {
    warn = '⚠ data não lida — verifique';
  } else if (diffDays > 14) {
    warn = `⚠ ${diffDays} dias atrás — confira`;
  } else if (diffDays < 0) {
    warn = '⚠ data no futuro — confira';
  }
  if (warnEl) warnEl.textContent = warn;
  if (hintEl) hintEl.textContent = hint;
  if (fieldEl) fieldEl.classList.toggle('nf-data-alert', !!warn);
}

function showNFReview(geminiData) {
  document.getElementById('nfReviewLoading').style.display = 'none';
  document.getElementById('nfStep1').style.display = 'flex';
  document.getElementById('nfStep2').style.display = 'none';

  const fornEl = document.getElementById('nfRevFornecedor');
  const dataEl = document.getElementById('nfRevData');
  if (fornEl) fornEl.value = geminiData.fornecedor || '';
  populateLinhaSelect('nfRevLinha', geminiData.fornecedor || '', geminiData.itens || []);
  if (dataEl) {
    const parsed = parseNFDate(geminiData.data);
    dataEl.value = parsed || new Date().toISOString().slice(0,10);
    checkNFDate(dataEl.value, !parsed);
  }

  nfExtractedItems = (geminiData.itens || []).map((item, idx) => ({
    id:             idx,
    descricao:      item.descricao || '',
    quantidade:     item.quantidade || 1,
    unidade:        item.unidade || 'UN',
    preco_unitario: item.preco_unitario || 0,
    preco_total:    item.preco_total || (item.quantidade || 1) * (item.preco_unitario || 0),
    match:          findBestMatch(item.descricao || ''),
    incluir:        true,
    linha:          ''
  }));
}

function nfGoToStep2() {
  const linhaEl = document.getElementById('nfRevLinha');
  if (linhaEl && !linhaEl.value) {
    linhaEl.style.outline = '2px solid #f59e0b';
    const hint = document.getElementById('nfRevLinhaHint');
    if (hint) hint.innerHTML = '<span style="color:#d97706">⚠ Selecione a linha antes de continuar</span>';
    linhaEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => { linhaEl.style.outline = ''; }, 2000);
    return;
  }
  const srch = document.getElementById('nfItemSearch');
  if (srch) srch.value = '';
  const forn = (document.getElementById('nfRevFornecedor').value || '').trim();
  const titleEl = document.getElementById('nfStep2Title');
  if (titleEl) titleEl.textContent = forn || 'Itens da NF';
  document.getElementById('nfStep1').style.display = 'none';
  document.getElementById('nfStep2').style.display = 'flex';
  renderNFItems();
}

function nfGoToStep1() {
  document.getElementById('nfStep2').style.display = 'none';
  document.getElementById('nfStep1').style.display = 'flex';
}

// Cache dos itens do inventário para o combo da NF
let _nfComboItemsCache = null;
function _getNFComboItems() {
  if (_nfComboItemsCache) return _nfComboItemsCache;
  const items = [];
  for (const section of SECTIONS) {
    if (section.key === 'CMV' || section.key === 'RESUMO') continue;
    for (const g of section.groups)
      for (const item of g.items)
        items.push({ val: `${section.key}::${item.name}`, label: `[${section.label}] ${item.name}` });
  }
  items.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  _nfComboItemsCache = items;
  return items;
}

function nfComboOpen(id) {
  const inp = document.querySelector(`#nfcombo_${id} .nf-combo-inp`);
  nfComboFilter(id, inp ? inp.value : '');
}

function nfComboFilter(id, q) {
  const drop = document.getElementById('nfdrop_' + id);
  if (!drop) return;
  const all = _getNFComboItems();
  const filtered = q.trim() ? all.filter(i => i.label.toLowerCase().includes(q.toLowerCase())) : all;
  drop.innerHTML =
    `<div class="nf-combo-opt" onmousedown="nfComboSelect(${id},'','')">— Não usar —</div>` +
    filtered.slice(0, 80).map(i =>
      `<div class="nf-combo-opt" onmousedown="nfComboSelect(${id},'${escHtml(i.val)}','${escHtml(i.label)}')">${escHtml(i.label)}</div>`
    ).join('');
  drop.style.display = 'block';
}

function nfComboSelect(id, val, label) {
  const inp = document.querySelector(`#nfcombo_${id} .nf-combo-inp`);
  if (inp) inp.value = label;
  const drop = document.getElementById('nfdrop_' + id);
  if (drop) drop.style.display = 'none';
  changeNFMatch(id, val);
  // Atualiza badge sem re-renderizar tudo
  const badge = document.querySelector(`#nfitem_${id} .nf-match-badge`);
  if (badge) {
    badge.textContent = val ? label : 'Não identificado — vincule acima';
    badge.className   = 'nf-match-badge ' + (val ? 'nf-match-auto' : 'nf-match-none');
  }
  const cadBtn = document.getElementById(`nfcad_${id}`);
  if (cadBtn) cadBtn.style.display = val ? 'none' : 'flex';
}

function nfComboBlur(id) {
  setTimeout(() => {
    const drop = document.getElementById('nfdrop_' + id);
    if (drop) drop.style.display = 'none';
  }, 200);
}

function nfItemSetLinha(id, val) {
  const item = nfExtractedItems.find(i => i.id === id);
  if (item) item.linha = val;
}

function renderNFItems() {
  const list = document.getElementById('nfItemsList');
  if (!list) return;

  const q = (document.getElementById('nfItemSearch')?.value || '').toLowerCase().trim();

  const visible = q
    ? nfExtractedItems.filter(i => i.descricao.toLowerCase().includes(q))
    : nfExtractedItems;

  list.innerHTML = visible.map(item => {
    const matchVal   = item.match ? `${item.match.sectionKey}::${item.match.itemName}` : '';
    const matchBadge = item.match ? (item.match.score === 1.0 ? 'nf-match-saved' : 'nf-match-auto') : 'nf-match-none';
    const matchLabel = item.match
      ? `[${item.match.sectionKey}] ${item.match.itemName}`
      : 'Não identificado — vincule acima';
    const comboLabel = item.match ? `[${item.match.sectionKey}] ${item.match.itemName}` : '';

    return `<div class="nf-item${item.incluir ? '' : ' nf-item-off'}" id="nfitem_${item.id}">
      <input class="nf-item-chk" type="checkbox" ${item.incluir ? 'checked' : ''} onchange="toggleNFItem(${item.id},this.checked)">
      <div class="nf-item-body">
        <input class="nf-item-desc-input" type="text" value="${escHtml(item.descricao)}"
          onchange="updateNFItemVal(${item.id},'descricao',this.value)">
        <div class="nf-item-meta-edit">
          <label class="nf-meta-lbl">Qtd</label>
          <input class="nf-meta-input" type="number" inputmode="decimal" value="${item.quantidade}"
            onchange="updateNFItemVal(${item.id},'quantidade',this.value)">
          <input class="nf-meta-input nf-meta-unit" type="text" value="${escHtml(item.unidade)}"
            onchange="updateNFItemVal(${item.id},'unidade',this.value)">
          <label class="nf-meta-lbl">R$/un</label>
          <input class="nf-meta-input" type="number" inputmode="decimal" value="${item.preco_unitario}"
            onchange="updateNFItemVal(${item.id},'preco_unitario',this.value)">
          <label class="nf-meta-lbl">Total</label>
          <input class="nf-meta-input nf-meta-total" id="nftotal_${item.id}" type="number" inputmode="decimal" value="${item.preco_total}"
            onchange="updateNFItemVal(${item.id},'preco_total',this.value)">
        </div>
        <span class="nf-match-badge ${matchBadge}">${matchLabel}</span>
        <div class="nf-combo-wrap" id="nfcombo_${item.id}">
          <div class="nf-combo-inp-wrap">
            <span class="nf-combo-icon">🔍</span>
            <input class="nf-combo-inp" type="text" value="${escHtml(comboLabel)}"
              placeholder="Buscar no inventário..." autocomplete="off"
              onfocus="nfComboOpen(${item.id})"
              oninput="nfComboFilter(${item.id},this.value)"
              onblur="nfComboBlur(${item.id})">
          </div>
          <div class="nf-combo-drop" id="nfdrop_${item.id}"></div>
        </div>
        <div class="nf-item-linha-row">
          <label class="nf-meta-lbl">Linha CMV</label>
          <select class="nf-item-linha-sel" onchange="nfItemSetLinha(${item.id},this.value)">
            <option value="">— padrão da nota —</option>
            ${(linhasConfig.linhas || []).map(l => `<option value="${escHtml(l)}"${item.linha === l ? ' selected' : ''}>${escHtml(l)}</option>`).join('')}
          </select>
        </div>
        <button class="nf-cadastrar-btn" id="nfcad_${item.id}"
          style="display:${matchVal ? 'none' : 'flex'}"
          data-nf-id="${item.id}" data-nf-desc="${escHtml(item.descricao)}"
          onclick="openAddItemFromNF(parseInt(this.dataset.nfId), this.dataset.nfDesc)">
          📝 Cadastrar este insumo
        </button>
      </div>
    </div>`;
  }).join('') || '<p style="color:#999;text-align:center;padding:16px">Nenhum item encontrado</p>';

  updateNFTotal();
}

function updateNFItemVal(id, field, rawVal) {
  const item = nfExtractedItems.find(i => i.id === id);
  if (!item) return;
  const val = (field === 'unidade' || field === 'descricao') ? rawVal : (parseFloat(rawVal) || 0);
  item[field] = val;
  if (field === 'quantidade' || field === 'preco_unitario') {
    item.preco_total = +(item.quantidade * item.preco_unitario).toFixed(2);
    const totalEl = document.getElementById('nftotal_' + id);
    if (totalEl) totalEl.value = item.preco_total;
  } else if (field === 'preco_total') {
    if (item.quantidade > 0)
      item.preco_unitario = +(item.preco_total / item.quantidade).toFixed(4);
  }
  updateNFTotal();
}

function toggleNFItem(id, checked) {
  const item = nfExtractedItems.find(i => i.id === id);
  if (!item) return;
  item.incluir = checked;
  const el = document.getElementById('nfitem_' + id);
  if (el) el.classList.toggle('nf-item-off', !checked);
  updateNFTotal();
}

function changeNFMatch(id, value) {
  const item = nfExtractedItems.find(i => i.id === id);
  if (!item) return;
  if (value) {
    const sep = value.indexOf('::');
    const sectionKey = value.slice(0, sep);
    const itemName   = value.slice(sep + 2);
    item.match = { sectionKey, itemName };
    mapeamentos[normalizeForMatch(item.descricao)] = { sectionKey, itemName };
  } else {
    item.match = null;
  }
  const badge = document.querySelector(`#nfitem_${id} .nf-match-badge`);
  if (badge) {
    badge.textContent = item.match ? `[${item.match.sectionKey}] ${item.match.itemName}` : 'Não identificado — selecione abaixo';
    badge.className   = 'nf-match-badge ' + (item.match ? 'nf-match-auto' : 'nf-match-none');
  }
  const cadBtn = document.getElementById(`nfcad_${id}`);
  if (cadBtn) cadBtn.style.display = value ? 'none' : 'flex';
}

function openAddItemFromNF(itemId, desc) {
  const overlay = document.getElementById('invNFAddItemOverlay');
  if (!overlay) { showToast('Atualize a página (F5) e tente novamente'); return; }

  const sectionEl = document.getElementById('nfAddItemSection');
  const groupEl   = document.getElementById('nfAddItemGroup');
  const nameEl    = document.getElementById('nfAddItemName');
  const unitEl    = document.getElementById('nfAddItemUnit');

  sectionEl.innerHTML = SECTIONS
    .filter(s => s.key !== 'CMV' && s.key !== 'RESUMO')
    .map(s => `<option value="${escHtml(s.key)}">${escHtml(s.label)}</option>`)
    .join('');

  nameEl.value = desc;
  unitEl.value = '';
  updateNFAddGroups();

  document.getElementById('nfAddItemId').value = itemId;
  document.getElementById('invNFAddItemOverlay').classList.add('open');
  setTimeout(() => nameEl.focus(), 100);
}

function updateNFAddGroups() {
  const sectionKey = document.getElementById('nfAddItemSection').value;
  const section    = SECTIONS.find(s => s.key === sectionKey);
  document.getElementById('nfAddItemGroup').innerHTML =
    (section?.groups || []).map(g => `<option value="${escHtml(g.group)}">${escHtml(g.group)}</option>`).join('');
}

function saveNFAddItem() {
  const nameEl     = document.getElementById('nfAddItemName');
  const unitEl     = document.getElementById('nfAddItemUnit');
  const sectionKey = document.getElementById('nfAddItemSection').value;
  const groupName  = document.getElementById('nfAddItemGroup').value;
  const name       = nameEl.value.trim();
  const unit       = unitEl.value.trim() || 'un';
  const itemId     = parseInt(document.getElementById('nfAddItemId').value);

  if (!name) { nameEl.classList.add('error'); return; }

  if (!unitConfig.added[sectionKey]) unitConfig.added[sectionKey] = [];
  if (!unitConfig.added[sectionKey].find(i => i.name === name)) {
    if (unitConfig.deleted[sectionKey])
      unitConfig.deleted[sectionKey] = unitConfig.deleted[sectionKey].filter(n => n !== name);
    unitConfig.added[sectionKey].push({ group: groupName, name, unit });
    saveUnitConfig();
    rebuildSections();
  }

  // Auto-seleciona o item recém-criado no NF item
  const item = nfExtractedItems.find(i => i.id === itemId);
  if (item) {
    item.match = { sectionKey, itemName: name };
    mapeamentos[normalizeForMatch(item.descricao)] = { sectionKey, itemName: name };
    const sel = document.querySelector(`#nfitem_${itemId} .nf-item-select`);
    if (sel) {
      const val = `${sectionKey}::${name}`;
      const opt = document.createElement('option');
      opt.value = val; opt.textContent = `[${sectionKey}] ${name}`; opt.selected = true;
      sel.appendChild(opt);
      const badge = document.querySelector(`#nfitem_${itemId} .nf-match-badge`);
      if (badge) { badge.textContent = `[${sectionKey}] ${name}`; badge.className = 'nf-match-badge nf-match-auto'; }
      const cadBtn = document.getElementById(`nfcad_${itemId}`);
      if (cadBtn) cadBtn.style.display = 'none';
    }
  }

  document.getElementById('invNFAddItemOverlay').classList.remove('open');
  showToast('Insumo cadastrado ✓');
}

function closeNFAddItem() {
  document.getElementById('invNFAddItemOverlay').classList.remove('open');
}

function updateNFTotal() {
  const total = nfExtractedItems.filter(i => i.incluir).reduce((s, i) => s + (i.preco_total || 0), 0);
  const el = document.getElementById('nfTotalConfirmado');
  if (el) el.textContent = 'R$ ' + fmt(total);
}

function closeNFReview() {
  document.getElementById('invNFReviewOverlay').classList.remove('open');
  document.getElementById('nfStep1').style.display = 'none';
  document.getElementById('nfStep2').style.display = 'none';
  nfExtractedItems = [];
}

async function confirmNFItems() {
  const fornecedor = (document.getElementById('nfRevFornecedor').value.trim()) || 'Fornecedor NF';
  const dataVal    = document.getElementById('nfRevData').value;
  const dataFmt    = dataVal ? new Date(dataVal).toLocaleDateString('pt-BR') : new Date().toLocaleDateString('pt-BR');
  const included   = nfExtractedItems.filter(i => i.incluir);
  const total      = included.reduce((s, i) => s + (i.preco_total || 0), 0);

  // Salvar nota
  const d = getCMVData();
  if (!d.notas) d.notas = [];
  const defaultLinha = document.getElementById('nfRevLinha')?.value || 'Outros';

  // Agrupar itens por linha (por item ou fallback para a linha global da nota)
  const linhaMap = {};
  for (const item of included) {
    const l = item.linha || defaultLinha;
    linhaMap[l] = (linhaMap[l] || 0) + (item.preco_total || 0);
  }
  const linhaEntries = Object.entries(linhaMap);
  const firstLinha = linhaEntries.length > 0 ? linhaEntries[0][0] : defaultLinha;
  const linhaFields = linhaEntries.length <= 1
    ? { linha: firstLinha }
    : { linhas: linhaEntries.map(([l, v]) => ({ linha: l, valor: +v.toFixed(2) })), linha: firstLinha };

  learnFornecedorLinha(fornecedor, firstLinha);
  const itensResumo = included.map(i => ({
    nome: i.nome || i.descricao || '',
    quantidade: i.quantidade || 1,
    unidade: i.unidade || 'UN',
    preco_unitario: i.preco_unitario || 0,
    valor: i.preco_total || 0,
    linha: i.linha || defaultLinha
  })).filter(i => i.nome);
  const notaId = Date.now().toString(36);
  d.notas.push({ id: notaId, fornecedor, ...linhaFields, valor: total, data: dataFmt, ts: Date.now(), itens: itensResumo.length ? itensResumo : undefined });

  // Atualizar cotações com preços lidos
  const q = getQuinzena(state.semana);
  if (!state.cotacoes)    state.cotacoes = {};
  if (!state.cotacoes[q]) state.cotacoes[q] = {};

  if (!state.precoSem) state.precoSem = {};
  if (!state.precoSem[state.semana]) state.precoSem[state.semana] = {};

  let updatedPrices = 0;
  const weekKey = state.semana;
  for (const item of included) {
    if (!item.match) continue;
    const { sectionKey, itemName } = item.match;

    // Atualizar cotação (preço)
    if (item.preco_unitario > 0) {
      if (!state.cotacoes[q][sectionKey]) state.cotacoes[q][sectionKey] = {};
      state.cotacoes[q][sectionKey][itemName] = item.preco_unitario;
      if (!state.precoSem[state.semana][sectionKey]) state.precoSem[state.semana][sectionKey] = {};
      state.precoSem[state.semana][sectionKey][itemName] = item.preco_unitario;
      updatedPrices++;
    }

    // Somar quantidade da NF nas Entradas da semana
    if (item.quantidade > 0) {
      if (!state.data[sectionKey]) state.data[sectionKey] = {};
      if (!state.data[sectionKey][weekKey]) state.data[sectionKey][weekKey] = {};
      if (!state.data[sectionKey][weekKey][itemName]) state.data[sectionKey][weekKey][itemName] = {};
      const prev = state.data[sectionKey][weekKey][itemName].e || 0;
      state.data[sectionKey][weekKey][itemName].e = +(prev + item.quantidade).toFixed(4);
    }
  }

  saveMapeamentos();
  doSaveNow();
  closeNFReview();
  renderCMVPanel();
  renderNotasPanel();
  restoreValues();
  showToast(`NF salva ✓ · ${updatedPrices} preço${updatedPrices !== 1 ? 's' : ''} atualizado${updatedPrices !== 1 ? 's' : ''}`);
  showBoletoPrompt(notaId, state.semana);
}

// ── CMV Top Panel ─────────────────────────────────────────────

function calcMonthlyAvg() {
  let sum = 0, count = 0;
  const hoje = new Date();
  const mesNum = hoje.getFullYear() * 100 + (hoje.getMonth() + 1);
  Object.entries(state.cmv || {}).forEach(([key, d]) => {
    if (!/^\d{4}-W\d{2}$/.test(key)) return;
    const mon = getWeekMonday(key);
    if (mon.getFullYear() * 100 + (mon.getMonth() + 1) !== mesNum) return;
    if (d && d.faturamento && d.faturamento > 0) {
      const total = (d.notas || []).reduce((s, n) => s + (n.valor || 0), 0);
      sum += (total / d.faturamento) * 100;
      count++;
    }
  });
  return count > 0 ? { avg: sum / count, weeks: count } : null;
}

function calcProjecao() {
  // Acumula todas as semanas com dados
  let gastoTotal = 0, fatTotal = 0, semCount = 0;
  for (const [, d] of Object.entries(state.cmv || {})) {
    if (!d) continue;
    const gasto = (d.notas || []).reduce((s, n) => s + (n.valor || 0), 0);
    if (gasto > 0 || (d.faturamento && d.faturamento > 0)) {
      gastoTotal += gasto;
      if (d.faturamento > 0) fatTotal += d.faturamento;
      semCount++;
    }
  }
  if (semCount === 0) return null;
  // Projeta para 4 semanas
  const gastoProj = gastoTotal / semCount * 4;
  const fatProj   = fatTotal   / semCount * 4;
  const cmvProj   = fatProj > 0 ? gastoProj / fatProj * 100 : null;
  return { gastoProj, fatProj, cmvProj, semCount };
}

function buildNotasByLinhaHtml(notas) {
  // Agrupar notas por linha (considera split e nota simples)
  const groups = {};
  for (const n of notas) {
    if (n.linhas?.length) {
      for (const l of n.linhas) {
        const key = l.linha || 'Outros';
        if (!groups[key]) groups[key] = [];
        groups[key].push({ nota: n, valor: l.valor, split: true });
      }
    } else {
      const key = n.linha || 'Outros';
      if (!groups[key]) groups[key] = [];
      groups[key].push({ nota: n, valor: n.valor, split: false });
    }
  }

  if (!Object.keys(groups).length) return '<p class="cmv-panel-notas-vazio">Nenhuma nota nesta semana</p>';

  // Ordenar: linhas conhecidas primeiro, Outros por último
  const known = linhasConfig.linhas;
  const sortedKeys = Object.keys(groups).sort((a, b) => {
    if (a === 'Outros' || a === '') return 1;
    if (b === 'Outros' || b === '') return -1;
    const ia = known.indexOf(a), ib = known.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  const linhaOpts = known.map(l => `<option value="${escHtml(l)}">${escHtml(l)}</option>`).join('');

  return sortedKeys.map(key => {
    const items  = groups[key];
    const total  = items.reduce((s, i) => s + i.valor, 0);
    const isOutros = !key || key === 'Outros';

    const rows = items.map(({ nota: n, valor, split }) => {
      const reassign = split
        ? `<button class="cmv-lg-icon" onclick="openSplitNota('${n.id}')" title="Editar divisão">✂</button>`
        : `<select class="cmv-lg-select" onchange="quickReassignLinha('${n.id}',this.value)">
             <option value="${escHtml(key)}" selected>${escHtml(key)}</option>
             ${linhaOpts.replace(`value="${escHtml(key)}"`, `value="${escHtml(key)}" hidden`)}
           </select>`;
      return `<div class="cmv-lg-row">
        <div class="cmv-lg-row-left">
          <span class="cmv-lg-forn">${escHtml(n.fornecedor)}</span>
          <span class="cmv-lg-data">${n.data || ''}</span>
        </div>
        <div class="cmv-lg-row-right">
          <span class="cmv-lg-val">R$ ${fmt(valor)}</span>
          ${reassign}
          <button class="cmv-lg-icon" onclick="openNotaDetail('${n.id}')">✏️</button>
        </div>
      </div>`;
    }).join('');

    return `<div class="cmv-lg-group${isOutros ? ' cmv-lg-outros' : ''}">
      <div class="cmv-lg-header">
        <span class="cmv-lg-linha-name">${isOutros ? '⚠ ' : ''}${escHtml(key || 'Outros')}</span>
        ${isOutros ? '<span class="cmv-lg-warn-badge">reclassificar</span>' : ''}
        <span class="cmv-lg-total">R$ ${fmt(total)}</span>
      </div>
      <div class="cmv-lg-rows">${rows}</div>
    </div>`;
  }).join('');
}

function switchNotasTab(tab, btn) {
  document.querySelectorAll('.cmv-nvtab').forEach(b => b.classList.toggle('active', b === btn));
  const t = document.getElementById('notasTabTodas');
  const l = document.getElementById('notasTabLinha');
  const f = document.getElementById('notasTabFluxo');
  if (t) t.style.display = tab === 'todas'  ? '' : 'none';
  if (l) l.style.display = tab === 'linha'  ? '' : 'none';
  if (f) f.style.display = tab === 'fluxo' ? '' : 'none';
  if (tab === 'fluxo' && f) f.innerHTML = buildFluxoCaixaHtml();
}

function quickReassignLinha(notaId, novaLinha) {
  if (!novaLinha) return;
  const d = getCMVData();
  const nota = (d.notas || []).find(n => n.id === notaId);
  if (!nota) return;
  nota.linha = novaLinha;
  delete nota.linhas;
  learnFornecedorLinha(nota.fornecedor, novaLinha);
  doSaveNow();
  renderCMVPanel();
  showToast('Linha atualizada ✓');
}

function renderCMVPanel() {
  const panel = document.getElementById('cmvPanel');
  if (!panel) return;

  const d      = getCMVData();
  const fat    = d.faturamento;
  const pct    = d.meta_pct || 30;
  const notas  = d.notas || [];
  const total  = notas.reduce((s, n) => s + (n.valor || 0), 0);
  const meta   = fat ? fat * pct / 100 : null;
  const saldo  = meta !== null ? meta - total : null;
  const cmvReal = fat && fat > 0 ? (total / fat * 100) : null;
  const progPct = meta ? Math.min(total / meta * 100, 100) : 0;

  let barColor = '#22c55e';
  if (progPct >= 100) barColor = '#ef4444';
  else if (progPct >= 80) barColor = '#f59e0b';

  const geminiOk = !!getGeminiKey();

  // Lista de notas (aba Todas)
  const notasHtml = notas.length
    ? notas.map(n => {
        const linhasDisplay = n.linhas?.length
          ? n.linhas.map(l => `<span class="cmv-panel-nota-linha">${escHtml(l.linha)} R$ ${fmt(l.valor)}</span>`).join('')
          : n.linha ? `<span class="cmv-panel-nota-linha">${escHtml(n.linha)}</span>` : '<span class="cmv-panel-nota-linha" style="color:#f59e0b">sem linha</span>';
        const itensCount = n.itens?.length ? `<span class="cmv-nota-itens-count">${n.itens.length} itens</span>` : '';
        return `<div class="cmv-panel-nota cmv-panel-nota-clickable" onclick="openNotaDetail('${n.id}')">
          <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px">
              <span class="cmv-panel-nota-forn">${escHtml(n.fornecedor)}</span>
              ${itensCount}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:4px">${linhasDisplay}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;flex-shrink:0">
            <span class="cmv-panel-nota-val">R$ ${fmt(n.valor)}</span>
            <span class="cmv-panel-nota-data">${n.data || ''}</span>
          </div>
          <button class="cmv-nota-del" onclick="event.stopPropagation();deleteNota('${n.id}')">✕</button>
        </div>`;
      }).join('')
    : `<p class="cmv-panel-notas-vazio">Nenhuma nota inserida nesta semana</p>`;

  // Breakdown por linha
  const breakdown = calcLinhaBreakdown(notas, fat);
  const linhaBreakdownHtml = breakdown.length > 0 ? `
    <div class="cmv-linhas-breakdown">
      <div class="cmv-linhas-title">Gasto por linha</div>
      ${breakdown.map(b => `
        <div class="cmv-linha-row">
          <span class="cmv-linha-nome">${escHtml(b.linha)}</span>
          <span class="cmv-linha-val">R$ ${fmt(b.total)}</span>
          ${b.pct !== null ? `<span class="cmv-linha-pct">${b.pct.toFixed(1)}%</span>` : ''}
        </div>`).join('')}
    </div>` : '';

  // YTD mês
  const _hoje = new Date();
  const _mesCur = `${_hoje.getFullYear()}-${String(_hoje.getMonth()+1).padStart(2,'0')}`;
  const _notasMes = getNotasMes(_mesCur);
  const gastoYTD = _notasMes.reduce((s, n) => s + (n.valor || 0), 0);
  const fatYTD   = state.dre?.[_mesCur]?.faturamento_real || 0;
  const cmvYTD   = fatYTD > 0 ? gastoYTD / fatYTD * 100 : null;
  const ytdColor = cmvYTD != null
    ? (cmvYTD > pct * 1.1 ? '#ef4444' : cmvYTD > pct ? '#f59e0b' : '#4ade80')
    : '#9ca3af';

  // Verificar se há notas em "Outros" para alerta
  const hasOutros = notas.some(n => !n.linha && !n.linhas?.length || n.linha === 'Outros');

  panel.innerHTML = `
    <div class="cmv-panel-header">

      <!-- Topbar: data + ícones admin -->
      <div class="cmv-panel-topbar">
        <div class="cmv-panel-topbar-left">
          <span class="cmv-panel-week-label">${getWeekLabel(state.semana)}</span>
          ${hasOutros ? `<span class="cmv-outros-alert">⚠ Notas sem linha</span>` : ''}
        </div>
        <div class="cmv-panel-icon-row">
          ${IS_ADMIN ? `<button class="cmv-icon-btn" onclick="openCMVConfig()" title="Faturamento e meta">⚙️</button>` : ''}
          ${IS_ADMIN ? `<button class="cmv-icon-btn" onclick="openLinhas()" title="Linhas de produto">📦</button>` : ''}
          ${IS_ADMIN ? `<button class="cmv-icon-btn" onclick="openGeminiKeyModal()" title="Chave Gemini IA">🔑</button>` : ''}
          ${IS_ADMIN ? `<button class="cmv-icon-btn" onclick="openTrocarPin()" title="Meu PIN">👤</button>` : ''}
        </div>
      </div>

      <!-- KPIs -->
      <div class="cmv-kpis-row">
        <div class="cmv-kpi-block">
          <span class="cmv-kpi-label">CMV semana</span>
          <span class="cmv-kpi-value" style="color:${barColor}">${cmvReal !== null ? cmvReal.toFixed(1) + '%' : '—'}</span>
          <span class="cmv-kpi-sub">${fat ? `meta ${pct}% · R$ ${fmt(total)}` : IS_ADMIN ? 'configure ⚙️' : 'sem faturamento'}</span>
        </div>
        <div class="cmv-kpi-divider"></div>
        <div class="cmv-kpi-block">
          <span class="cmv-kpi-label">CMV mês</span>
          <span class="cmv-kpi-value" style="color:${ytdColor}">${cmvYTD != null ? cmvYTD.toFixed(1) + '%' : '—'}</span>
          <span class="cmv-kpi-sub">${fatYTD > 0 ? `R$ ${fmt(gastoYTD)} / R$ ${fmt(fatYTD)}` : 'aguardando dados'}</span>
        </div>
      </div>

      ${fat ? `
      <div class="cmv-panel-bar-wrap">
        <div class="cmv-panel-bar-bg">
          <div class="cmv-panel-bar-fill" style="width:${progPct.toFixed(1)}%;background:${barColor}"></div>
        </div>
        <span class="cmv-panel-barpct" style="color:${barColor}">${progPct.toFixed(0)}%</span>
      </div>
      <div class="cmv-panel-metrics">
        <div class="cmv-panel-metric">
          <span class="cmv-panel-metric-label">Gasto</span>
          <span class="cmv-panel-metric-val">R$ ${fmt(total)}</span>
        </div>
        <div class="cmv-panel-metric">
          <span class="cmv-panel-metric-label">Meta (${pct}%)</span>
          <span class="cmv-panel-metric-val">R$ ${fmt(meta)}</span>
        </div>
        <div class="cmv-panel-metric">
          <span class="cmv-panel-metric-label">${saldo >= 0 ? 'Saldo' : 'Excesso'}</span>
          <span class="cmv-panel-metric-val" style="color:${saldo >= 0 ? '#4ade80' : '#f87171'}">${saldo >= 0 ? '' : '−'}R$ ${fmt(Math.abs(saldo))}</span>
        </div>
        <div class="cmv-panel-metric">
          <span class="cmv-panel-metric-label">Faturamento</span>
          <span class="cmv-panel-metric-val">R$ ${fmt(fat)}</span>
        </div>
      </div>` : ''}

      ${linhaBreakdownHtml}

    </div>
  `;
}

// ── Aba Notas ─────────────────────────────────────────────────
function renderNotasPanel() {
  const container = document.getElementById('notasContent');
  if (!container) return;

  const d        = getCMVData();
  const notas    = d.notas || [];
  const total    = notas.reduce((s, n) => s + (n.valor || 0), 0);
  const hasOutros = notas.some(n => (!n.linha && !n.linhas?.length) || n.linha === 'Outros');
  const geminiOk = !!getGeminiKey();

  const totalBoletos = notas.reduce((s, n) => s + (n.boletos?.length || 0), 0);

  const notasHtml = notas.length
    ? notas.map(n => {
        const linhasDisplay = n.linhas?.length
          ? n.linhas.map(l => `<span class="cmv-panel-nota-linha">${escHtml(l.linha)} R$ ${fmt(l.valor)}</span>`).join('')
          : n.linha ? `<span class="cmv-panel-nota-linha">${escHtml(n.linha)}</span>`
                    : '<span class="cmv-panel-nota-linha" style="color:#f59e0b">sem linha ⚠</span>';
        const itensCount = n.itens?.length ? `<span class="cmv-nota-itens-count">${n.itens.length} itens</span>` : '';
        const boletoBadge = n.boletos?.length
          ? `<span class="cmv-nota-boleto-badge" onclick="event.stopPropagation();switchView('notas');setTimeout(()=>{document.querySelector('.cmv-nvtab:nth-child(3)')?.click()},50)" title="Ver fluxo de caixa">🧾 ${n.boletos.length}  bol.</span>`
          : `<button class="cmv-nota-add-boleto" onclick="event.stopPropagation();showBoletoPrompt('${n.id}','${state.semana}')" title="Lançar boleto">+ boleto</button>`;
        return `<div class="cmv-panel-nota cmv-panel-nota-clickable" onclick="openNotaDetail('${n.id}')">
          <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px">
              <span class="cmv-panel-nota-forn">${escHtml(n.fornecedor)}</span>
              ${itensCount}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:4px">${linhasDisplay}</div>
            <div style="margin-top:2px">${boletoBadge}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;flex-shrink:0">
            <span class="cmv-panel-nota-val">R$ ${fmt(n.valor)}</span>
            <span class="cmv-panel-nota-data">${n.data || ''}</span>
          </div>
          <button class="cmv-nota-del" onclick="event.stopPropagation();deleteNota('${n.id}')">✕</button>
        </div>`;
      }).join('')
    : `<p class="cmv-panel-notas-vazio">Nenhuma nota inserida nesta semana</p>`;

  container.innerHTML = `
    <div class="cmv-panel-header">
      <div class="cmv-panel-topbar">
        <div class="cmv-panel-topbar-left">
          <span class="cmv-panel-week-label">${getWeekLabel(state.semana)}</span>
          ${hasOutros ? `<span class="cmv-outros-alert">⚠ Notas sem linha</span>` : ''}
        </div>
      </div>
      <div class="cmv-panel-main-btns">
        <button class="cmv-mainbtn-foto" onclick="openCameraForNF()">
          📷 Câmera${geminiOk ? '' : ' ⚠'}
        </button>
        <button class="cmv-mainbtn-foto cmv-mainbtn-galeria" onclick="openGaleriaForNF()">
          🖼️ Galeria${geminiOk ? '' : ' ⚠'}
        </button>
        <button class="cmv-mainbtn-manual" onclick="openNFManual()">
          📝 Manual
        </button>
      </div>
      <div class="cmv-notas-view-tabs" style="display:flex;gap:6px;padding:8px 0 4px">
        <button class="cmv-nvtab active" onclick="switchNotasTab('todas',this)">Todas (${notas.length})</button>
        <button class="cmv-nvtab" onclick="switchNotasTab('linha',this)">Por Linha ${hasOutros ? '⚠' : ''}</button>
        <button class="cmv-nvtab" onclick="switchNotasTab('fluxo',this)">💰 Fluxo${totalBoletos ? ` (${totalBoletos})` : ''}</button>
      </div>
      <div id="notasTabTodas">
        <div class="cmv-panel-notas-list">${notasHtml}</div>
      </div>
      <div id="notasTabLinha" style="display:none">
        ${buildNotasByLinhaHtml(notas)}
      </div>
      <div id="notasTabFluxo" style="display:none"></div>
    </div>
  `;
}

// ── Configuração da chave Gemini (admin) ──────────────────────
function openGeminiKeyModal() {
  const el = document.getElementById('invGeminiKeyOverlay');
  if (!el) return;
  document.getElementById('geminiKeyInput').value = getGeminiKey();
  el.classList.add('open');
  setTimeout(() => document.getElementById('geminiKeyInput').focus(), 100);
}

async function saveGeminiKey() {
  const val = document.getElementById('geminiKeyInput').value.trim();
  if (!val) { document.getElementById('geminiKeyInput').classList.add('error'); return; }
  setGeminiKey(val);
  await saveGeminiKeyToCloud(val);
  document.getElementById('invGeminiKeyOverlay').classList.remove('open');
  renderCMVPanel();
  showToast('Chave Gemini salva ✓');
}

async function testGeminiKey() {
  const val = document.getElementById('geminiKeyInput').value.trim();
  if (!val) { showToast('Cole a chave antes de testar'); return; }
  const btn = document.getElementById('btnTestGeminiKey');
  btn.textContent = '⏳ Testando...';
  btn.disabled = true;

  const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent';
  const body = JSON.stringify({ contents:[{ parts:[{ text:'Responda apenas: OK' }] }] });

  let resp, label;
  try {
    resp = await fetch(BASE, { method:'POST', headers:{ 'Content-Type':'application/json', 'x-goog-api-key': val }, body });
    label = 'x-goog-api-key';
    if (resp.status === 401) {
      resp = await fetch(`${BASE}?key=${encodeURIComponent(val)}`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body });
      label = '?key=';
    }
    if (resp.status === 401) {
      resp = await fetch(BASE, { method:'POST', headers:{ 'Content-Type':'application/json', 'Authorization':`Bearer ${val}` }, body });
      label = 'Bearer';
    }
    const text = await resp.text();
    const d = document.getElementById('geminiKeyTestResult');
    d.style.display = 'block';
    if (resp.ok) {
      d.style.background = '#f0fdf4';
      d.style.borderColor = '#86efac';
      d.style.color = '#14532d';
      d.textContent = `✅ Chave OK (autenticou via ${label})`;
    } else {
      d.style.background = '#fef2f2';
      d.style.borderColor = '#fca5a5';
      d.style.color = '#7f1d1d';
      d.textContent = `❌ ${resp.status} via ${label}:\n${text.slice(0,400)}`;
    }
  } catch(e) {
    showToast('Erro de rede: ' + e.message);
  }
  btn.textContent = '🔍 Testar chave';
  btn.disabled = false;
}

function toggleNotaItens(id, btn) {
  const el = document.getElementById('itens-' + id);
  if (!el) return;
  const open = el.style.display !== 'none';
  el.style.display = open ? 'none' : 'block';
  btn.textContent = open ? '▾' : '▴';
}

// ── Relatório Semana vs Semana ────────────────────────────────
function getConsumoSemana(weekKey) {
  const d = state.data || {};
  const resultado = {};
  for (const section of SECTIONS) {
    if (section.key === 'RESUMO' || section.key === 'CMV') continue;
    const sData = d[section.key]?.[weekKey] || {};
    for (const g of section.groups) {
      for (const item of g.items) {
        const vals = sData[item.name] || {};
        if (vals.i !== undefined || vals.f !== undefined) {
          const ini    = vals.i || 0;
          const ent    = vals.e || 0;
          const fin    = vals.f !== undefined ? vals.f : null;
          const consumo = ini + ent - (fin ?? 0);
          resultado[item.name] = { consumo, ini, ent, fin, unit: item.unit, section: section.label };
        }
      }
    }
  }
  return resultado;
}

function openRelatorioSemanal() {
  // Sempre mostra a semana fechada (semana passada) vs a anterior
  const hoje = new Date();
  const currMon = getWeekMonday(getWeekKey(hoje));
  const fechadaMon = new Date(currMon.getTime() - 7 * 86400000);
  const currKey = getWeekKey(fechadaMon);
  const prevMon = new Date(fechadaMon.getTime() - 7 * 86400000);
  const prevKey = getWeekKey(prevMon);

  const curr = getConsumoSemana(currKey);
  const prev = getConsumoSemana(prevKey);
  const allItems = new Set([...Object.keys(curr), ...Object.keys(prev)]);

  const semZeroConsumo = [], maioresAltas = [], maioresBaixas = [];
  const comparacao = [];

  for (const nome of allItems) {
    const cAtual  = curr[nome]?.consumo ?? 0;
    const cAnt    = prev[nome]?.consumo ?? 0;
    const unit    = curr[nome]?.unit || prev[nome]?.unit || '';
    const section = curr[nome]?.section || prev[nome]?.section || '';
    const ini  = curr[nome]?.ini ?? null;
    const ent  = curr[nome]?.ent ?? null;
    const fin  = curr[nome]?.fin ?? null;

    if (cAtual === 0 && cAnt > 0) semZeroConsumo.push({ nome, unit, cAtual, cAnt, ini, ent, fin, section });
    const delta = cAnt > 0 ? ((cAtual - cAnt) / cAnt * 100) : (cAtual > 0 ? 100 : 0);
    if (Math.abs(delta) > 0.5 || cAtual !== 0 || cAnt !== 0)
      comparacao.push({ nome, unit, cAtual, cAnt, delta, ini, ent, fin, section });
  }

  comparacao.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  maioresAltas.push(...comparacao.filter(r => r.delta > 20 && r.cAnt > 0).slice(0, 10));
  maioresBaixas.push(...comparacao.filter(r => r.delta < -20 && r.cAnt > 0).slice(0, 10));

  // Ranking absoluto: maiores e menores consumos da semana
  const maioresConsumos = [...comparacao]
    .filter(r => r.cAtual > 0)
    .sort((a, b) => b.cAtual - a.cAtual)
    .slice(0, 8);
  const menoresConsumos = [...comparacao]
    .filter(r => r.cAtual > 0 && r.cAnt > 0)
    .sort((a, b) => a.cAtual - b.cAtual)
    .slice(0, 5);

  const fmtC = (v, u) => v === null || v === undefined ? '—' : `${v % 1 === 0 ? v : v.toFixed(2)} ${u}`;
  const fmtN = (v, u) => v === null || v === undefined ? '—' : `${v % 1 === 0 ? v : v.toFixed(2)} ${u}`;
  const fmtD = d => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const weekSun  = new Date(fechadaMon.getTime() + 6 * 86400000);

  const formulaHtml = (r) => {
    if (r.ini === null && r.ent === null && r.fin === null) return '';
    const hasData = r.ini !== null || r.ent !== null || r.fin !== null;
    if (!hasData) return '';
    return `<div class="relat-formula">
      <span class="relat-formula-part">${fmtN(r.ini, r.unit)}<br><small class="relat-formula-date">Contagem ${fmtD(fechadaMon)}</small></span>
      <span class="relat-formula-op">+</span>
      <span class="relat-formula-part">${fmtN(r.ent, r.unit)}<br><small class="relat-formula-date">Entradas ${fmtD(fechadaMon)}–${fmtD(weekSun)}</small></span>
      <span class="relat-formula-op">−</span>
      <span class="relat-formula-part">${fmtN(r.fin, r.unit)}<br><small class="relat-formula-date">Contagem ${fmtD(currMon)}</small></span>
      <span class="relat-formula-op">=</span>
      <span class="relat-formula-result">${fmtC(r.cAtual, r.unit)}</span>
    </div>`;
  };

  const rowHtml = (r) => `
    <div class="relat-item-card">
      <div class="relat-item-top">
        <div class="relat-item-nome">${escHtml(r.nome)}</div>
        <div class="relat-item-change ${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : 'zero'}">
          ${r.delta > 0 ? '+' : ''}${r.delta.toFixed(0)}%
        </div>
      </div>
      <div class="relat-item-semanas">
        <span>Sem. ant.: ${fmtC(r.cAnt, r.unit)}</span>
        <span>Esta sem.: ${fmtC(r.cAtual, r.unit)}</span>
      </div>
      ${formulaHtml(r)}
    </div>`;

  const el = document.getElementById('relatorioContent');
  if (!el) return;

  el.innerHTML = `
    <div class="relat-summary-card">
      <div class="relat-summary-row">
        <span class="relat-summary-label">${getWeekLabel(prevKey)} (anterior)</span>
      </div>
      <div class="relat-summary-row">
        <span class="relat-summary-label">${getWeekLabel(currKey)} (atual)</span>
      </div>
    </div>

    ${semZeroConsumo.length ? `
    <div class="relat-section">
      <div class="relat-section-title">⚠ Sem consumo esta semana (tinha na anterior)</div>
      ${semZeroConsumo.map(r => `
        <div class="relat-item-card">
          <div class="relat-item-top">
            <div class="relat-item-nome">${escHtml(r.nome)}</div>
            <span class="relat-item-change zero">0</span>
          </div>
          <div class="relat-item-semanas">
            <span>Sem. ant.: ${fmtC(r.cAnt, r.unit)}</span>
            <span>Esta sem.: 0 ${r.unit}</span>
          </div>
          ${formulaHtml(r)}
          ${r.fin !== null
            ? (r.fin > 0
                ? `<div class="relat-obs relat-obs-info">ℹ️ Ainda havia ${fmtN(r.fin, r.unit)} em estoque — pode não ter sido necessário repor</div>`
                : `<div class="relat-obs relat-obs-warn">⚠️ Estoque zerou — verifique se houve consumo não registrado</div>`)
            : ''}
        </div>`).join('')}
    </div>` : ''}

    ${maioresAltas.length ? `
    <div class="relat-section">
      <div class="relat-section-title">📈 Maior aumento de consumo</div>
      ${maioresAltas.map(rowHtml).join('')}
    </div>` : ''}

    ${maioresBaixas.length ? `
    <div class="relat-section">
      <div class="relat-section-title">📉 Maior redução de consumo</div>
      ${maioresBaixas.map(rowHtml).join('')}
    </div>` : ''}

    ${maioresConsumos.length ? `
    <div class="relat-section">
      <div class="relat-section-title">🏆 Maiores consumos da semana</div>
      ${maioresConsumos.map((r, i) => `
        <div class="relat-rank-row">
          <span class="relat-rank-num">${i + 1}</span>
          <span class="relat-rank-nome">${escHtml(r.nome)}</span>
          <span class="relat-rank-sect">${escHtml(r.section)}</span>
          <span class="relat-rank-val">${fmtC(r.cAtual, r.unit)}</span>
        </div>`).join('')}
    </div>` : ''}

    ${menoresConsumos.length ? `
    <div class="relat-section">
      <div class="relat-section-title">📉 Menores consumos da semana</div>
      ${menoresConsumos.map((r, i) => `
        <div class="relat-rank-row">
          <span class="relat-rank-num">${i + 1}</span>
          <span class="relat-rank-nome">${escHtml(r.nome)}</span>
          <span class="relat-rank-sect">${escHtml(r.section)}</span>
          <span class="relat-rank-val">${fmtC(r.cAtual, r.unit)}</span>
        </div>`).join('')}
    </div>` : ''}

    ${!semZeroConsumo.length && !maioresAltas.length && !maioresBaixas.length && !maioresConsumos.length
      ? '<p style="text-align:center;color:#9ca3af;padding:40px 0">Sem dados suficientes para comparar semanas.</p>' : ''}
  `;

  document.getElementById('invRelatorioOverlay').style.display = 'flex';
}

function emailRelatorio() {
  const el = document.getElementById('relatorioContent');
  if (!el) return;
  const texto = el.innerText || el.textContent || '';
  const assunto = encodeURIComponent(`Relatório Semanal — ${UNIT_NAME} — ${getWeekLabel(state.semana)}`);
  const corpo = encodeURIComponent(texto.replace(/\n\n+/g, '\n').trim());
  window.location.href = `mailto:?subject=${assunto}&body=${corpo}`;
}

// ── Detalhe de Nota (overlay full-screen) ─────────────────────
let _notaDetailWeekKey   = null;
let _notaDetailId        = null;
let _notaDetailSplits    = [];
let _notaDetailFornecedor = '';
let _notaDetailData       = '';

function openNotaDetail(notaId) {
  const d = getCMVData(state.semana);
  const nota = (d.notas || []).find(n => n.id === notaId);
  if (!nota) return;
  _notaDetailWeekKey    = state.semana;
  _notaDetailId         = notaId;
  _notaDetailFornecedor = nota.fornecedor || '';
  _notaDetailData       = nota.data || '';
  const defLinha = nota.linha || (linhasConfig.linhas[0] || 'Outros');
  _notaDetailSplits = JSON.parse(JSON.stringify(
    nota.itens?.length
      ? nota.itens.map(it => ({
          nome: it.nome, valor: it.valor || 0, linha: it.linha || defLinha,
          quantidade: it.quantidade || 1, unidade: it.unidade || 'UN', preco_unitario: it.preco_unitario || 0
        }))
      : (nota.linhas?.length
          ? nota.linhas.map(l => ({ nome: l.linha, valor: l.valor, linha: l.linha, quantidade: 1, unidade: 'UN', preco_unitario: 0 }))
          : [{ nome: nota.fornecedor || 'Total', valor: nota.valor || 0, linha: defLinha, quantidade: 1, unidade: 'UN', preco_unitario: 0 }])
  ));
  renderNotaDetail();
  document.getElementById('invNotaDetailOverlay').style.display = 'flex';
}

function closeNotaDetail() {
  document.getElementById('invNotaDetailOverlay').style.display = 'none';
}

function renderNotaDetail() {
  const d = getCMVData(_notaDetailWeekKey);
  const nota = (d.notas || []).find(n => n.id === _notaDetailId);
  if (!nota) return;

  // Converte DD/MM/YYYY → YYYY-MM-DD para input date
  const dataInputVal = (() => {
    const s = _notaDetailData;
    if (!s) return '';
    const p = s.split('/');
    return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : '';
  })();

  // Detecta variações absurdas de preço unitário vs semana anterior
  const prevKey = (() => { const m = getWeekMonday(_notaDetailWeekKey); const p = new Date(m.getTime()-7*86400000); return getWeekKey(p); })();
  const alertas = {};
  _notaDetailSplits.forEach((row, i) => {
    if (!row.preco_unitario || row.preco_unitario <= 0) return;
    // Busca preço anterior em cotacoes
    for (const sec of SECTIONS) {
      for (const g of sec.groups) {
        const item = g.items.find(it => it.name.toLowerCase() === row.nome.toLowerCase());
        if (!item) continue;
        const prevQ = getQuinzena(prevKey);
        const prevP = ((state.cotacoes?.[prevQ]?.[sec.key] || {})[item.name])
                   || ((state.precoSem?.[prevKey]?.[sec.key] || {})[item.name]);
        if (prevP && prevP > 0) {
          const delta = Math.abs(row.preco_unitario - prevP) / prevP * 100;
          if (delta > 40) alertas[i] = { prevP, delta: delta.toFixed(0) };
        }
      }
    }
  });

  const rows = _notaDetailSplits.map((row, i) => {
    const alerta = alertas[i];
    const puCalc = row.quantidade > 0 ? (row.valor / row.quantidade) : row.preco_unitario;
    return `
    <div class="ndet-item-card${alerta ? ' ndet-item-alerta' : ''}">
      <div class="ndet-item-top">
        <input class="ndet-item-nome-inp" type="text" value="${escHtml(row.nome)}" placeholder="Item"
          oninput="_notaDetailSplits[${i}].nome=this.value">
        <button class="ndet-item-del" onclick="_notaDetailSplits.splice(${i},1);renderNotaDetail()" title="Remover">✕</button>
      </div>
      <div class="ndet-item-nums">
        <div class="ndet-num-group">
          <label class="ndet-num-lbl">Qtd</label>
          <input id="ndet-qty-${i}" class="ndet-num-inp" type="number" step="0.001" min="0" value="${row.quantidade}"
            oninput="ndetUpdateQty(${i},this.value)">
        </div>
        <div class="ndet-num-group">
          <label class="ndet-num-lbl">Un.</label>
          <input class="ndet-num-inp ndet-un-inp" type="text" value="${escHtml(row.unidade||'UN')}"
            oninput="_notaDetailSplits[${i}].unidade=this.value">
        </div>
        <div class="ndet-num-group">
          <label class="ndet-num-lbl">R$/un</label>
          <input id="ndet-pu-${i}" class="ndet-num-inp" type="number" step="0.0001" min="0" value="${puCalc.toFixed(4)}"
            oninput="ndetUpdatePU(${i},this.value)">
        </div>
        <div class="ndet-num-group">
          <label class="ndet-num-lbl">Total R$</label>
          <input id="ndet-val-${i}" class="ndet-num-inp ndet-val-inp" type="number" step="0.01" min="0" value="${row.valor.toFixed(2)}"
            oninput="ndetUpdateVal(${i},this.value)">
        </div>
      </div>
      <div class="ndet-item-linha-row">
        <select class="ndet-item-linha" onchange="_notaDetailSplits[${i}].linha=this.value">
          ${(linhasConfig.linhas || []).map(l => `<option value="${escHtml(l)}"${row.linha===l?' selected':''}>${escHtml(l)}</option>`).join('')}
        </select>
      </div>
      ${alerta ? `<div class="ndet-alerta-msg">⚠ Preço variou ${alerta.delta}% vs semana anterior (era R$ ${alerta.prevP.toFixed(2)}/un) — confira se está correto</div>` : ''}
    </div>`;
  }).join('');

  const el = document.getElementById('notaDetailContent');
  el.innerHTML = `
    <div class="ndet-edit-header">
      <div class="ndet-edit-row">
        <label class="ndet-edit-label">Fornecedor</label>
        <input class="ndet-edit-inp" type="text" value="${escHtml(_notaDetailFornecedor)}" placeholder="Fornecedor"
          oninput="_notaDetailFornecedor=this.value">
      </div>
      <div class="ndet-edit-row">
        <label class="ndet-edit-label">Data</label>
        <input class="ndet-edit-inp" type="date" value="${dataInputVal}"
          oninput="_notaDetailData=this.value?new Date(this.value+'T12:00:00').toLocaleDateString('pt-BR'):''">
      </div>
    </div>
    <div class="ndet-linhas-header">
      <span>Itens — nome · linha CMV · valor</span>
      <span class="ndet-total-label" id="notaDetailTotal">Total: R$ ${fmt(nota.valor)}</span>
    </div>
    <div class="ndet-items-list">${rows}</div>
    <button class="ndet-add-item-btn" onclick="addNotaDetailItem()">+ Adicionar item</button>
    <div class="ndet-resto" id="notaDetailResto"></div>
    <div class="ndet-actions">
      <button class="ndet-save-btn" onclick="saveNotaDetailSplit()">✓ Salvar alterações</button>
    </div>`;
  notaDetailUpdateResto();
}

function ndetUpdateQty(i, val) {
  const qty = parseFloat(val) || 0;
  _notaDetailSplits[i].quantidade = qty;
  if (qty > 0) {
    const pu = +(_notaDetailSplits[i].valor / qty).toFixed(4);
    _notaDetailSplits[i].preco_unitario = pu;
    const puEl = document.getElementById('ndet-pu-' + i);
    if (puEl && document.activeElement !== puEl) puEl.value = pu.toFixed(4);
  }
  notaDetailUpdateResto();
}

function ndetUpdatePU(i, val) {
  const pu = parseFloat(val) || 0;
  _notaDetailSplits[i].preco_unitario = pu;
  const total = +(_notaDetailSplits[i].quantidade * pu).toFixed(2);
  _notaDetailSplits[i].valor = total;
  const valEl = document.getElementById('ndet-val-' + i);
  if (valEl && document.activeElement !== valEl) valEl.value = total.toFixed(2);
  notaDetailUpdateResto();
}

function ndetUpdateVal(i, val) {
  const total = parseFloat(val) || 0;
  _notaDetailSplits[i].valor = total;
  const qty = _notaDetailSplits[i].quantidade;
  if (qty > 0) {
    const pu = +(total / qty).toFixed(4);
    _notaDetailSplits[i].preco_unitario = pu;
    const puEl = document.getElementById('ndet-pu-' + i);
    if (puEl && document.activeElement !== puEl) puEl.value = pu.toFixed(4);
  }
  notaDetailUpdateResto();
}

function addNotaDetailItem() {
  _notaDetailSplits.push({ nome: '', valor: 0, linha: linhasConfig.linhas[0] || 'Outros' });
  renderNotaDetail();
  // Foca no último input de nome
  const inputs = document.querySelectorAll('.ndet-item-nome-inp');
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function notaDetailUpdateResto() {
  const total = _notaDetailSplits.reduce((s, r) => s + r.valor, 0);
  const totalEl = document.getElementById('notaDetailTotal');
  if (totalEl) totalEl.textContent = `Total: R$ ${fmt(total)}`;
  const el = document.getElementById('notaDetailResto');
  if (!el) return;
  el.innerHTML = '';
}

function saveNotaDetailSplit() {
  const d = getCMVData(_notaDetailWeekKey);
  const nota = (d.notas || []).find(n => n.id === _notaDetailId);
  if (!nota) return;

  // Salva fornecedor e data
  if (_notaDetailFornecedor.trim()) nota.fornecedor = _notaDetailFornecedor.trim();
  if (_notaDetailData) nota.data = _notaDetailData;

  // Reconstrói itens com todos os campos editados
  nota.itens = _notaDetailSplits.filter(r => r.nome.trim()).map(r => ({
    nome: r.nome.trim(), valor: r.valor, linha: r.linha,
    quantidade: r.quantidade || 1, unidade: r.unidade || 'UN',
    preco_unitario: r.preco_unitario || (r.quantidade > 0 ? +(r.valor / r.quantidade).toFixed(4) : 0)
  }));

  // Recalcula valor total da nota
  const novoTotal = +_notaDetailSplits.reduce((s, r) => s + r.valor, 0).toFixed(2);
  if (novoTotal > 0) nota.valor = novoTotal;

  // Agrega por linha para nota.linhas
  const linhaMap = {};
  _notaDetailSplits.forEach(r => {
    if (r.linha) linhaMap[r.linha] = (linhaMap[r.linha] || 0) + r.valor;
  });
  if (Object.keys(linhaMap).length === 1) {
    nota.linha = Object.keys(linhaMap)[0];
    delete nota.linhas;
  } else if (Object.keys(linhaMap).length > 1) {
    nota.linhas = Object.entries(linhaMap).map(([linha, valor]) => ({ linha, valor }));
    delete nota.linha;
  }

  if (_notaDetailFornecedor.trim()) learnFornecedorLinha(_notaDetailFornecedor.trim(), nota.linha || '');
  doSaveNow();
  renderCMVPanel();
  renderNotasPanel();
  closeNotaDetail();
  showToast('Nota salva ✓');
}

function toggleNotasDrawer(btn) {
  const drawer = btn.nextElementSibling;
  const open   = drawer.style.display !== 'none';
  drawer.style.display = open ? 'none' : 'block';
  btn.querySelector('.cmv-notas-toggle-icon').textContent = open ? '▾' : '▴';
}

function closeGeminiKeyModal() {
  document.getElementById('invGeminiKeyOverlay').classList.remove('open');
}

// ── Linhas de Produto ─────────────────────────────────────────
const DEFAULT_LINHAS = [
  'Carnes Vermelhas', 'Frango', 'Pescados', 'Queijos e Laticínios',
  'Hortifruti', 'Alimentos', 'Bebidas', 'Embalagens',
  'Sobremesas', 'Comida Funcionários', 'Limpeza', 'Motoboy', 'Outros'
];

let linhasConfig = {
  linhas:       [...DEFAULT_LINHAS],
  fornecedores: {}   // { 'Nome Fornecedor': 'Linha' }
};

async function loadLinhas() {
  if (!SUPABASE_CONFIGURED) return;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.config_linhas&select=estado`,
      { headers: supabaseHeaders() }
    );
    const rows = await res.json();
    if (rows?.[0]?.estado) {
      const saved = rows[0].estado;
      linhasConfig = { ...linhasConfig, ...saved };
      // Garante que todos os padrões existam (sem remover customizações do usuário)
      const missing = DEFAULT_LINHAS.filter(l => !linhasConfig.linhas.includes(l));
      if (missing.length) linhasConfig.linhas.push(...missing);
    }
  } catch(e) {}
}

async function saveLinhas() {
  if (!SUPABASE_CONFIGURED) return;
  await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
    method: 'POST',
    headers: { ...supabaseHeaders(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ chave: 'config_linhas', estado: linhasConfig })
  });
}

function detectLinhaFromItems(items, fornecedor) {
  // 1. Fornecedor já mapeado
  if (fornecedor) {
    const known = linhasConfig.fornecedores[fornecedor.trim().toLowerCase()];
    if (known) return known;
  }
  // 2. Palavras-chave dos nomes das linhas nos itens da nota
  const allText = (items || []).map(i => i.descricao || '').join(' ').toLowerCase();
  for (const linha of linhasConfig.linhas) {
    const keywords = linha.toLowerCase().replace(/[^a-záéíóúàâêôãõç\s]/gi, '').split(/\s+/).filter(w => w.length > 3);
    if (keywords.some(kw => allText.includes(kw))) return linha;
  }
  return null;
}

function populateLinhaSelect(selectId, fornecedor = '', items = []) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  sel.innerHTML = `<option value="">— Selecionar linha —</option>` +
    linhasConfig.linhas.map(l => `<option value="${escHtml(l)}">${escHtml(l)}</option>`).join('');
  const detected = detectLinhaFromItems(items, fornecedor);
  if (detected) sel.value = detected;
}

function normalizeForn(s) {
  return s.toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
}

function autoFillLinha(selectId, fornecedor) {
  const sel  = document.getElementById(selectId);
  const hint = document.getElementById(selectId + 'Hint');
  if (!sel) return;
  if (hint) hint.innerHTML = '';
  if (!fornecedor.trim()) return;

  const norm     = normalizeForn(fornecedor);
  const known    = linhasConfig.fornecedores      || {};
  const allMap   = linhasConfig.fornecedoresLinhas || {};

  // Busca exata, depois substring
  let matchKey = known[norm] ? norm : null;
  if (!matchKey) {
    for (const key of Object.keys(known)) {
      if (norm.includes(key) || key.includes(norm)) { matchKey = key; break; }
    }
  }
  if (!matchKey) return;

  const validLinhas = (allMap[matchKey] || [known[matchKey]]).filter(l => linhasConfig.linhas.includes(l));

  if (validLinhas.length === 1) {
    // Fornecedor tem só uma linha → auto-preenche
    sel.value = validLinhas[0];
    if (hint) hint.innerHTML = `<span style="color:#16a34a">✓ Sugerido pelo histórico</span>`;
  } else if (validLinhas.length > 1) {
    // Multi-linha → não preenche, mostra botões de seleção rápida
    sel.value = '';
    if (hint) hint.innerHTML =
      `<span style="color:#d97706">⚠ Múltiplas linhas conhecidas — selecione:</span><br>` +
      validLinhas.map(l =>
        `<button class="linha-quick-btn" onclick="document.getElementById('${selectId}').value='${escHtml(l)}';document.getElementById('${selectId}Hint').innerHTML='<span style=color:#16a34a>✓ ${escHtml(l)}</span>'">${escHtml(l)}</button>`
      ).join('');
    setTimeout(() => sel.focus(), 80);
  }
}

function learnFornecedorLinha(fornecedor, linha) {
  if (!fornecedor || !linha) return;
  const norm = normalizeForn(fornecedor);
  if (!linhasConfig.fornecedores)      linhasConfig.fornecedores = {};
  if (!linhasConfig.fornecedoresLinhas) linhasConfig.fornecedoresLinhas = {};
  linhasConfig.fornecedores[norm] = linha;
  const prev = linhasConfig.fornecedoresLinhas[norm] || [];
  if (!prev.includes(linha)) linhasConfig.fornecedoresLinhas[norm] = [...prev, linha];
  saveLinhas();
}

// ── Linhas overlay — navegação ────────────────────────────────
let linhasWeekKey   = '';
let linhasViewStack = [];   // ['home'] | ['home','notas','edit']
let linhasActiveLinha  = '';
let linhasActiveNotaId = '';

function openLinhas() {
  linhasWeekKey   = state.semana;
  linhasViewStack = ['home'];
  document.getElementById('invLinhasOverlay').style.display = 'flex';
  renderLinhasWeekBar();
  showLinhasView('home');
}

function closeLinhas() {
  document.getElementById('invLinhasOverlay').style.display = 'none';
  linhasViewStack = [];
}

function linhasGoBack() {
  linhasViewStack.pop();
  const prev = linhasViewStack[linhasViewStack.length - 1] || 'home';
  showLinhasView(prev);
}

function showLinhasView(view) {
  ['home','notas','editNota'].forEach(v => {
    const el = document.getElementById('linhasView' + v.charAt(0).toUpperCase() + v.slice(1));
    if (el) el.style.display = v === view ? 'flex' : 'none';
  });
  const backBtn = document.getElementById('linhasBackBtn');
  const titleEl = document.getElementById('linhasTitle');
  if (backBtn) backBtn.style.display = linhasViewStack.length > 1 ? '' : 'none';

  if (view === 'home') {
    if (titleEl) titleEl.textContent = 'Linhas de Produto';
    renderLinhasHome();
  } else if (view === 'notas') {
    if (titleEl) titleEl.textContent = linhasActiveLinha || 'Notas';
    renderLinhasNotas();
  } else if (view === 'editNota') {
    if (titleEl) titleEl.textContent = 'Editar Nota';
    renderLinhasEditNota();
  }
}

function linhasChangeWeek(dir) {
  const mon = getWeekMonday(linhasWeekKey);
  mon.setDate(mon.getDate() + dir * 7);
  linhasWeekKey = getWeekKey(mon);
  renderLinhasWeekBar();
  // Re-render current view
  const cur = linhasViewStack[linhasViewStack.length - 1] || 'home';
  showLinhasView(cur);
}

function renderLinhasWeekBar() {
  const el = document.getElementById('linhasWeekLbl');
  if (el) el.textContent = getWeekLabel(linhasWeekKey);
}

// ── View 1: Home — resumo por linha ──────────────────────────
function calcLinhaMap(notas) {
  const map = {};
  for (const n of notas) {
    if (n.linhas && n.linhas.length) {
      for (const e of n.linhas) { const l = e.linha || 'Outros'; map[l] = (map[l] || 0) + (e.valor || 0); }
    } else {
      const l = n.linha || 'Outros'; map[l] = (map[l] || 0) + (n.valor || 0);
    }
  }
  return map;
}

function renderLinhasHome() {
  const el = document.getElementById('linhasHomeContent');
  if (!el) return;
  const d = getCMVData(linhasWeekKey);
  const notas = d.notas || [];
  const breakdown = calcLinhaMap(notas);
  const total = Object.values(breakdown).reduce((s, v) => s + v, 0);

  // Ordenar: linhas configuradas primeiro, depois eventuais extras
  const ordered = [...linhasConfig.linhas];
  Object.keys(breakdown).forEach(l => { if (!ordered.includes(l)) ordered.push(l); });
  // Linhas sem notas também aparecem (valor 0)

  if (!notas.length) {
    el.innerHTML = '<p class="linhas-empty">Nenhuma nota nesta semana</p>';
    return;
  }

  el.innerHTML = ordered.map(linha => {
    const val  = breakdown[linha] || 0;
    const pct  = total > 0 ? Math.round(val / total * 100) : 0;
    const cnt  = contarNotasLinha(notas, linha);
    const isOutros = (linha === 'Outros' || linha === '');
    return `<div class="linhas-card ${isOutros && cnt > 0 ? 'linhas-card-warn' : ''}" onclick="openLinhaNotas('${escHtml(linha)}')">
      <div class="linhas-card-top">
        <span class="linhas-card-nome">${escHtml(linha || 'Sem linha')}</span>
        <span class="linhas-card-val">R$ ${fmt(val)}</span>
      </div>
      <div class="linhas-bar-bg"><div class="linhas-bar-fill" style="width:${pct}%"></div></div>
      <div class="linhas-card-foot">
        <span>${cnt} nota${cnt !== 1 ? 's' : ''}</span>
        <span>${pct}% do total</span>
      </div>
    </div>`;
  }).join('') + `<div class="linhas-total-row"><span>Total semana</span><span>R$ ${fmt(total)}</span></div>`;
}

function contarNotasLinha(notas, linha) {
  return notas.filter(n => {
    if (n.linhas && n.linhas.length) return n.linhas.some(e => (e.linha || 'Outros') === linha);
    return (n.linha || 'Outros') === linha;
  }).length;
}

function openLinhaNotas(linha) {
  linhasActiveLinha = linha;
  linhasViewStack.push('notas');
  showLinhasView('notas');
}

// ── View 2: Notas de uma linha ────────────────────────────────
function renderLinhasNotas() {
  const el = document.getElementById('linhasNotasContent');
  if (!el) return;
  const d = getCMVData(linhasWeekKey);
  const notas = (d.notas || []).filter(n => {
    if (n.linhas && n.linhas.length) return n.linhas.some(e => (e.linha || 'Outros') === linhasActiveLinha);
    return (n.linha || 'Outros') === linhasActiveLinha;
  });

  if (!notas.length) {
    el.innerHTML = '<p class="linhas-empty">Nenhuma nota nesta linha nesta semana</p>';
    return;
  }

  el.innerHTML = notas.map(n => {
    const isSplit = n.linhas && n.linhas.length > 0;
    const valorLinha = isSplit
      ? (n.linhas.find(e => (e.linha || 'Outros') === linhasActiveLinha)?.valor || 0)
      : n.valor;
    const splitTag = isSplit ? `<span class="linhas-split-tag">dividida · ${n.linhas.length} linhas</span>` : '';
    return `<div class="linhas-nota-card" onclick="openNotaDetail('${n.id}')">
      <div class="linhas-nota-top">
        <span class="linhas-nota-forn">${escHtml(n.fornecedor || '—')}</span>
        <span class="linhas-nota-val">R$ ${fmt(valorLinha)}</span>
      </div>
      <div class="linhas-nota-foot">
        <span>${n.data || '—'} ${splitTag}</span>
        <span class="linhas-nota-edit-hint">✏️ Toque para editar</span>
      </div>
    </div>`;
  }).join('');
}

function openEditNota(notaId) {
  linhasActiveNotaId = notaId;
  linhasViewStack.push('editNota');
  showLinhasView('editNota');
}

// ── View 3: Editar nota ───────────────────────────────────────
function renderLinhasEditNota() {
  const el = document.getElementById('linhasEditNotaContent');
  if (!el) return;
  const d = getCMVData(linhasWeekKey);
  const nota = (d.notas || []).find(n => n.id === linhasActiveNotaId);
  if (!nota) { el.innerHTML = '<p class="linhas-empty">Nota não encontrada</p>'; return; }

  const isSplit = nota.linhas && nota.linhas.length > 0;
  const linhaOpts = linhasConfig.linhas.map(l =>
    `<option value="${escHtml(l)}">${escHtml(l)}</option>`).join('');

  // Data no formato YYYY-MM-DD para input[type=date]
  const dataISO = parseNotaDataToISO(nota.data);

  const splitRows = (isSplit ? nota.linhas : [{ linha: nota.linha || '', valor: nota.valor || 0 }])
    .map((entry, idx) => `
      <div class="linhas-split-row" id="splitRow_${idx}">
        <select class="linhas-split-sel" onchange="linhasEditSplitLinha(${idx},this.value)">
          ${linhasConfig.linhas.map(l => `<option value="${escHtml(l)}"${(entry.linha||'')=== l?' selected':''}>${escHtml(l)}</option>`).join('')}
        </select>
        <input class="linhas-split-val" type="number" inputmode="decimal" step="0.01"
          value="${(entry.valor||0).toFixed(2)}"
          oninput="linhasEditSplitValor(${idx},parseFloat(this.value)||0)">
        ${(isSplit || idx > 0) ? `<button class="linhas-split-del" onclick="linhasRemoveSplitRow(${idx})">✕</button>` : '<span></span>'}
      </div>`).join('');

  el.innerHTML = `
    <div class="linhas-edit-form">
      <div class="linhas-edit-field">
        <label>Fornecedor</label>
        <input id="leditForn" type="text" value="${escHtml(nota.fornecedor || '')}" placeholder="Fornecedor">
      </div>
      <div class="linhas-edit-field">
        <label>Data da nota</label>
        <input id="leditData" type="date" value="${dataISO}">
      </div>
      <div class="linhas-edit-field">
        <label>Valor total</label>
        <span class="linhas-edit-total" id="leditTotal">R$ ${fmt(nota.valor || 0)}</span>
      </div>

      <div class="linhas-split-header">
        <span>Linha${isSplit ? 's' : ''} de produto</span>
        <button class="linhas-add-split-btn" onclick="linhasAddSplitRow()">+ Dividir</button>
      </div>
      <div id="linhasSplitRows">${splitRows}</div>
      <div class="linhas-split-resto" id="linhasSplitResto"></div>

      <div class="linhas-edit-actions">
        <button class="linhas-save-btn" onclick="saveLinhasEditNota()">Salvar</button>
        <button class="linhas-del-nota-btn" onclick="deleteLinhasNota()">Excluir nota</button>
      </div>
    </div>`;

  linhasUpdateResto();
}

// Helpers temporários para edição de splits (guardados no DOM)
function linhasGetSplitState() {
  const rows = document.querySelectorAll('.linhas-split-row');
  return [...rows].map(row => ({
    linha: row.querySelector('.linhas-split-sel')?.value || '',
    valor: parseFloat(row.querySelector('.linhas-split-val')?.value) || 0
  }));
}

function linhasEditSplitLinha(idx, val) { linhasUpdateResto(); }
function linhasEditSplitValor(idx, val) { linhasUpdateResto(); }

function linhasUpdateResto() {
  const nota = (getCMVData(linhasWeekKey).notas || []).find(n => n.id === linhasActiveNotaId);
  if (!nota) return;
  const splits = linhasGetSplitState();
  const totalSplit = splits.reduce((s, r) => s + r.valor, 0);
  const resto = +(nota.valor - totalSplit).toFixed(2);
  const el = document.getElementById('linhasSplitResto');
  if (!el) return;
  if (splits.length > 1) {
    el.textContent = resto !== 0
      ? `Diferença: R$ ${fmt(Math.abs(resto))} ${resto < 0 ? '(excede)' : '(falta)'}`
      : 'Valores conferem ✓';
    el.className = 'linhas-split-resto' + (resto !== 0 ? ' linhas-split-resto-warn' : ' linhas-split-resto-ok');
  } else {
    el.textContent = '';
  }
}

function linhasAddSplitRow() {
  const container = document.getElementById('linhasSplitRows');
  if (!container) return;
  const idx = container.querySelectorAll('.linhas-split-row').length;
  const div = document.createElement('div');
  div.className = 'linhas-split-row';
  div.id = 'splitRow_' + idx;
  div.innerHTML = `
    <select class="linhas-split-sel" onchange="linhasEditSplitLinha(${idx},this.value)">
      ${linhasConfig.linhas.map(l => `<option value="${escHtml(l)}">${escHtml(l)}</option>`).join('')}
    </select>
    <input class="linhas-split-val" type="number" inputmode="decimal" step="0.01" value="0"
      oninput="linhasEditSplitValor(${idx},parseFloat(this.value)||0)">
    <button class="linhas-split-del" onclick="linhasRemoveSplitRow(${idx})">✕</button>`;
  container.appendChild(div);
  linhasUpdateResto();
}

function linhasRemoveSplitRow(idx) {
  const row = document.getElementById('splitRow_' + idx);
  if (row) row.remove();
  // Re-index IDs
  document.querySelectorAll('.linhas-split-row').forEach((r, i) => {
    r.id = 'splitRow_' + i;
    const sel = r.querySelector('.linhas-split-sel');
    const inp = r.querySelector('.linhas-split-val');
    const del = r.querySelector('.linhas-split-del');
    if (sel) sel.setAttribute('onchange', `linhasEditSplitLinha(${i},this.value)`);
    if (inp) inp.setAttribute('oninput', `linhasEditSplitValor(${i},parseFloat(this.value)||0)`);
    if (del) del.setAttribute('onclick', `linhasRemoveSplitRow(${i})`);
  });
  linhasUpdateResto();
}

function saveLinhasEditNota() {
  const d = getCMVData(linhasWeekKey);
  const nota = (d.notas || []).find(n => n.id === linhasActiveNotaId);
  if (!nota) return;

  const forn  = document.getElementById('leditForn')?.value.trim() || nota.fornecedor;
  const dataV = document.getElementById('leditData')?.value;
  const dataFmt = dataV
    ? new Date(dataV + 'T12:00:00').toLocaleDateString('pt-BR')
    : nota.data;

  nota.fornecedor = forn;
  nota.data = dataFmt;

  const splits = linhasGetSplitState();
  if (splits.length === 1) {
    nota.linha  = splits[0].linha;
    delete nota.linhas;
  } else {
    nota.linhas = splits;
    nota.linha  = '';
  }

  doSaveNow();
  renderCMVPanel();
  showToast('Nota atualizada ✓');
  linhasGoBack();
}

function deleteLinhasNota() {
  if (!confirm('Excluir esta nota?')) return;
  const d = getCMVData(linhasWeekKey);
  d.notas = (d.notas || []).filter(n => n.id !== linhasActiveNotaId);
  doSaveNow();
  renderCMVPanel();
  showToast('Nota excluída');
  linhasGoBack();
}

function parseNotaDataToISO(dataStr) {
  if (!dataStr) return new Date().toISOString().slice(0, 10);
  const p = dataStr.split('/');
  if (p.length === 3) return `${p[2]}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`;
  return new Date().toISOString().slice(0, 10);
}

function toggleLinhasMgr() {
  const sec = document.getElementById('linhasMgrSection');
  if (!sec) return;
  const open = sec.style.display === 'none';
  sec.style.display = open ? 'block' : 'none';
  if (open) renderLinhasList();
}

function renderLinhasList() {
  const el = document.getElementById('linhasList');
  if (!el) return;
  el.innerHTML = linhasConfig.linhas.map((l, i) => `
    <div class="linhas-mgr-row">
      <span>${escHtml(l)}</span>
      ${linhasConfig.linhas.length > 1
        ? `<button class="linhas-mgr-del" onclick="removeLinha(${i})">✕</button>` : ''}
    </div>`).join('');
}

function addLinha() {
  const inp = document.getElementById('novaLinhaInput');
  const val = inp.value.trim();
  if (!val || linhasConfig.linhas.includes(val)) { inp.focus(); return; }
  linhasConfig.linhas.push(val);
  inp.value = '';
  renderLinhasList();
  saveLinhas();
  refreshLinhaSelects();
}

function removeLinha(idx) {
  linhasConfig.linhas.splice(idx, 1);
  renderLinhasList();
  saveLinhas();
  refreshLinhaSelects();
}

function refreshLinhaSelects() {
  ['nfRevLinha','notaLinha'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const cur = sel.value;
    populateLinhaSelect(id);
    if (linhasConfig.linhas.includes(cur)) sel.value = cur;
  });
}

// Breakdown de CMV por linha
function calcLinhaBreakdown(notas, faturamento) {
  const map = {};
  for (const n of notas) {
    if (n.linhas && n.linhas.length) {
      // nota dividida em múltiplas linhas
      for (const entry of n.linhas) {
        const l = entry.linha || 'Outros';
        map[l] = (map[l] || 0) + (entry.valor || 0);
      }
    } else {
      const l = n.linha || 'Outros';
      map[l] = (map[l] || 0) + (n.valor || 0);
    }
  }
  return Object.entries(map)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([linha, total]) => ({
      linha, total,
      pct: faturamento > 0 ? (total / faturamento) * 100 : null
    }));
}

// ── Trocar PIN ────────────────────────────────────────────────
function openTrocarPin() {
  const session = JSON.parse(sessionStorage.getItem('inv_session') || '{}');
  document.getElementById('tpNome').value = session.nome || '';
  document.getElementById('tpPin1').value = '';
  document.getElementById('tpPin2').value = '';
  document.getElementById('tpError').textContent = '';
  document.getElementById('tpError').style.color = '#e11d48';
  document.getElementById('invTrocarPinOverlay').classList.add('open');
  setTimeout(() => document.getElementById('tpNome').focus(), 100);
}

function closeTrocarPin() {
  document.getElementById('invTrocarPinOverlay').classList.remove('open');
}

async function saveTrocarPin() {
  const nome = document.getElementById('tpNome').value.trim();
  const p1   = document.getElementById('tpPin1').value;
  const p2   = document.getElementById('tpPin2').value;
  const err  = document.getElementById('tpError');

  if (!nome)              { err.textContent = 'Digite seu nome'; return; }
  if (p1.length < 4)     { err.textContent = 'PIN deve ter 4 dígitos'; return; }
  if (p1 !== p2)         { err.textContent = 'Os PINs não coincidem'; return; }
  if (!/^\d{4}$/.test(p1)) { err.textContent = 'Use apenas números'; return; }

  const session = JSON.parse(sessionStorage.getItem('inv_session') || '{}');
  const unit    = session.unidade || 'global';
  const admins  = UNIT_ADMINS[unit] || [];
  const idx     = admins.findIndex(a => a.nome === session.nome);
  if (idx !== -1) { admins[idx].pin = p1; admins[idx].nome = nome; }

  // Salva PINs no Supabase
  if (SUPABASE_CONFIGURED) {
    const body = JSON.stringify({ chave: 'config_pins', estado: UNIT_ADMINS });
    await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
      method: 'POST',
      headers: { ...supabaseHeaders(), Prefer: 'resolution=merge-duplicates' },
      body
    });
  }

  session.nome = nome;
  sessionStorage.setItem('inv_session', JSON.stringify(session));

  err.style.color = '#16a34a';
  err.textContent = `PIN salvo! Bem-vinda, ${nome} ✓`;
  setTimeout(closeTrocarPin, 1500);
}

// ── Split de nota por linha ───────────────────────────────────
let _splitNotaId = null;

function openSplitNota(id) {
  const d = getCMVData();
  const nota = (d.notas || []).find(n => n.id === id);
  if (!nota) return;
  _splitNotaId = id;

  document.getElementById('splitNotaInfo').textContent =
    `${nota.fornecedor} · ${nota.data || ''} · Total: R$ ${fmt(nota.valor)}`;

  // Monta linhas existentes ou inicializa com a linha atual
  const linhas = nota.linhas?.length
    ? nota.linhas.map(l => ({...l}))
    : [{ linha: nota.linha || '', valor: nota.valor || 0 }];

  renderSplitRows(linhas, nota.valor);
  document.getElementById('invSplitNotaOverlay').classList.add('open');
}

function renderSplitRows(linhas, total) {
  const container = document.getElementById('splitNotaRows');
  container.innerHTML = linhas.map((l, i) => `
    <div class="split-row" data-idx="${i}">
      <select class="split-linha-sel" onchange="updateSplitCalc()">
        <option value="">— linha —</option>
        ${linhasConfig.linhas.map(ln => `<option value="${escHtml(ln)}" ${l.linha === ln ? 'selected' : ''}>${escHtml(ln)}</option>`).join('')}
      </select>
      <div style="display:flex;align-items:center;gap:4px">
        <span style="font-size:12px;color:#6b7280">R$</span>
        <input type="number" inputmode="decimal" class="split-val-inp" value="${l.valor || ''}" placeholder="0,00" step="0.01" oninput="updateSplitCalc()">
      </div>
      ${linhas.length > 1 ? `<button onclick="removeSplitRow(${i})" style="background:none;border:none;color:#9ca3af;font-size:16px;cursor:pointer;padding:4px">✕</button>` : ''}
    </div>
  `).join('');
  updateSplitCalc();
}

function updateSplitCalc() {
  const nota = (getCMVData().notas || []).find(n => n.id === _splitNotaId);
  if (!nota) return;
  const total = nota.valor || 0;
  const rows = document.querySelectorAll('#splitNotaRows .split-row');
  let soma = 0;
  rows.forEach(row => {
    const v = parseFloat(row.querySelector('.split-val-inp').value) || 0;
    soma += v;
  });
  const restante = total - soma;
  const el = document.getElementById('splitNotaRestante');
  el.textContent = restante === 0 ? '✓ Distribuído corretamente'
    : restante > 0 ? `Restam R$ ${fmt(restante)} para distribuir`
    : `Excede em R$ ${fmt(Math.abs(restante))}`;
  el.style.color = restante === 0 ? '#16a34a' : '#dc2626';
}

function addSplitRow() {
  const nota = (getCMVData().notas || []).find(n => n.id === _splitNotaId);
  if (!nota) return;
  const current = getSplitRowsData();
  const soma = current.reduce((s, r) => s + r.valor, 0);
  const restante = (nota.valor || 0) - soma;
  current.push({ linha: '', valor: restante > 0 ? Math.round(restante * 100) / 100 : 0 });
  renderSplitRows(current, nota.valor);
}

function removeSplitRow(idx) {
  const nota = (getCMVData().notas || []).find(n => n.id === _splitNotaId);
  if (!nota) return;
  const current = getSplitRowsData();
  current.splice(idx, 1);
  renderSplitRows(current, nota.valor);
}

function getSplitRowsData() {
  const rows = document.querySelectorAll('#splitNotaRows .split-row');
  return Array.from(rows).map(row => ({
    linha: row.querySelector('.split-linha-sel').value,
    valor: parseFloat(row.querySelector('.split-val-inp').value) || 0,
  }));
}

function saveSplitNota() {
  const d = getCMVData();
  const nota = (d.notas || []).find(n => n.id === _splitNotaId);
  if (!nota) return;
  const rows = getSplitRowsData().filter(r => r.linha && r.valor > 0);
  if (!rows.length) { showToast('Adicione ao menos uma linha com valor'); return; }
  const soma = rows.reduce((s, r) => s + r.valor, 0);
  if (Math.abs(soma - nota.valor) > 0.01) {
    showToast('Total das linhas deve ser igual ao valor da nota'); return;
  }
  // Salva as linhas na nota
  nota.linhas = rows;
  delete nota.linha; // remove campo antigo
  // Aprende mapeamento fornecedor → primeira linha
  learnFornecedorLinha(nota.fornecedor, rows[0].linha);
  doSaveNow();
  renderCMVPanel();
  closeSplitNota();
  showToast('Nota dividida ✓');
}

function closeSplitNota() {
  _splitNotaId = null;
  document.getElementById('invSplitNotaOverlay').classList.remove('open');
}

// ── Comparativo ───────────────────────────────────────────────
const COMP_TRACKED = [
  { section: 'COZINHA', item: 'Peito de Frango',  label: 'Frango' },
  { section: 'COZINHA', item: 'Posta Branca',      label: 'Tilápia' },
  { section: 'COZINHA', item: 'Bacon Cubos',       label: 'Bacon' },
  { section: 'COZINHA', item: 'Queijo Muçarela',   label: 'Muçarela' },
  { section: 'COZINHA', item: 'Queijo Parmesão',   label: 'Parmesão' },
  { section: 'COZINHA', item: 'Muçarela Búfala',   label: 'M. Búfala' },
];

function renderComparativo() {
  const el = document.getElementById('comparativoContent');
  if (!el) return;

  // 1. CMV por semana – últimas semanas com dados
  const cmvWeeks = Object.entries(state.cmv || {})
    .filter(([k]) => /^\d{4}-W\d{2}$/.test(k))
    .sort(([a], [b]) => a < b ? -1 : 1)
    .map(([k, d]) => {
      const fat    = d?.faturamento || 0;
      const gasto  = (d?.notas || []).reduce((s, n) => s + (n.valor || 0), 0);
      const meta   = d?.meta_pct || 30;
      const budget = fat > 0 ? fat * (meta / 100) : 0;
      const diff   = fat > 0 ? budget - gasto : null; // positivo = economizou, negativo = excedeu
      const cmvPct = fat > 0 ? gasto / fat * 100 : null;
      return { key: k, label: getWeekLabel(k), fat, gasto, cmvPct, meta, budget, diff };
    })
    .filter(w => w.fat > 0 || w.gasto > 0)
    .filter(w => w.key !== getWeekKey())
    .slice(-10);

  // Resumo mensal (agrupa semanas por mês)
  const monthMap = {};
  cmvWeeks.forEach(w => {
    const mon = getWeekMonday(w.key);
    const mk  = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}`;
    const ml  = mon.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    if (!monthMap[mk]) monthMap[mk] = { label: ml, fat: 0, gasto: 0, budget: 0, diff: 0, hasDiff: false, meta: w.meta };
    monthMap[mk].fat    += w.fat;
    monthMap[mk].gasto  += w.gasto;
    monthMap[mk].budget += w.budget;
    if (w.diff !== null) { monthMap[mk].diff += w.diff; monthMap[mk].hasDiff = true; }
  });
  const monthList = Object.entries(monthMap).sort(([a], [b]) => a < b ? -1 : 1);

  // 2. Preços monitorados – cotacoes (q1/q2) + precoSem (semanal)
  const cotacoes = state.cotacoes || {};
  const precoSem = state.precoSem  || {};
  const semWeeks = Object.keys(precoSem).filter(k => /^\d{4}-W\d{2}$/.test(k)).sort();
  const lastSemWeek = semWeeks[semWeeks.length - 1];
  const prevSemWeek = semWeeks[semWeeks.length - 2];

  // 3. Top fornecedores (all time)
  const fornMap = {};
  Object.values(state.cmv || {}).forEach(d => {
    (d?.notas || []).forEach(n => {
      const f = (n.fornecedor || 'Outros').trim();
      fornMap[f] = (fornMap[f] || 0) + (n.valor || 0);
    });
  });
  const totalForn = Object.values(fornMap).reduce((s, v) => s + v, 0);
  const topForn   = Object.entries(fornMap).sort((a, b) => b[1] - a[1]).slice(0, 8);

  // 4. Por linha de produto (all time)
  const linhaMap = {};
  Object.values(state.cmv || {}).forEach(d => {
    calcLinhaBreakdown(d?.notas || [], null).forEach(b => {
      linhaMap[b.linha] = (linhaMap[b.linha] || 0) + b.total;
    });
  });
  const totalLinha = Object.values(linhaMap).reduce((s, v) => s + v, 0);
  const topLinhas  = Object.entries(linhaMap).sort((a, b) => b[1] - a[1]);

  // ── Render CMV histórico
  const cmvHistHtml = cmvWeeks.length === 0
    ? '<p class="comp-empty">Nenhuma semana com dados ainda.</p>'
    : `<div class="comp-table-wrap">
        <table class="comp-table">
          <thead><tr><th>Semana</th><th>Fat.</th><th>Gasto</th><th>CMV</th><th>Econ./Exced.</th></tr></thead>
          <tbody>${cmvWeeks.map(w => {
            const col = w.cmvPct == null ? '#9ca3af'
              : w.cmvPct > w.meta * 1.1 ? '#ef4444'
              : w.cmvPct > w.meta       ? '#f59e0b' : '#16a34a';
            const isCur = w.key === state.semana;
            const diffCls = w.diff == null ? 'comp-econ-zero'
              : w.diff > 0 ? 'comp-econ-pos' : 'comp-econ-neg';
            const diffTxt = w.diff == null ? '—'
              : (w.diff > 0 ? '▼ ' : '▲ ') + 'R$ ' + fmt(Math.abs(w.diff));
            const diffTitle = w.diff == null ? '' : w.diff > 0 ? 'Economizou' : 'Excedeu meta';
            return `<tr style="${isCur ? 'background:#fef9f9' : ''}">
              <td style="${isCur ? 'font-weight:700' : ''}">${w.label}${isCur ? ' ←' : ''}</td>
              <td>${w.fat > 0 ? 'R$ ' + fmt(w.fat) : '—'}</td>
              <td>${w.gasto > 0 ? 'R$ ' + fmt(w.gasto) : '—'}</td>
              <td style="font-weight:700;color:${col}">${w.cmvPct != null ? w.cmvPct.toFixed(1) + '%' : '—'}</td>
              <td class="${diffCls}" title="${diffTitle}">${diffTxt}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>`;

  // ── Render preços monitorados
  const precosHtml = COMP_TRACKED.map(t => {
    const q     = getQuinzena(state.semana);
    const other = q === 'q1' ? 'q2' : 'q1';
    const qCur  = ((cotacoes[q]     || {})[t.section] || {})[t.item];
    const qPrev = ((cotacoes[other] || {})[t.section] || {})[t.item];
    const sCur  = lastSemWeek ? ((precoSem[lastSemWeek] || {})[t.section] || {})[t.item] : undefined;
    const sPrev = prevSemWeek ? ((precoSem[prevSemWeek] || {})[t.section] || {})[t.item] : undefined;

    const price = qCur  ?? sCur;
    const prev  = qPrev ?? sPrev;
    let varHtml = '';
    if (price != null && prev != null && prev > 0) {
      const pct = (price - prev) / prev * 100;
      const col = pct > 0 ? '#ef4444' : '#16a34a';
      varHtml = `<span class="comp-preco-var" style="color:${col}">${pct > 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(1)}%</span>`;
    }
    return `<div class="comp-preco-card">
      <span class="comp-preco-label">${escHtml(t.label)}</span>
      <span class="comp-preco-val">${price != null ? 'R$ ' + price.toFixed(2).replace('.', ',') + '/kg' : '—'}</span>
      ${varHtml}
    </div>`;
  }).join('');

  // ── Render top fornecedores
  const fornHtml = topForn.length === 0
    ? '<p class="comp-empty">Nenhuma nota registrada ainda.</p>'
    : topForn.map(([f, v], i) => {
        const pct = totalForn > 0 ? v / totalForn * 100 : 0;
        return `<div class="comp-forn-row">
          <span class="comp-forn-rank">${i + 1}</span>
          <div class="comp-forn-info">
            <span class="comp-forn-nome">${escHtml(f)}</span>
            <div class="comp-forn-bar-bg">
              <div class="comp-forn-bar-fill" style="width:${pct.toFixed(1)}%"></div>
            </div>
          </div>
          <div class="comp-forn-right">
            <span class="comp-forn-val">R$ ${fmt(v)}</span>
            <span class="comp-forn-pct">${pct.toFixed(1)}%</span>
          </div>
        </div>`;
      }).join('');

  // ── Render por linha
  const linhaHtml = topLinhas.length === 0
    ? '<p class="comp-empty">Nenhum dado de linha ainda.</p>'
    : topLinhas.map(([l, v]) => {
        const pct = totalLinha > 0 ? v / totalLinha * 100 : 0;
        return `<div class="comp-linha-row">
          <span class="comp-linha-nome">${escHtml(l)}</span>
          <div class="comp-linha-bar-bg">
            <div class="comp-linha-bar-fill" style="width:${pct.toFixed(1)}%"></div>
          </div>
          <div class="comp-linha-right">
            <span class="comp-linha-val">R$ ${fmt(v)}</span>
            <span class="comp-linha-pct">${pct.toFixed(1)}%</span>
          </div>
        </div>`;
      }).join('');

  // ── Render resumo mensal
  const monthHtml = monthList.length === 0
    ? '<p class="comp-empty">Sem dados mensais ainda.</p>'
    : `<div class="comp-month-list">
        ${monthList.map(([, m]) => {
          const cmvPct = m.fat > 0 ? (m.gasto / m.fat * 100) : null;
          const diffCls  = !m.hasDiff ? 'comp-econ-zero'
            : m.diff > 0 ? 'comp-econ-pos' : 'comp-econ-neg';
          const diffTxt  = !m.hasDiff ? '—'
            : (m.diff > 0 ? '▼ economizou ' : '▲ excedeu ') + 'R$ ' + fmt(Math.abs(m.diff));
          return `<div class="comp-month-row">
            <span class="comp-month-name">${escHtml(m.label)}</span>
            <span class="comp-month-fat">${m.fat > 0 ? 'Fat. R$ ' + fmt(m.fat) : ''}</span>
            <span class="comp-month-econ ${diffCls}">${diffTxt}</span>
          </div>`;
        }).join('')}
      </div>`;

  el.innerHTML = `
    <div class="comp-view">
      <div class="comp-section">
        <div class="comp-section-title">📈 CMV por Semana</div>
        <div class="comp-section-sub">Histórico · últimas semanas — ▼ economizou · ▲ excedeu meta</div>
        ${cmvHistHtml}
      </div>
      <div class="comp-section">
        <div class="comp-section-title">📅 Resumo Mensal</div>
        <div class="comp-section-sub">Diferença acumulada vs meta CMV por mês</div>
        ${monthHtml}
      </div>
      <div class="comp-section">
        <div class="comp-section-title">💰 Preços Monitorados</div>
        <div class="comp-section-sub">Frango · Tilápia · Bacon · Queijos — vs quinzena anterior</div>
        <div class="comp-precos-grid">${precosHtml}</div>
      </div>
      <div class="comp-section">
        <div class="comp-section-title">🏆 Top Fornecedores</div>
        <div class="comp-section-sub">Total acumulado · R$ ${fmt(totalForn)}</div>
        <div class="comp-forn-list">${fornHtml}</div>
      </div>
      <div class="comp-section">
        <div class="comp-section-title">📦 Por Linha de Produto</div>
        <div class="comp-section-sub">Acumulado total · R$ ${fmt(totalLinha)}</div>
        <div class="comp-linhas-list">${linhaHtml}</div>
      </div>
      <div class="comp-section" style="text-align:center;padding:20px">
        <div class="comp-section-title" style="justify-content:center">🔬 Cruzamento Fichas × Vendas</div>
        <div class="comp-section-sub" style="margin-bottom:14px">Compare consumo teórico (fichas) vs consumo real (estoque)</div>
        <button class="crz-btn" onclick="openCruzamento()">Abrir análise</button>
      </div>
    </div>`;
}

// ── Cruzamento Fichas × Vendas ────────────────────────────────
let _crzData   = null; // { headers, rows } do xlsx
let _crzProds  = null; // { produto: qtd } parsed
let _crzColNome = -1;
let _crzColQtd  = -1;

function openCruzamento() {
  document.getElementById('crzOverlay').style.display = 'flex';
  renderCrzStep1();
}
function closeCruzamento() {
  document.getElementById('crzOverlay').style.display = 'none';
}

function renderCrzStep1() {
  const el = document.getElementById('crzSteps');
  // check for saved mapping to allow going directly to results
  const hasMapping = Object.keys(state.fichasMapping || {}).length > 0;
  el.innerHTML = `
    <div class="crz-section-title">1. Carregar planilha de produtos vendidos</div>
    <div class="crz-card">
      <div class="crz-drop" id="crzDrop" onclick="document.getElementById('crzFile').click()">
        <div class="crz-drop-icon">📊</div>
        <div class="crz-drop-title">Arraste o arquivo aqui</div>
        <div class="crz-drop-sub">Excel com nome do produto e quantidade vendida</div>
        <input type="file" id="crzFile" accept=".xlsx,.xls" style="display:none">
      </div>
    </div>
    ${hasMapping ? `
    <div class="crz-card">
      <div class="crz-section-title">Já tenho um mapeamento salvo</div>
      <p class="crz-info">Você tem ${Object.keys(state.fichasMapping).length} produtos mapeados. Carregue uma nova planilha para recalcular, ou veja os resultados da última semana com os dados atuais.</p>
      <button class="crz-btn-sec" onclick="renderCrzResultsFromState()">Ver resultados com dados atuais</button>
    </div>` : ''}
  `;
  // drag + drop
  const drop = document.getElementById('crzDrop');
  if (drop) {
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('drag-over'); handleCrzFile(e.dataTransfer.files[0]); });
  }
  const inp = document.getElementById('crzFile');
  if (inp) inp.addEventListener('change', e => { if (e.target.files[0]) handleCrzFile(e.target.files[0]); });
}

function handleCrzFile(file) {
  if (!file) return;
  if (!file.name.match(/\.(xlsx|xls)$/i)) { showToast('Arquivo deve ser .xlsx', 'error'); return; }
  showToast('Lendo arquivo…', 'info');
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb   = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const ws   = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      _crzData = { rows };
      renderCrzStep2(rows);
    } catch(err) { showToast('Erro ao ler: ' + err.message, 'error'); }
  };
  reader.readAsArrayBuffer(file);
}

function renderCrzStep2(rows) {
  // Find header row: first row with multiple non-empty cells
  let headerIdx = 0;
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    if (rows[i].filter(c => c !== '').length >= 2) { headerIdx = i; break; }
  }
  const headers = rows[headerIdx].map(String);
  _crzData.headerIdx = headerIdx;
  _crzData.headers   = headers;

  // Auto-detect columns
  const nomeIdx = headers.findIndex(h => /produto|item|descri|nome/i.test(h));
  const qtdIdx  = headers.findIndex(h => /qtd|quant|und|unit|vend|amount|total/i.test(h));

  const colOptions = headers.map((h, i) => `<option value="${i}" ${i === nomeIdx ? 'selected' : ''}>${h || 'Col ' + (i+1)}</option>`).join('');
  const qtdOptions = headers.map((h, i) => `<option value="${i}" ${i === qtdIdx ? 'selected' : ''}>${h || 'Col ' + (i+1)}</option>`).join('');

  const preview = rows.slice(headerIdx + 1, headerIdx + 6)
    .map(r => `<tr>${headers.map((_, i) => `<td>${escHtml(String(r[i] || ''))}</td>`).join('')}</tr>`)
    .join('');

  const el = document.getElementById('crzSteps');
  el.innerHTML = `
    <div class="crz-section-title">2. Identificar colunas</div>
    <div class="crz-card">
      <div class="crz-col-row">
        <div class="crz-col-field">
          <label>Coluna: Nome do Produto</label>
          <select id="crzColNome">${colOptions}</select>
        </div>
        <div class="crz-col-field">
          <label>Coluna: Quantidade Vendida</label>
          <select id="crzColQtd">${qtdOptions}</select>
        </div>
      </div>
      <div style="overflow-x:auto;margin-top:8px">
        <table class="crz-preview-table">
          <thead><tr>${headers.map(h => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>${preview}</tbody>
        </table>
      </div>
      <button class="crz-btn" onclick="processCrzColumns()">Confirmar colunas →</button>
    </div>
  `;
}

function processCrzColumns() {
  const ni = parseInt(document.getElementById('crzColNome').value);
  const qi = parseInt(document.getElementById('crzColQtd').value);
  _crzColNome = ni;
  _crzColQtd  = qi;

  const { rows, headerIdx } = _crzData;
  const prods = {};
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const nome = String(rows[i][ni] || '').trim();
    const qtd  = parseFloat(String(rows[i][qi]).replace(',', '.'));
    if (!nome || isNaN(qtd) || qtd <= 0) continue;
    prods[nome] = (prods[nome] || 0) + qtd;
  }
  _crzProds = prods;
  renderCrzStep3();
}

function renderCrzStep3() {
  if (!state.fichasMapping) state.fichasMapping = {};
  const fichas = state.fichas || FICHAS_DEFAULT;
  const fichaOpts = `<option value="">— não mapear —</option>` +
    fichas.map(f => `<option value="${escHtml(f.nome)}">${escHtml(f.nome)}</option>`).join('');

  const rows = Object.entries(_crzProds).sort((a,b) => b[1] - a[1]);
  const rowsHtml = rows.map(([nome, qtd]) => {
    const cur = state.fichasMapping[nome] || '';
    return `<div class="crz-map-row">
      <span class="crz-map-produto" title="${escHtml(nome)}">${escHtml(nome)}</span>
      <span class="crz-map-qtd">${qtd % 1 === 0 ? qtd : qtd.toFixed(1)}×</span>
      <select class="crz-map-select${cur ? ' mapped' : ''}" data-prod="${escHtml(nome)}"
              onchange="onCrzMap(this)">
        ${fichaOpts.replace(`value="${escHtml(cur)}"`, `value="${escHtml(cur)}" selected`)}
      </select>
    </div>`;
  }).join('');

  const el = document.getElementById('crzSteps');
  el.innerHTML = `
    <div class="crz-section-title">3. Mapear produtos → fichas técnicas</div>
    <p class="crz-info">${rows.length} produtos encontrados. Mapeie cada um à ficha técnica correspondente (só precisa fazer uma vez).</p>
    <div class="crz-card">${rowsHtml}</div>
    <button class="crz-btn" onclick="runCrzAnalysis()">Calcular cruzamento →</button>
    <button class="crz-btn-sec" style="margin-left:8px" onclick="renderCrzStep1()">← Voltar</button>
  `;
}

function onCrzMap(sel) {
  const prod = sel.dataset.prod;
  const ficha = sel.value;
  if (!state.fichasMapping) state.fichasMapping = {};
  if (ficha) {
    state.fichasMapping[prod] = ficha;
    sel.classList.add('mapped');
  } else {
    delete state.fichasMapping[prod];
    sel.classList.remove('mapped');
  }
  scheduleSave();
}

function runCrzAnalysis() {
  const fichas   = state.fichas || FICHAS_DEFAULT;
  const mapping  = state.fichasMapping || {};
  const prods    = _crzProds || {};
  const teorico  = {}; // ingr name → { qtd, unit }

  for (const [produto, qtdVendida] of Object.entries(prods)) {
    const fichaNome = mapping[produto];
    if (!fichaNome) continue;
    const ficha = fichas.find(f => f.nome === fichaNome);
    if (!ficha || !ficha.ing) continue;

    // factor = porcao_size / rendimento_total (porcao/rend se definido, senão 1)
    const factor = (ficha.rend > 0 && ficha.porcao > 0)
      ? ficha.porcao / ficha.rend
      : 1;

    for (const ing of ficha.ing) {
      const key = ing.n;
      if (!teorico[key]) teorico[key] = { qtd: 0, unit: ing.u };
      teorico[key].qtd += ing.q * factor * qtdVendida;
    }
  }
  renderCrzResults(teorico);
}

function renderCrzResultsFromState() {
  // Recalcula usando mapeamento salvo e consumo atual da semana
  _crzProds = state.fichasMapping
    ? Object.fromEntries(Object.keys(state.fichasMapping).map(p => [p, 1]))
    : {};
  showToast('Usando mapeamento salvo — sem quantidades vendidas. Carregue a planilha para ver resultados precisos.');
  runCrzAnalysis();
}

function renderCrzResults(teorico) {
  const real = getConsumoSemana(state.semana);
  const fmtQ = (v, u) => v == null ? '—' : `${v % 1 === 0 ? v : v.toFixed(2)} ${u}`;

  const linhas = Object.entries(teorico)
    .map(([nome, t]) => {
      const r        = real[nome];
      const realQtd  = r ? r.consumo : null;
      const diff     = realQtd != null ? realQtd - t.qtd : null;
      const diffPct  = t.qtd > 0 && diff != null ? (diff / t.qtd * 100) : null;
      return { nome, teorico: t.qtd, real: realQtd, diff, diffPct, unit: t.unit };
    })
    .sort((a, b) => {
      if (a.diff == null && b.diff == null) return 0;
      if (a.diff == null) return 1;
      if (b.diff == null) return -1;
      return Math.abs(b.diff) - Math.abs(a.diff);
    });

  const mapeados = Object.values(_crzProds || {}).filter(q => q > 0).length;
  const fichaMap = Object.keys(state.fichasMapping || {}).length;
  const totalTeorico = Object.values(teorico).reduce((s, t) => {
    const u = t.unit?.toLowerCase();
    return u === 'kg' ? s + t.qtd : s;
  }, 0);

  const tableRows = linhas.map(l => {
    const diffCls = l.diff == null ? '' : l.diff > 0.1 * l.teorico ? 'crz-diff-pos' : l.diff < -0.1 * l.teorico ? 'crz-diff-neg' : 'crz-diff-ok';
    const diffStr = l.diff == null ? '—' : (l.diff > 0 ? '+' : '') + fmtQ(l.diff, l.unit);
    const pctStr  = l.diffPct != null ? ` (${l.diffPct > 0 ? '+' : ''}${l.diffPct.toFixed(0)}%)` : '';
    return `<tr>
      <td style="font-weight:600">${escHtml(l.nome)}</td>
      <td>${fmtQ(l.teorico, l.unit)}</td>
      <td>${l.real != null ? fmtQ(l.real, l.unit) : '—'}</td>
      <td class="${diffCls}">${diffStr}${pctStr}</td>
    </tr>`;
  }).join('');

  const el = document.getElementById('crzSteps');
  el.innerHTML = `
    <div class="crz-section-title">4. Resultados — ${getWeekLabel(state.semana)}</div>
    <div class="crz-summary-bar">
      <span class="crz-summary-chip">📊 ${fichaMap} produtos mapeados</span>
      <span class="crz-summary-chip">🧪 ${linhas.length} ingredientes analisados</span>
    </div>
    <p class="crz-info" style="margin-bottom:12px">
      <b>Diferença positiva (+)</b> = real &gt; teórico (possível perda ou sobra mal contada).<br>
      <b>Diferença negativa (−)</b> = real &lt; teórico (sobra em estoque ou ficha desatualizada).
    </p>
    <div style="overflow-x:auto">
      <table class="crz-result-table">
        <thead><tr><th>Ingrediente</th><th>Teórico</th><th>Real (consumo)</th><th>Diferença</th></tr></thead>
        <tbody>${tableRows || '<tr><td colspan="4" style="text-align:center;color:#9ca3af;padding:24px">Sem ingredientes com mapeamento completo.</td></tr>'}</tbody>
      </table>
    </div>
    <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap">
      <button class="crz-btn-sec" onclick="renderCrzStep3()">← Editar mapeamento</button>
      <button class="crz-btn-sec" onclick="renderCrzStep1()">Nova planilha</button>
    </div>
  `;
}

// ── Fichas Técnicas ───────────────────────────────────────────
let fichasCurrentCat = 'all';
let fichasSearchTerm = '';
let fichasEditingId  = null;

function initFichas() {
  if (!state.fichas || state.fichas.length === 0) {
    state.fichas = JSON.parse(JSON.stringify(FICHAS_DEFAULT));
  }
}

function openFichas() {
  const el = document.getElementById('fichasOverlay');
  if (!el) return;
  el.style.display = 'flex';
  fichasCurrentCat = 'all';
  fichasSearchTerm = '';
  fichasEditingId  = null;
  document.querySelectorAll('.fichas-catbtn').forEach(b => b.classList.remove('active'));
  const all = document.querySelector('.fichas-catbtn[data-cat="all"]');
  if (all) all.classList.add('active');
  const si = document.querySelector('.fichas-search');
  if (si) si.value = '';
  showFichasList();
}

function closeFichas() {
  const el = document.getElementById('fichasOverlay');
  if (el) el.style.display = 'none';
}

function filterFichas(cat) {
  fichasCurrentCat = cat;
  document.querySelectorAll('.fichas-catbtn').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`.fichas-catbtn[data-cat="${cat}"]`);
  if (btn) btn.classList.add('active');
  renderFichasList();
}

function searchFichas(term) {
  fichasSearchTerm = term.toLowerCase();
  renderFichasList();
}

function showFichasList() {
  const lv = document.getElementById('fichasListView');
  const ev = document.getElementById('fichasEditView');
  if (lv) lv.style.display = '';
  if (ev) ev.style.display = 'none';
  renderFichasList();
}

function renderFichasList() {
  const el = document.getElementById('fichasList');
  if (!el) return;

  let fichas = state.fichas || [];
  if (fichasCurrentCat !== 'all') fichas = fichas.filter(f => f.cat === fichasCurrentCat);
  if (fichasSearchTerm)           fichas = fichas.filter(f => f.nome.toLowerCase().includes(fichasSearchTerm));

  const catLabel = { base:'Base', prato:'Prato', salada:'Salada', snack:'Snack',
                     cafe:'Café', cafe_manha:'Café Manhã', suco:'Suco' };

  if (!fichas.length) {
    el.innerHTML = '<p class="fichas-empty">Nenhuma ficha encontrada</p>';
    return;
  }

  el.innerHTML = fichas.map(f => `
    <div class="fichas-card" onclick="showFichasEdit('${f.id}')">
      <div class="fichas-card-nome">${escHtml(f.nome)}</div>
      <div class="fichas-card-meta">
        <span class="fichas-cat-badge fichas-cat-${f.cat}">${catLabel[f.cat] || f.cat}</span>
        <span>${f.ing.length} ingredientes${f.rend ? ' · rend. ' + f.rend + 'g' : ''}</span>
      </div>
    </div>`).join('');
}

function showFichasEdit(id) {
  fichasEditingId = id;
  const lv = document.getElementById('fichasListView');
  const ev = document.getElementById('fichasEditView');
  if (lv) lv.style.display = 'none';
  if (ev) ev.style.display = '';
  renderFichasEditForm(id);
}

function getAllInventoryItems() {
  const items = new Set();
  for (const section of SECTIONS) {
    if (section.key === 'RESUMO' || section.key === 'CMV') continue;
    for (const g of section.groups) for (const item of g.items) items.add(item.name);
  }
  return [...items].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function renderFichasEditForm(id) {
  const ficha = (state.fichas || []).find(f => f.id === id);
  const el = document.getElementById('fichasEditContent');
  if (!el || !ficha) return;

  const allItems    = getAllInventoryItems();
  const datalistHtml = allItems.map(i => `<option value="${escHtml(i)}">`).join('');

  const unOpts = ['kg','g','litro','l','ml','un','caixa','mc','cx'].map(u =>
    `<option value="${u}"${ficha.ing[0]?.u === u ? '' : ''}>${u}</option>`).join('');

  const ingRows = ficha.ing.map((ing, idx) => `
    <div class="fichas-ing-row">
      <div class="fichas-ing-order">
        ${idx > 0 ? `<button class="fichas-ord-btn" onclick="moveFichaIng('${id}',${idx},-1)">▲</button>` : '<span></span>'}
        ${idx < ficha.ing.length - 1 ? `<button class="fichas-ord-btn" onclick="moveFichaIng('${id}',${idx},1)">▼</button>` : '<span></span>'}
      </div>
      <input class="fichas-ing-name" list="fichasIngList" value="${escHtml(ing.n)}"
        onchange="updateFichaIng('${id}',${idx},'n',this.value)" placeholder="Ingrediente">
      <input class="fichas-ing-qty" type="number" step="0.0001" value="${ing.q}"
        onchange="updateFichaIng('${id}',${idx},'q',parseFloat(this.value)||0)" placeholder="Qtd">
      <select class="fichas-ing-un" onchange="updateFichaIng('${id}',${idx},'u',this.value)">
        ${['kg','g','litro','l','ml','un','caixa','mc','cx'].map(u =>
          `<option value="${u}"${ing.u===u?' selected':''}>${u}</option>`).join('')}
      </select>
      <button class="fichas-ing-del" onclick="deleteFichaIng('${id}',${idx})">✕</button>
    </div>`).join('');

  const catOptions = [['base','Base'],['prato','Prato'],['salada','Salada'],['snack','Snack'],
    ['cafe','Café'],['cafe_manha','Café Manhã'],['suco','Suco']].map(([v, l]) =>
      `<option value="${v}"${ficha.cat===v?' selected':''}>${l}</option>`).join('');

  el.innerHTML = `
    <datalist id="fichasIngList">${datalistHtml}</datalist>
    <div class="fichas-edit-field">
      <label class="fichas-edit-label">Nome da receita</label>
      <input class="fichas-edit-nome" value="${escHtml(ficha.nome)}"
        onchange="updateFichaField('${id}','nome',this.value)">
    </div>
    <div class="fichas-edit-row2">
      <div class="fichas-edit-field">
        <label class="fichas-edit-label">Categoria</label>
        <select class="fichas-edit-cat" onchange="updateFichaField('${id}','cat',this.value)">${catOptions}</select>
      </div>
      <div class="fichas-edit-field">
        <label class="fichas-edit-label">Rendimento (g)</label>
        <input class="fichas-edit-rend" type="number" value="${ficha.rend || ''}"
          onchange="updateFichaField('${id}','rend',parseInt(this.value)||0)" placeholder="0">
      </div>
    </div>
    <div class="fichas-ing-header">
      <span>Ingredientes</span>
      <button class="fichas-add-ing-btn" onclick="addFichaIng('${id}')">+ Adicionar</button>
    </div>
    <div class="fichas-ing-list">${ingRows}</div>`;
}

function updateFichaField(id, field, value) {
  const ficha = (state.fichas || []).find(f => f.id === id);
  if (!ficha) return;
  ficha[field] = value;
  scheduleSave();
}

function updateFichaIng(id, idx, field, value) {
  const ficha = (state.fichas || []).find(f => f.id === id);
  if (!ficha || !ficha.ing[idx]) return;
  ficha.ing[idx][field] = value;
  scheduleSave();
}

function moveFichaIng(id, idx, dir) {
  const ficha = (state.fichas || []).find(f => f.id === id);
  if (!ficha) return;
  const ni = idx + dir;
  if (ni < 0 || ni >= ficha.ing.length) return;
  [ficha.ing[idx], ficha.ing[ni]] = [ficha.ing[ni], ficha.ing[idx]];
  scheduleSave();
  renderFichasEditForm(id);
}

function deleteFichaIng(id, idx) {
  const ficha = (state.fichas || []).find(f => f.id === id);
  if (!ficha) return;
  ficha.ing.splice(idx, 1);
  scheduleSave();
  renderFichasEditForm(id);
}

function addFichaIng(id) {
  const ficha = (state.fichas || []).find(f => f.id === id);
  if (!ficha) return;
  ficha.ing.push({ n: '', q: 0, u: 'kg' });
  scheduleSave();
  renderFichasEditForm(id);
  setTimeout(() => {
    const rows = document.querySelectorAll('.fichas-ing-name');
    if (rows.length) rows[rows.length - 1].focus();
  }, 50);
}

function newFicha() {
  if (!state.fichas) state.fichas = [];
  const id = 'ficha_' + Date.now().toString(36);
  state.fichas.push({ id, nome: 'Nova Ficha', cat: 'prato', rend: 0, porcao: 0, ing: [] });
  scheduleSave();
  showFichasEdit(id);
}

function deleteFichaById(id) {
  if (!id || !confirm('Excluir esta ficha técnica?')) return;
  state.fichas = (state.fichas || []).filter(f => f.id !== id);
  scheduleSave();
  showFichasList();
}

// ── DRE Franqueado ────────────────────────────────────────────
function getDREMesLabel(mesKey) {
  const [yr, mo] = mesKey.split('-');
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `${meses[parseInt(mo)-1]} ${yr}`;
}

function prevDREMes() {
  const [yr, mo] = dreMesKey.split('-').map(Number);
  const d = new Date(yr, mo - 2, 1);
  dreMesKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  renderDRE();
}

function nextDREMes() {
  const [yr, mo] = dreMesKey.split('-').map(Number);
  const d = new Date(yr, mo, 1);
  dreMesKey = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  renderDRE();
}

function getDREState(mesKey) {
  if (!state.dre) state.dre = {};
  if (!state.dre[mesKey]) state.dre[mesKey] = {
    impostos_pct: 0,
    mao_obra_propria: 0,
    mao_obra_terceiros: 0,
    despesas: {
      administrativa: 0,
      marketing: 0,
      informatica: 0,
      manutencao: 0,
      fin_tarifas: 0,
      fin_juros: 0
    }
  };
  return state.dre[mesKey];
}

function onDREChange(field, subfield, rawVal) {
  const d = getDREState(dreMesKey);
  const val = parseFloat(rawVal) || 0;
  if (subfield) {
    if (!d[field]) d[field] = {};
    d[field][subfield] = val;
  } else {
    d[field] = val;
  }
  scheduleSave();
  renderDRE();
}

function renderDRE() {
  const el = document.getElementById('dreContent');
  if (!el) return;

  const d = getDREState(dreMesKey);

  // Faturamento real: campo manual do fechamento do mês
  const faturamento = d.faturamento_real || 0;

  // CMV: filtra por data real da nota (DD/MM/YYYY) dentro do mês
  const cmvByLinha = {};
  getNotasMes(dreMesKey).forEach(n => {
    if (n.linhas?.length) {
      n.linhas.forEach(l => { cmvByLinha[l.linha] = (cmvByLinha[l.linha] || 0) + (l.valor || 0); });
    } else {
      const ln = n.linha || 'Outros';
      cmvByLinha[ln] = (cmvByLinha[ln] || 0) + (n.valor || 0);
    }
  });

  const totalCMV = Object.values(cmvByLinha).reduce((s, v) => s + v, 0);
  const cmvPctFat = faturamento > 0 ? totalCMV / faturamento * 100 : null;

  const impostosR = d.impostos_valor || 0;
  const receitaLiq = faturamento - impostosR;
  const maoObra = (d.mao_obra_propria || 0) + (d.mao_obra_terceiros || 0);
  const maoObraPct = faturamento > 0 ? maoObra / faturamento * 100 : null;

  const desp = d.despesas || {};
  const totalAdm = ['adm_prolabore','adm_aluguel','adm_condominio','adm_luz','adm_agua','adm_internet','adm_telefone']
    .reduce((s, k) => s + (desp[k] || 0), 0);
  const totalDesp = Object.values(desp).reduce((s, v) => s + v, 0);
  const margContrib = receitaLiq - maoObra - totalCMV;
  const margPct = faturamento > 0 ? margContrib / faturamento * 100 : null;
  const ebit = margContrib - totalDesp;
  const ebitPct = faturamento > 0 ? ebit / faturamento * 100 : null;

  const R = (v) => v ? 'R$ ' + fmt(v) : '—';
  const P = (v) => v !== null ? v.toFixed(1) + '%' : '—';
  const colorPct = (v, inv) => {
    if (v === null) return '#9ca3af';
    if (inv) return v > 0 ? '#22c55e' : '#ef4444';
    return v < 10 ? '#22c55e' : v < 20 ? '#f59e0b' : '#ef4444';
  };

  // Mostra todas as linhas configuradas (com valor ou zeradas)
  const todasLinhas = linhasConfig.linhas || DEFAULT_LINHAS;
  const linhasRows = todasLinhas.map(ln => {
    const v = cmvByLinha[ln] || 0;
    const pct = faturamento > 0 && v > 0 ? v / faturamento * 100 : null;
    return `<div class="dre-row dre-row-sub">
      <span class="dre-label" style="${v === 0 ? 'color:#9ca3af' : ''}">${escHtml(ln)}</span>
      <span class="dre-pct" style="color:#9ca3af">${pct !== null ? pct.toFixed(1)+'%' : ''}</span>
      <span class="dre-val" style="${v === 0 ? 'color:#d1d5db' : ''}">${v > 0 ? R(v) : '—'}</span>
    </div>`;
  }).join('');

  el.innerHTML = `
    <div class="dre-container">
      <!-- Navegação de mês -->
      <div class="dre-month-nav">
        <button class="dre-nav-btn" onclick="prevDREMes()">‹</button>
        <span class="dre-month-label">${getDREMesLabel(dreMesKey)}</span>
        <button class="dre-nav-btn" onclick="nextDREMes()">›</button>
      </div>

      <div class="dre-card">
        <!-- FATURAMENTO REAL -->
        <div class="dre-row dre-row-main">
          <span class="dre-label">Faturamento Bruto</span>
          <span class="dre-pct" style="color:#9ca3af">100%</span>
          <span class="dre-val dre-val-fat">${faturamento > 0 ? R(faturamento) : '—'}</span>
        </div>
        <div class="dre-row dre-row-sub dre-row-input">
          <span class="dre-label" style="color:#6b7280;font-size:12px">Extrato (fechamento do mês)</span>
          <span class="dre-pct"></span>
          <input class="dre-val-input" type="number" min="0" step="100"
            value="${d.faturamento_real || ''}" placeholder="0,00"
            oninput="onDREChange('faturamento_real',null,this.value)">
        </div>

        <!-- IMPOSTOS -->
        <div class="dre-row dre-row-sub dre-row-input">
          <span class="dre-label">(-) Impostos</span>
          <span class="dre-pct" style="color:#9ca3af">${faturamento > 0 && impostosR > 0 ? (impostosR/faturamento*100).toFixed(1)+'%' : ''}</span>
          <input class="dre-val-input" type="number" min="0" step="100"
            value="${d.impostos_valor || ''}" placeholder="0,00"
            oninput="onDREChange('impostos_valor',null,this.value)">
        </div>

        <!-- RECEITA LÍQUIDA -->
        <div class="dre-row dre-row-total">
          <span class="dre-label">(=) Receita Líquida</span>
          <span class="dre-pct"></span>
          <span class="dre-val">${R(receitaLiq)}</span>
        </div>

        <div class="dre-divider"></div>

        <!-- MÃO DE OBRA -->
        <div class="dre-row dre-row-main">
          <span class="dre-label">(-) Mão de Obra</span>
          <span class="dre-pct" style="color:${colorPct(maoObraPct, false)}">${P(maoObraPct)}</span>
          <span class="dre-val" style="color:#ef4444">${maoObra > 0 ? '− R$ '+fmt(maoObra) : '—'}</span>
        </div>
        <div class="dre-row dre-row-sub dre-row-input">
          <span class="dre-label">Própria (CLT + encargos)</span>
          <span class="dre-pct"></span>
          <input class="dre-val-input" type="number" min="0" step="100"
            value="${d.mao_obra_propria || ''}" placeholder="0,00"
            oninput="onDREChange('mao_obra_propria',null,this.value)">
        </div>
        <div class="dre-row dre-row-sub dre-row-input">
          <span class="dre-label">Terceirizada</span>
          <span class="dre-pct"></span>
          <input class="dre-val-input" type="number" min="0" step="100"
            value="${d.mao_obra_terceiros || ''}" placeholder="0,00"
            oninput="onDREChange('mao_obra_terceiros',null,this.value)">
        </div>

        <div class="dre-divider"></div>

        <!-- CMV -->
        <div class="dre-row dre-row-main">
          <span class="dre-label">(-) CMV</span>
          <span class="dre-pct" style="color:${colorPct(cmvPctFat, false)}">${P(cmvPctFat)}</span>
          <span class="dre-val" style="color:#ef4444">${totalCMV > 0 ? '− R$ '+fmt(totalCMV) : '—'}</span>
        </div>
        ${linhasRows || `<div class="dre-row dre-row-sub"><span class="dre-label" style="color:#9ca3af">Sem notas neste mês</span><span class="dre-pct"></span><span class="dre-val">—</span></div>`}

        <!-- MARGEM DE CONTRIBUIÇÃO -->
        <div class="dre-row dre-row-total">
          <span class="dre-label">(=) Margem de Contribuição</span>
          <span class="dre-pct" style="color:${colorPct(margPct, true)}">${P(margPct)}</span>
          <span class="dre-val" style="color:${margContrib >= 0 ? '#22c55e' : '#ef4444'}">${R(margContrib)}</span>
        </div>

        <div class="dre-divider"></div>

        <!-- DESPESAS OPERACIONAIS -->
        <div class="dre-row dre-row-main">
          <span class="dre-label">(-) Despesas Operacionais</span>
          <span class="dre-pct" style="color:#9ca3af">${faturamento > 0 ? (totalDesp/faturamento*100).toFixed(1)+'%' : '—'}</span>
          <span class="dre-val" style="color:#ef4444">${totalDesp > 0 ? '− R$ '+fmt(totalDesp) : '—'}</span>
        </div>

        <!-- Administrativa (subtotal auto) -->
        <div class="dre-row dre-row-sub dre-row-group-hdr">
          <span class="dre-label dre-label-group">Administrativa</span>
          <span class="dre-pct" style="color:#9ca3af">${faturamento > 0 && totalAdm > 0 ? (totalAdm/faturamento*100).toFixed(1)+'%' : ''}</span>
          <span class="dre-val dre-val-group">${totalAdm > 0 ? 'R$ '+fmt(totalAdm) : '—'}</span>
        </div>
        ${[
          ['adm_prolabore',  'Pró-labore'],
          ['adm_aluguel',    'Aluguel'],
          ['adm_condominio', 'Condomínio'],
          ['adm_luz',        'Luz'],
          ['adm_agua',       'Água'],
          ['adm_internet',   'Internet'],
          ['adm_telefone',   'Telefone'],
        ].map(([key, label]) => `
          <div class="dre-row dre-row-sub2 dre-row-input">
            <span class="dre-label dre-label-sub2">${label}</span>
            <span class="dre-pct"></span>
            <input class="dre-val-input" type="number" min="0" step="100"
              value="${desp[key] || ''}" placeholder="0,00"
              oninput="onDREChange('despesas','${key}',this.value)">
          </div>`).join('')}

        <!-- Royalties -->
        <div class="dre-row dre-row-sub dre-row-input">
          <span class="dre-label">Royalties</span>
          <span class="dre-pct" style="color:#9ca3af">${faturamento > 0 && desp.royalties > 0 ? (desp.royalties/faturamento*100).toFixed(1)+'%' : ''}</span>
          <input class="dre-val-input" type="number" min="0" step="100"
            value="${desp.royalties || ''}" placeholder="0,00"
            oninput="onDREChange('despesas','royalties',this.value)">
        </div>

        ${[
          ['marketing',   'Marketing'],
          ['informatica', 'Informática'],
          ['manutencao',  'Manutenção'],
          ['fin_tarifas', 'Financeiro – Tarifas'],
          ['fin_juros',   'Financeiro – Juros'],
        ].map(([key, label]) => `
          <div class="dre-row dre-row-sub dre-row-input">
            <span class="dre-label">${label}</span>
            <span class="dre-pct"></span>
            <input class="dre-val-input" type="number" min="0" step="100"
              value="${desp[key] || ''}" placeholder="0,00"
              oninput="onDREChange('despesas','${key}',this.value)">
          </div>`).join('')}

        <!-- EBIT -->
        <div class="dre-row dre-row-total dre-row-ebit">
          <span class="dre-label">(=) Resultado (EBIT)</span>
          <span class="dre-pct" style="color:${colorPct(ebitPct, true)}">${P(ebitPct)}</span>
          <span class="dre-val" style="color:${ebit >= 0 ? '#22c55e' : '#ef4444'}">${R(ebit)}</span>
        </div>
      </div>

      <p class="dre-footer-hint">Faturamento e CMV puxados automaticamente das semanas do mês. Demais valores inseridos manualmente.</p>
    </div>
  `;
}

// ── Start ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);

// Garante sync imediato ao sair da página (fecha aba, navega p/ outra tela, etc.)
function flushPendingSync() {
  if (!cloudSyncTimer) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = null;
  if (!SUPABASE_CONFIGURED) return;
  // keepalive: true garante que o fetch completa mesmo com a aba fechando
  fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
    method: 'POST',
    headers: { ...supabaseHeaders(), 'Prefer': 'resolution=merge-duplicates' },
    body: JSON.stringify({ chave: CLOUD_DADOS, estado: state, atualizado_em: new Date().toISOString() }),
    keepalive: true
  }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPendingSync(); });
window.addEventListener('pagehide', flushPendingSync);

// ── Boletos ────────────────────────────────────────────────────
let _boletoNotaId     = null;
let _boletoWeekKey    = null;
let _boletosPendentes = [];

function showBoletoPrompt(notaId, weekKey) {
  _boletoNotaId     = notaId;
  _boletoWeekKey    = weekKey;
  _boletosPendentes = [];
  const el = document.getElementById('invBoletoPromptOverlay');
  if (el) el.style.display = 'flex';
}

function closeBoletoPrompt() {
  const el = document.getElementById('invBoletoPromptOverlay');
  if (el) el.style.display = 'none';
}

function openBoletoCapture() {
  closeBoletoPrompt();
  const el = document.getElementById('invBoletoOverlay');
  if (el) {
    el.style.display = 'flex';
    renderBoletoMainScreen();
  }
}

function closeBoletoOverlay() {
  const el = document.getElementById('invBoletoOverlay');
  if (el) el.style.display = 'none';
  _boletosPendentes = [];
}

function openBoletoCamera()  { document.getElementById('boletoCamera')?.click(); }
function openBoletoGaleria() { document.getElementById('boletoGaleria')?.click(); }

async function handleBoletoPhoto(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  input.value = '';
  renderBoletoLoading();
  const el = document.getElementById('invBoletoOverlay');
  if (el) el.style.display = 'flex';
  try {
    const base64 = await fileToBase64(file);
    const data   = await callGeminiBoleto(base64, 'image/jpeg');
    renderBoletoForm(data);
  } catch(e) {
    renderBoletoError(e?.message || String(e));
  }
}

async function callGeminiBoleto(base64Data, mimeType, attempt = 1) {
  const MAX_ATTEMPTS = 5;
  const prompt = `Você está lendo um boleto bancário brasileiro. Extraia e retorne APENAS um JSON válido (sem markdown, sem texto):
{
  "valor": 0.00,
  "vencimento": "DD/MM/YYYY",
  "linha_digitavel": "linha digitável completa (todos os dígitos)",
  "beneficiario": "nome do favorecido"
}
Se não conseguir ler algum campo, use null. Retorne APENAS o JSON.`;

  const key = getGeminiKey();
  const reqBody = JSON.stringify({
    contents: [{ parts: [
      { inline_data: { mime_type: mimeType, data: base64Data } },
      { text: prompt }
    ]}],
    generationConfig: { temperature: 0.05 }
  });

  const MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-1.5-flash'];
  const ROOT   = 'https://generativelanguage.googleapis.com/v1/models/';
  let resp;
  for (const model of MODELS) {
    resp = await fetch(`${ROOT}${model}:generateContent`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: reqBody });
    if (resp.status !== 404) break;
  }
  if (!resp.ok) {
    if (attempt < MAX_ATTEMPTS && (resp.status === 429 || resp.status === 503)) {
      const delay = resp.status === 429 ? 60000 : 3000 * attempt;
      await new Promise(r => setTimeout(r, delay));
      return callGeminiBoleto(base64Data, mimeType, attempt + 1);
    }
    throw new Error('Gemini ' + resp.status);
  }
  const data  = await resp.json();
  const text  = (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  const clean = text.replace(/^```json\n?/, '').replace(/^```\n?/, '').replace(/```$/, '').trim();
  return JSON.parse(clean);
}

function _getNotaForBoleto() {
  return (getCMVData(_boletoWeekKey).notas || []).find(n => n.id === _boletoNotaId);
}

function renderBoletoLoading() {
  const c = document.getElementById('boletoOverlayContent');
  if (c) c.innerHTML = `
    <div style="text-align:center;padding:48px 0">
      <div class="nf-spinner"></div>
      <p style="margin-top:14px;color:#6b7280;font-size:13px">Lendo boleto com IA...</p>
    </div>`;
}

function renderBoletoError(msg) {
  const c = document.getElementById('boletoOverlayContent');
  if (c) c.innerHTML = `
    <div style="text-align:center;padding:24px">
      <p style="color:#dc2626;margin-bottom:16px">Erro ao ler boleto: ${escHtml(msg.slice(0,120))}</p>
      <button class="inv-modal-btn" onclick="renderBoletoMainScreen()">← Voltar</button>
    </div>`;
}

function renderBoletoMainScreen() {
  const nota = _getNotaForBoleto();
  const title = nota ? `Boleto — ${nota.fornecedor}` : 'Lançar Boleto';
  const el = document.getElementById('boletoOverlayTitle');
  if (el) el.textContent = title;

  const saved = _boletosPendentes;
  const savedHtml = saved.length ? `
    <div style="margin-bottom:16px">
      <div style="font-size:11px;font-weight:700;color:#6b7280;letter-spacing:.5px;margin-bottom:6px">ADICIONADOS (${saved.length})</div>
      ${saved.map((b, i) => `
        <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:#f0fdf4;border-radius:8px;margin-bottom:6px;border:1px solid #bbf7d0">
          <div style="flex:1">
            <div style="font-weight:600;font-size:14px">R$ ${fmt(b.valor)}</div>
            <div style="font-size:12px;color:#6b7280">Venc. ${b.vencimento || '—'}</div>
          </div>
          <button onclick="removeBoletoP(${i})" style="background:none;border:none;font-size:18px;cursor:pointer;color:#dc2626;padding:0 4px">✕</button>
        </div>`).join('')}
    </div>` : '';

  const c = document.getElementById('boletoOverlayContent');
  if (!c) return;
  c.innerHTML = `
    ${savedHtml}
    <div style="display:flex;flex-direction:column;gap:10px">
      <button class="boleto-btn" onclick="openBoletoCamera()">📷 Câmera</button>
      <button class="boleto-btn" onclick="openBoletoGaleria()">🖼️ Galeria</button>
      <button class="boleto-btn boleto-btn-primary" onclick="renderBoletoForm(null)">📝 Digitar manualmente</button>
    </div>
    ${saved.length ? `<button class="inv-modal-btn" onclick="concludeBoletos()" style="margin-top:20px">✓ Concluir (${saved.length} boleto${saved.length > 1 ? 's' : ''})</button>` : ''}
  `;
}

function removeBoletoP(idx) {
  _boletosPendentes.splice(idx, 1);
  renderBoletoMainScreen();
}

function renderBoletoForm(data) {
  const vencInput = (() => {
    if (!data?.vencimento) return '';
    const p = data.vencimento.split('/');
    return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : '';
  })();
  const c = document.getElementById('boletoOverlayContent');
  if (!c) return;
  c.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px">
      <h3 style="margin:0;font-size:15px">Dados do Boleto</h3>
      <div class="nota-field">
        <label>Valor (R$)</label>
        <input type="number" inputmode="decimal" id="boletoValorInput" value="${data?.valor || ''}" placeholder="0,00">
      </div>
      <div class="nota-field">
        <label>Vencimento</label>
        <input type="date" id="boletoVencInput" value="${vencInput}">
      </div>
      <div class="nota-field">
        <label>Linha Digitável</label>
        <textarea id="boletoLinhaInput" rows="3" placeholder="Todos os dígitos do código de barras" style="width:100%;box-sizing:border-box;resize:none;font-family:monospace;font-size:12px;padding:8px;border:1.5px solid #e5e7eb;border-radius:8px">${escHtml(data?.linha_digitavel || '')}</textarea>
      </div>
      ${data?.beneficiario ? `<div style="font-size:12px;color:#6b7280">Beneficiário lido: ${escHtml(data.beneficiario)}</div>` : ''}
      <button class="inv-modal-btn" onclick="confirmBoletoForm()">+ Adicionar este boleto</button>
      <button class="inv-modal-cancel" onclick="renderBoletoMainScreen()">← Voltar</button>
    </div>`;
  setTimeout(() => document.getElementById('boletoValorInput')?.focus(), 80);
}

function confirmBoletoForm() {
  const valor = parseFloat(document.getElementById('boletoValorInput')?.value);
  const vencRaw = document.getElementById('boletoVencInput')?.value;
  const linha   = document.getElementById('boletoLinhaInput')?.value.trim() || '';
  const valEl   = document.getElementById('boletoValorInput');
  if (isNaN(valor) || valor <= 0) { if (valEl) { valEl.classList.add('error'); setTimeout(()=>valEl.classList.remove('error'),500); } return; }
  const vencimento = vencRaw ? new Date(vencRaw).toLocaleDateString('pt-BR') : '';
  _boletosPendentes.push({ id: Date.now().toString(36), valor, vencimento, linha_digitavel: linha });
  renderBoletoMainScreen();
}

function concludeBoletos() {
  if (!_boletosPendentes.length) { closeBoletoOverlay(); return; }
  const d    = getCMVData(_boletoWeekKey);
  const nota = (d.notas || []).find(n => n.id === _boletoNotaId);
  if (nota) {
    if (!nota.boletos) nota.boletos = [];
    nota.boletos.push(..._boletosPendentes);
  }
  doSaveNow();
  closeBoletoOverlay();
  renderCMVPanel();
  renderNotasPanel();
  showToast(`${_boletosPendentes.length} boleto${_boletosPendentes.length > 1 ? 's' : ''} salvo${_boletosPendentes.length > 1 ? 's' : ''} ✓`);
}

// ── Fluxo de Caixa — Calendário ───────────────────────────────
let _fluxoMes = null; // {year, month} — null = mês atual

function _fluxoByDate() {
  const map = {};
  Object.values(state.cmv || {}).forEach(wd => {
    (wd?.notas || []).forEach(n => {
      (n.boletos || []).forEach(b => {
        if (!b.vencimento) return;
        (map[b.vencimento] = map[b.vencimento] || []).push({ ...b, fornecedor: n.fornecedor });
      });
    });
  });
  return map;
}

function buildFluxoCaixaHtml() {
  const today = new Date(); today.setHours(0,0,0,0);
  if (!_fluxoMes) _fluxoMes = { year: today.getFullYear(), month: today.getMonth() };
  const { year, month } = _fluxoMes;

  const byDate = _fluxoByDate();
  const allBols = Object.values(byDate).flat();

  if (!allBols.length) return `<p style="color:#9ca3af;text-align:center;padding:32px 0;font-size:13px">Nenhum boleto lançado ainda.<br>Após salvar uma NF, aperte <strong>+ boleto</strong>.</p>`;

  const parseD = s => { const p = s.split('/'); return p.length===3 ? new Date(+p[2],+p[1]-1,+p[0]) : null; };
  const dayKey  = d  => `${String(d).padStart(2,'0')}/${String(month+1).padStart(2,'0')}/${year}`;

  // KPI: total a vencer (hoje em diante, todos os meses)
  const totalFuturo = allBols.filter(b => { const d=parseD(b.vencimento); return d && d>=today; })
                              .reduce((s,b) => s+(b.valor||0), 0);

  // Total do mês exibido
  const lastDay   = new Date(year, month+1, 0).getDate();
  let monthTotal  = 0;
  for (let d=1; d<=lastDay; d++) { const k=dayKey(d); monthTotal += (byDate[k]||[]).reduce((s,b)=>s+(b.valor||0),0); }

  // Montar semanas (Seg=0 … Dom=6)
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const weeks = [];
  let wk = new Array(7).fill(null), d = 1;
  for (let col = firstDow; col < 7 && d <= lastDay; col++) wk[col] = d++;
  weeks.push([...wk]);
  while (d <= lastDay) {
    wk = new Array(7).fill(null);
    for (let col = 0; col < 7 && d <= lastDay; col++) wk[col] = d++;
    weeks.push([...wk]);
  }

  const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const DIAS  = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];

  const fmtShort = v => v >= 1000 ? (v/1000).toFixed(1)+'k' : String(Math.round(v));

  const weeksHtml = weeks.map(wk => {
    const wkTotal = wk.reduce((s, d) => d ? s+(byDate[dayKey(d)]||[]).reduce((ss,b)=>ss+(b.valor||0),0) : s, 0);
    const cells   = wk.map(d => {
      if (!d) return `<td></td>`;
      const k    = dayKey(d);
      const bols = byDate[k] || [];
      const dt   = new Date(year, month, d);
      const past = dt < today, isTd = dt.getTime()===today.getTime(), hasBol = bols.length>0;
      const tot  = bols.reduce((s,b)=>s+(b.valor||0),0);

      let numC='#374151', bg='transparent', valC='#374151', cur='default';
      if (past)       { numC='#d1d5db'; if(hasBol){bg='#f3f4f6';valC='#9ca3af';cur='pointer';} }
      else if(isTd)   { numC='#fff';    if(hasBol){bg='#E87820';valC='#fff';    cur='pointer';} else{bg='#E87820';} }
      else if(hasBol) { numC='#1d4ed8'; bg='#eff6ff'; valC='#1d4ed8'; cur='pointer'; }

      return `<td style="padding:2px 1px;text-align:center">
        <div onclick="${hasBol?`openFluxoDia('${k}')`:''}"
             style="background:${bg};border-radius:8px;padding:3px 1px;cursor:${cur};min-height:50px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px">
          <span style="font-size:12px;font-weight:${isTd?700:400};color:${numC}">${d}</span>
          ${hasBol ? `<span style="font-size:9px;font-weight:700;color:${valC};line-height:1.2">R$${fmtShort(tot)}</span>
                      <span style="font-size:8px;color:${valC};opacity:.8">${bols.length}bol</span>` : ''}
        </div>
      </td>`;
    }).join('');

    const wkCol = wkTotal>0
      ? `<td style="padding:2px 0 2px 6px;vertical-align:middle;border-left:1px solid #e5e7eb;white-space:nowrap">
           <span style="font-size:10px;font-weight:700;color:#6b7280">R$${fmtShort(wkTotal)}</span>
         </td>`
      : `<td style="border-left:1px solid #e5e7eb"></td>`;
    return `<tr>${cells}${wkCol}</tr>`;
  }).join('');

  return `
    <div style="display:flex;gap:10px;margin-bottom:14px">
      <div style="flex:1;background:#fff7ed;border-radius:10px;padding:10px 12px;border:1px solid #fed7aa">
        <div style="font-size:10px;color:#9a3412;font-weight:700;letter-spacing:.4px;margin-bottom:2px">A VENCER</div>
        <div style="font-size:18px;font-weight:800;color:#E87820">R$ ${fmt(totalFuturo)}</div>
      </div>
      <div style="flex:1;background:#f9fafb;border-radius:10px;padding:10px 12px;border:1px solid #e5e7eb">
        <div style="font-size:10px;color:#6b7280;font-weight:700;letter-spacing:.4px;margin-bottom:2px">${MESES[month].toUpperCase()}</div>
        <div style="font-size:18px;font-weight:800">${monthTotal>0?'R$ '+fmt(monthTotal):'—'}</div>
      </div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <button onclick="fluxoNavMes(-1)" style="background:none;border:1px solid #e5e7eb;border-radius:8px;padding:5px 14px;cursor:pointer;font-size:18px;line-height:1">‹</button>
      <span style="font-weight:700;font-size:15px">${MESES[month]} ${year}</span>
      <button onclick="fluxoNavMes(1)"  style="background:none;border:1px solid #e5e7eb;border-radius:8px;padding:5px 14px;cursor:pointer;font-size:18px;line-height:1">›</button>
    </div>

    <table style="width:100%;border-collapse:collapse;table-layout:fixed">
      <thead><tr>
        ${DIAS.map(d=>`<th style="text-align:center;font-size:10px;font-weight:700;color:#9ca3af;padding:0 0 6px;letter-spacing:.3px">${d}</th>`).join('')}
        <th style="width:40px;border-left:1px solid #e5e7eb"></th>
      </tr></thead>
      <tbody>${weeksHtml}</tbody>
    </table>

    <div id="fluxoDiaDetail" style="display:none;margin-top:14px;border-top:2px solid #e5e7eb;padding-top:12px"></div>`;
}

function fluxoNavMes(delta) {
  if (!_fluxoMes) { const t=new Date(); _fluxoMes={year:t.getFullYear(),month:t.getMonth()}; }
  _fluxoMes.month += delta;
  if (_fluxoMes.month > 11) { _fluxoMes.month=0; _fluxoMes.year++; }
  if (_fluxoMes.month < 0)  { _fluxoMes.month=11; _fluxoMes.year--; }
  const f = document.getElementById('notasTabFluxo');
  if (f) f.innerHTML = buildFluxoCaixaHtml();
}

function openFluxoDia(dateKey) {
  const byDate = _fluxoByDate();
  const bols   = byDate[dateKey] || [];
  const el     = document.getElementById('fluxoDiaDetail');
  if (!el || !bols.length) return;

  const total = bols.reduce((s,b)=>s+(b.valor||0), 0);
  el.style.display = 'block';
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <span style="font-weight:700;font-size:14px">📅 ${dateKey}</span>
      <span style="font-weight:700;font-size:14px;color:#E87820">R$ ${fmt(total)}</span>
    </div>
    ${bols.map(b=>`
      <div style="background:#f9fafb;border-radius:8px;padding:10px 12px;margin-bottom:8px;border:1px solid #e5e7eb">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <span style="font-weight:600;font-size:13px">${escHtml(b.fornecedor)}</span>
          <span style="font-weight:700">R$ ${fmt(b.valor)}</span>
        </div>
        ${b.linha_digitavel
          ? `<div style="font-family:monospace;font-size:10px;color:#6b7280;word-break:break-all;padding:4px 6px;background:#fff;border-radius:4px;margin-bottom:6px;border:1px solid #e5e7eb">${escHtml(b.linha_digitavel)}</div>
             <button onclick="copyLinha(this,'${b.linha_digitavel.replace(/'/g,"\\'")}')">📋 Copiar linha</button>`
          : '<span style="font-size:11px;color:#9ca3af">Sem linha digitável</span>'}
      </div>`).join('')}
    <button onclick="document.getElementById('fluxoDiaDetail').style.display='none'"
            style="font-size:12px;color:#9ca3af;background:none;border:none;cursor:pointer;padding:4px 0">✕ Fechar</button>`;
  el.scrollIntoView({ behavior:'smooth', block:'nearest' });
}

function copyLinha(btn, text) {
  navigator.clipboard.writeText(text).then(() => {
    const prev = btn.textContent;
    btn.textContent = '✓ Copiado!';
    btn.style.color = '#16a34a';
    setTimeout(() => { btn.textContent = prev; btn.style.color = ''; }, 1800);
  }).catch(() => showToast('Copie manualmente: ' + text.slice(0, 40) + '...'));
}

// ═══════════════════════════════════════════════════════════════
// ── MÓDULO ETIQUETAS (Suflex) — teste isolado, só Batel ──────────
// Etiquetagem de matéria-prima aberta e itens produzidos, com
// validade calculada pela tabela CVS/RDC, impressão via impressora
// térmica USB (Elgin L42DT, ZPL) e fila de pedidos no Supabase.
// ═══════════════════════════════════════════════════════════════

const ETQ_CLOUD_CATEGORIAS = 'etiquetas_categorias';                 // compartilhado entre unidades
const ETQ_CLOUD_CATALOGO   = 'etiquetas_catalogo_' + UNIT_ID;
const ETQ_CLOUD_PEDIDOS    = 'etiquetas_pedidos_' + UNIT_ID;
// Pedidos impressos já vencidos há mais de 2 dias (e cancelados) saem da fila e vão pro histórico.
// A fila é baixada a cada poucos segundos pela estação/ponte — mantê-la pequena evita estourar o tráfego do Supabase.
const ETQ_CLOUD_HISTORICO  = 'etiquetas_historico_' + UNIT_ID;
const ETQ_ARQUIVAR_APOS_DIAS = 2;
const ETQ_CLOUD_PRINTER      = 'etiquetas_printer_' + UNIT_ID;       // { pareado: true } — flag informativo
const ETQ_CLOUD_DESPERDICIO  = 'etiquetas_desperdicio_' + UNIT_ID;
const ETQ_CLOUD_COLABS       = 'etiquetas_colaboradores_' + UNIT_ID;

const ETQ_MOTIVOS_DESPERDICIO = [
  { id: 'vencido',      nome: 'Venceu / vencido' },
  { id: 'erro_producao', nome: 'Erro de produção' },
  { id: 'erro_pedido',   nome: 'Erro de pedido' },
  { id: 'queda_contaminacao', nome: 'Caiu / contaminação' },
  { id: 'outro',         nome: 'Outro' },
];

let etqState = {
  categorias:   [],
  catalogo:     [],
  pedidos:      [],
  desperdicios: [],
  colabs:       [],
  loaded:       false,
  loading:      false,
};
let etqSearchTerm = '';
let etqGrupoFiltro = null;
let etqUsbDevice  = null;
let etqPollTimer  = null;

// ═══ Responsáveis, modo de etiquetagem (lote / uma por vez) e aviso diário ═══
// PIN LOJA é compartilhado: o responsável é escolhido numa lista de nomes salvos, não digitado toda hora.

// Hoje no fuso local (toISOString usa UTC e vira "amanhã" depois das 21h no Brasil)
function etqIsoLocal(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const ETQ_RESPONSAVEIS_PADRAO = ['Geovane', 'Suza', 'Kimberly', 'Luiz', 'Sandra', 'Eduardo',
                                 'Shayron', 'Luana', 'Bruna', 'Willian', 'Ana', 'Lore'];

// Lote em andamento (fica na sessão do navegador: se recarregar a página, não perde)
let etqLote = (() => { try { return JSON.parse(sessionStorage.getItem('etq_lote') || 'null'); } catch (e) { return null; } })() || { resp: null, itens: [] };
function etqSalvarLoteSessao() { try { sessionStorage.setItem('etq_lote', JSON.stringify(etqLote)); } catch (e) {} }
function etqModo() { return sessionStorage.getItem('etq_modo'); } // 'lote' | 'individual' | null

async function etqUpdateColabs(mutate) {
  const fresh = await etqFetchKV(ETQ_CLOUD_COLABS);
  const lista = (fresh && fresh.itens) ? fresh.itens : etqState.colabs;
  mutate(lista);
  lista.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  etqState.colabs = lista;
  await etqSaveKV(ETQ_CLOUD_COLABS, lista);
}

// Caixa de escolha do responsável (botões com os nomes salvos + campo pra incluir um novo)
function etqRespBoxHtml() {
  return `<div id="etqRespBox"></div>`;
}
function etqRenderRespBox(selecionado) {
  const box = document.getElementById('etqRespBox');
  if (!box) return;
  window._etqResp = selecionado || null;
  box.innerHTML = `
    <div class="etq-resp-box">
      ${etqState.colabs.map(n => `<button type="button" class="etq-chip${n === selecionado ? ' etq-chip-active' : ''}" data-n="${escHtml(n)}" onclick="etqPickResp(this)">${escHtml(n)}</button>`).join('')}
    </div>
    <div style="display:flex;gap:6px;margin-top:6px">
      <input id="etqRespNovo" type="text" placeholder="Outro nome..." autocomplete="off" style="flex:1;padding:8px 10px;border:1.5px solid #e5e7eb;border-radius:8px;font-family:inherit;font-size:14px"
             onkeydown="if(event.key==='Enter'){etqAddRespInline();}">
      <button type="button" class="etq-reprint-btn" onclick="etqAddRespInline()" title="Salvar este nome">+</button>
    </div>`;
  etqAtualizarBotoesResp();
}
function etqPickResp(btn) {
  window._etqResp = btn.dataset.n;
  document.querySelectorAll('#etqRespBox .etq-chip').forEach(b => b.classList.toggle('etq-chip-active', b === btn));
  etqAtualizarBotoesResp();
}
function etqAtualizarBotoesResp() {
  ['etqGerarBtn', 'etqIniciarLoteBtn', 'etqSalvarDespBtn'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = !window._etqResp;
  });
}
async function etqAddRespInline() {
  const inp = document.getElementById('etqRespNovo');
  const nome = inp ? inp.value.trim().replace(/\s+/g, ' ') : '';
  if (!nome) return;
  const existente = etqState.colabs.find(n => normalizeForMatch(n) === normalizeForMatch(nome));
  if (!existente) await etqUpdateColabs(l => l.push(nome.charAt(0).toUpperCase() + nome.slice(1)));
  etqRenderRespBox(existente || etqState.colabs.find(n => normalizeForMatch(n) === normalizeForMatch(nome)));
}

// Garante que já escolheram o modo (e o responsável, se for lote) antes de seguir
function etqEnsureModo(cb) {
  const modo = etqModo();
  if (!modo) { etqAskModo(cb); return; }
  if (modo === 'lote' && !etqLote.resp) { etqAskRespLote(cb); return; }
  cb();
}
function etqAskModo(cb) {
  window._etqPendingCb = cb || null;
  etqShowInlineModal(`
    <h2>Como vai etiquetar?</h2>
    <button class="etq-modo-btn" onclick="etqSetModo('lote')"><strong>📦 Em lote</strong><span>Vou juntar várias etiquetas e imprimir tudo de uma vez, com um responsável só.</span></button>
    <button class="etq-modo-btn" onclick="etqSetModo('individual')"><strong>1️⃣ Uma por vez</strong><span>Imprimo cada etiqueta na hora e escolho o responsável em cada uma.</span></button>
  `);
}
function etqSetModo(modo) {
  sessionStorage.setItem('etq_modo', modo);
  const cb = window._etqPendingCb; window._etqPendingCb = null;
  if (modo === 'individual') { etqLote = { resp: null, itens: [] }; etqSalvarLoteSessao(); etqCloseInlineModal(); etqRenderModoBadge(); etqRenderLoteBar(); if (cb) cb(); return; }
  etqAskRespLote(cb);
}
function etqAskRespLote(cb) {
  window._etqPendingCb = cb || null;
  etqShowInlineModal(`
    <h2>📦 Responsável pelo lote</h2>
    <p style="font-size:13px;color:#6b7280;margin-bottom:10px">Todas as etiquetas deste lote saem no nome dele.</p>
    ${etqRespBoxHtml()}
    <button id="etqIniciarLoteBtn" class="inv-modal-btn" style="margin-top:12px" disabled onclick="etqIniciarLote()">Começar lote</button>
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Cancelar</button>
  `);
  etqRenderRespBox(etqLote.resp);
}
function etqIniciarLote() {
  if (!window._etqResp) return;
  etqLote.resp = window._etqResp;
  etqSalvarLoteSessao();
  etqCloseInlineModal();
  etqRenderModoBadge(); etqRenderLoteBar();
  const cb = window._etqPendingCb; window._etqPendingCb = null;
  if (cb) cb();
}
function etqTrocarModo() {
  if (etqLote.itens.length > 0 && !confirm(`O lote tem ${etqLote.itens.length} etiqueta(s) ainda não impressas. Descartar e trocar?`)) return;
  sessionStorage.removeItem('etq_modo');
  etqLote = { resp: null, itens: [] }; etqSalvarLoteSessao();
  etqAskModo(() => { etqRenderModoBadge(); etqRenderLoteBar(); });
}
function etqRenderModoBadge() {
  const el = document.getElementById('etqColabBadge');
  if (!el) return;
  const modo = etqModo();
  el.innerHTML = !modo ? '' : `<span onclick="etqTrocarModo()">${modo === 'lote' ? `📦 Lote · ${escHtml(etqLote.resp || '—')}` : '1️⃣ Uma por vez'} <em>(trocar)</em></span>`;
}

// Barra fixa do lote: quantas etiquetas acumuladas + imprimir tudo
function etqRenderLoteBar() {
  const el = document.getElementById('etqLoteBar');
  if (!el) return;
  if (etqModo() !== 'lote' || !etqLote.resp) { el.innerHTML = ''; el.style.display = 'none'; return; }
  const n = etqLote.itens.length;
  el.style.display = 'flex';
  el.innerHTML = `
    <div class="etq-lote-info" onclick="etqVerLote()"><strong>📦 ${n} etiqueta${n === 1 ? '' : 's'}</strong><span>lote de ${escHtml(etqLote.resp)} · toque pra ver</span></div>
    <button class="etq-lote-print" ${n === 0 ? 'disabled' : ''} onclick="etqImprimirLote()">🖨️ Imprimir todas</button>`;
}
function etqAdicionarAoLote(itemId) {
  const item = etqState.catalogo.find(i => i.id === itemId);
  if (!item) return;
  etqLote.itens.push({
    itemId, produto: item.nome,
    lote: document.getElementById('etqLote').value.trim() || '—',
    manipulacao: document.getElementById('etqDataManip').value,
    validade: document.getElementById('etqDataValidade').value,
    armazenamento: window._etqEstadoAtual || 'resfriado',
  });
  etqSalvarLoteSessao();
  etqCloseInlineModal();
  etqRenderLoteBar();
  showToast(`Adicionada ao lote (${etqLote.itens.length}) ✓`);
}
function etqVerLote() {
  const linhas = etqLote.itens.map((x, i) => `
    <div class="etq-hist-row">
      <div><strong>${escHtml(x.produto)}</strong>
        <div class="etq-hist-meta">${escHtml(etqArmazenamentoNome(x.armazenamento))} · manip. ${etqFmtData(x.manipulacao)} · validade ${etqFmtData(x.validade)}</div></div>
      <button class="etq-reprint-btn" onclick="etqRemoverDoLote(${i})" title="Tirar do lote">✕</button>
    </div>`).join('');
  etqShowInlineModal(`
    <h2>📦 Lote de ${escHtml(etqLote.resp || '')}</h2>
    <div class="etq-hist-list">${linhas || '<p class="etq-hint">Nenhuma etiqueta no lote ainda. Escolha um produto e toque em "Adicionar ao lote".</p>'}</div>
    ${etqLote.itens.length ? '<button class="inv-modal-btn" onclick="etqImprimirLote()">🖨️ Imprimir todas</button>' : ''}
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Fechar</button>
  `, true);
}
function etqRemoverDoLote(i) {
  etqLote.itens.splice(i, 1); etqSalvarLoteSessao(); etqRenderLoteBar(); etqVerLote();
}
async function etqImprimirLote() {
  if (!etqLote.itens.length || !etqLote.resp) return;
  const agora = Date.now();
  const loteId = 'lt_' + agora.toString(36);
  const pedidos = etqLote.itens.map((x, i) => {
    const p = {
      id: 'p_' + (agora + i).toString(36) + Math.random().toString(36).slice(2, 6),
      produto: x.produto, lote: x.lote, manipulacao: x.manipulacao, validade: x.validade,
      armazenamento: x.armazenamento, criadoPor: etqLote.resp, modo: 'lote', loteId,
      criadoEm: new Date(agora + i).toISOString(), status: 'pendente',
    };
    p.zpl = etqBuildZPL(p);
    return p;
  });
  const total = pedidos.length;
  etqLote.itens = []; etqSalvarLoteSessao();
  etqCloseInlineModal();
  await etqUpdatePedidos(l => { for (const p of pedidos) l.unshift(p); }); // 1ª adicionada fica mais antiga → imprime primeiro
  if (etqUsbDevice) { for (const p of pedidos) await etqPrintPedido(p); }
  etqRenderLoteBar();
  showToast(`${total} etiqueta${total === 1 ? '' : 's'} enviada${total === 1 ? '' : 's'} pra impressão ✓`);
  etqRenderHome();
}

// Gestão dos nomes (gerência)
function etqOpenResponsaveis() {
  etqShowInlineModal(`
    <h2>👥 Responsáveis</h2>
    <div class="etq-hist-list">${etqState.colabs.map((n, i) => `
      <div class="etq-hist-row"><strong>${escHtml(n)}</strong>
        <button class="etq-reprint-btn" onclick="etqRemoverResp(${i})" title="Remover">✕</button></div>`).join('') || '<p class="etq-hint">Nenhum nome salvo.</p>'}</div>
    <div class="nota-field"><label>Novo nome</label>
      <input id="etqRespAdmNovo" type="text" autocomplete="off" onkeydown="if(event.key==='Enter')etqAddRespAdm()"></div>
    <button class="inv-modal-btn" onclick="etqAddRespAdm()">Adicionar</button>
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Fechar</button>
  `, true);
}
async function etqAddRespAdm() {
  const nome = document.getElementById('etqRespAdmNovo').value.trim().replace(/\s+/g, ' ');
  if (!nome) return;
  if (!etqState.colabs.some(n => normalizeForMatch(n) === normalizeForMatch(nome)))
    await etqUpdateColabs(l => l.push(nome.charAt(0).toUpperCase() + nome.slice(1)));
  etqOpenResponsaveis();
}
async function etqRemoverResp(i) {
  const nome = etqState.colabs[i];
  if (!nome || !confirm(`Remover "${nome}" da lista de responsáveis? As etiquetas antigas continuam no histórico.`)) return;
  await etqUpdateColabs(l => { const k = l.indexOf(nome); if (k >= 0) l.splice(k, 1); });
  etqOpenResponsaveis();
}

// Aviso diário: 1ª vez que abre a aba Etiquetas no dia, com itens vencendo/vencidos → só fecha com "OK, ciente"
function etqPopupDiario(depois) {
  const chave = `etq_ciente_${UNIT_ID}_${etqIsoLocal()}`;
  let jaViu = false; try { jaViu = !!localStorage.getItem(chave); } catch (e) {}
  const b = etqGetBuckets();
  const lista = [...b.vencidos, ...b.vencendo].sort((x, y) => (x.validade || '').localeCompare(y.validade || ''));
  if (jaViu || lista.length === 0) { if (depois) depois(); return; }
  const dow = new Date().getDay();
  const quando = dow === 6 ? 'hoje ou amanhã (domingo a loja fecha)' : dow === 1 ? 'hoje ou venceram no domingo' : 'hoje';
  const nV = b.vencendo.length, nX = b.vencidos.length;
  const linhas = lista.slice(0, 15).map(p => `
    <div class="etq-hist-row"><div><strong>${escHtml(p.produto)}</strong>
      <div class="etq-hist-meta">validade ${etqFmtData(p.validade)} · lote ${escHtml(p.lote)} · ${escHtml(p.criadoPor || '')}</div></div>
      ${p.validade < etqIsoLocal() ? '<span style="color:#dc2626;font-weight:700;font-size:12px">VENCIDA</span>' : ''}</div>`).join('');
  etqShowInlineModal(`
    <h2>⚠️ Etiquetas vencendo</h2>
    <p style="font-size:15px;margin:0 0 10px"><strong>${nV}</strong> etiqueta${nV === 1 ? '' : 's'} vence${nV === 1 ? '' : 'm'} ${quando}${nX ? ` e <strong style="color:#dc2626">${nX}</strong> já ${nX === 1 ? 'está vencida' : 'estão vencidas'}` : ''}.</p>
    <div class="etq-hist-list">${linhas}${lista.length > 15 ? `<p class="etq-hint">+ ${lista.length - 15} outras — veja no painel.</p>` : ''}</div>
    <p style="font-size:12px;color:#6b7280;margin:8px 0">Dê baixa nos itens no painel (✓ usei / 🗑️ descartei).</p>
    <button class="inv-modal-btn" onclick="etqCienteDiario('${chave}')">OK, ciente</button>
  `, true);
  window._etqPendingCb = depois || null;
}
function etqCienteDiario(chave) {
  try { localStorage.setItem(chave, new Date().toISOString()); } catch (e) {}
  etqCloseInlineModal();
  const cb = window._etqPendingCb; window._etqPendingCb = null;
  if (cb) cb();
}

async function loadEtiquetasData() {
  if (etqState.loaded || etqState.loading) return;
  etqState.loading = true;
  try {
    const [catRows, catalogoRows, pedidosRows, desperdicioRows, colabRows] = await Promise.all([
      etqFetchKV(ETQ_CLOUD_CATEGORIAS),
      etqFetchKV(ETQ_CLOUD_CATALOGO),
      etqFetchKV(ETQ_CLOUD_PEDIDOS),
      etqFetchKV(ETQ_CLOUD_DESPERDICIO),
      etqFetchKV(ETQ_CLOUD_COLABS),
    ]);

    // Formato antigo na nuvem (sem "variantes"/"grupo") — reseed com o default novo.
    // Tabela de validade atual = mesma revisão e mesmo nº de categorias do arquivo (senão reseeda com a CVS 3/2026)
    const catOk      = catRows && catRows.itens && catRows.itens.length === ETIQUETAS_CATEGORIAS_DEFAULT.length
                       && catRows.itens.every(c => c.variantes && c.rev === 'cvs3');
    const catalogoOk = catalogoRows && catalogoRows.itens && catalogoRows.itens.some(i => i.grupo) && catalogoRows.itens.some(i => i.preco != null);

    etqState.categorias   = catOk      ? catRows.itens      : ETIQUETAS_CATEGORIAS_DEFAULT.slice();
    etqState.catalogo     = catalogoOk ? catalogoRows.itens : ETIQUETAS_CATALOGO_DEFAULT.slice();
    etqState.pedidos      = (pedidosRows && pedidosRows.itens) || [];
    etqState.desperdicios = (desperdicioRows && desperdicioRows.itens) || [];

    // Primeira vez ou formato antigo — (re)semeia com os defaults
    // Nomes dos responsáveis: 1ª vez semeia com a equipe do checklist (gerência ajusta em "Responsáveis")
    etqState.colabs = (colabRows && colabRows.itens) ? colabRows.itens : ETQ_RESPONSAVEIS_PADRAO.slice().sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (!colabRows) await etqSaveKV(ETQ_CLOUD_COLABS, etqState.colabs);

    // Vincula sozinho (nome idêntico) os itens ao estoque, pra puxar o preço das notas
    let vinculou = etqAutoVincularTodos();

    // Itens cuja categoria mudou com a CVS 3/2026 (só se ainda estiverem na categoria antiga)
    for (const [id, de, para] of [['cs_carne_moida_primeira', 'carnes_aves_cruas', 'carne_moida_temperada'],
                                  ['cs_tilapia_grelhada', 'pescado_cru', 'pescado_cozido']]) {
      const it = etqState.catalogo.find(i => i.id === id);
      if (it && it.cat === de) { it.cat = para; vinculou = true; }
    }

    if (!catOk)      await etqSaveKV(ETQ_CLOUD_CATEGORIAS, etqState.categorias);
    if (!catalogoOk || vinculou) await etqSaveKV(ETQ_CLOUD_CATALOGO, etqState.catalogo);
  } catch (e) {
    etqState.categorias   = ETIQUETAS_CATEGORIAS_DEFAULT.slice();
    etqState.catalogo     = ETIQUETAS_CATALOGO_DEFAULT.slice();
    etqState.pedidos      = [];
    etqState.desperdicios = [];
    etqState.colabs       = ETQ_RESPONSAVEIS_PADRAO.slice().sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  etqState.loaded  = true;
  etqState.loading = false;
  etqArquivarAntigos(); // em segundo plano, não segura a tela
}

async function etqFetchKV(chave) {
  if (!SUPABASE_CONFIGURED) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.${chave}&select=estado`,
      { headers: supabaseHeaders() }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return (rows && rows[0] && rows[0].estado) || null;
  } catch (e) { return null; }
}

async function etqSaveKV(chave, itens) {
  if (!SUPABASE_CONFIGURED) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/inventario_dados`, {
      method:  'POST',
      headers: { ...supabaseHeaders(), 'Prefer': 'resolution=merge-duplicates' },
      body:    JSON.stringify({ chave, estado: { itens }, atualizado_em: new Date().toISOString() })
    });
    return res.ok;
  } catch (e) { return false; }
}

// Só a data da última alteração (poucos bytes) — pra não baixar a fila inteira à toa
async function etqFetchStamp(chave) {
  if (!SUPABASE_CONFIGURED) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/inventario_dados?chave=eq.${chave}&select=atualizado_em`,
      { headers: supabaseHeaders() }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return (rows && rows[0] && rows[0].atualizado_em) || null;
  } catch (e) { return null; }
}

function etqDeveArquivar(p, corte) {
  return p.status === 'cancelado' || (p.status === 'impresso' && (p.validade || '') < corte);
}

// Move pro histórico os pedidos que não precisam mais ficar na fila. Grava o histórico ANTES de enxugar a fila.
async function etqArquivarAntigos() {
  const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() - ETQ_ARQUIVAR_APOS_DIAS);
  const corte = etqIsoLocal(d);
  if (!etqState.pedidos.some(p => etqDeveArquivar(p, corte))) return;
  try {
    const fresh = await etqFetchKV(ETQ_CLOUD_PEDIDOS);
    if (!fresh || !fresh.itens) return;
    const velhos = fresh.itens.filter(p => etqDeveArquivar(p, corte));
    if (!velhos.length) return;
    const hist = await etqFetchKV(ETQ_CLOUD_HISTORICO);
    const histItens = (hist && hist.itens) || [];
    const jaTem = new Set(histItens.map(p => p.id));
    const okHist = await etqSaveKV(ETQ_CLOUD_HISTORICO, velhos.filter(p => !jaTem.has(p.id)).concat(histItens));
    if (!okHist) return;
    // re-lê de novo: a ponte/estação pode ter gravado no meio
    const fresh2 = await etqFetchKV(ETQ_CLOUD_PEDIDOS);
    const lista = (fresh2 && fresh2.itens) ? fresh2.itens : fresh.itens;
    const ativos = lista.filter(p => !etqDeveArquivar(p, corte));
    if (await etqSaveKV(ETQ_CLOUD_PEDIDOS, ativos)) etqState.pedidos = ativos;
  } catch (e) {}
}

function etqCategoriaById(id) {
  return etqState.categorias.find(c => c.id === id) || etqState.categorias.find(c => c.id === 'preparado_geral');
}

// ── Render principal ──────────────────────────────────────────
async function renderEtiquetas() {
  const el = document.getElementById('etiquetasContent');
  if (!el) return;
  el.innerHTML = '<p style="padding:30px;text-align:center;color:#9ca3af">Carregando…</p>';
  await loadEtiquetasData();
  etqRenderHome();
  // 1º acesso do dia: aviso de vencimentos (só fecha com "OK, ciente"); depois pergunta o modo (lote / uma por vez)
  etqPopupDiario(() => { if (!etqModo()) etqAskModo(() => { etqRenderModoBadge(); etqRenderLoteBar(); }); });
}

let etqActiveBucket = null;

function etqRenderHome() {
  const el = document.getElementById('etiquetasContent');
  if (!el) return;

  const grupos = (typeof ETQ_GRUPOS_DEFAULT !== 'undefined') ? ETQ_GRUPOS_DEFAULT : [];

  el.innerHTML = `
    <div class="etq-wrap">
      <div id="etqColabBadge" class="etq-colab-badge"></div>

      <div id="etqDash"></div>

      <div class="etq-search-row">
        <input id="etqSearch" type="text" placeholder="🔍 Buscar produto..." autocomplete="off"
               value="${escHtml(etqSearchTerm)}" oninput="etqOnSearch(this.value)">
      </div>

      <div class="etq-grupo-chips">
        <button class="etq-chip${etqGrupoFiltro===null?' etq-chip-active':''}" onclick="etqSetGrupoFiltro(null)">Todos</button>
        ${grupos.map(g => `<button class="etq-chip${etqGrupoFiltro===g.id?' etq-chip-active':''}" onclick="etqSetGrupoFiltro('${g.id}')">${g.icon} ${escHtml(g.nome)}</button>`).join('')}
      </div>

      <div id="etqResultsList" class="etq-results"></div>

      <div class="etq-footer-actions">
        <button class="config-btn" onclick="etqOpenDesperdicio(null)">🗑️ Registrar desperdício / erro</button>
        ${IS_ADMIN ? '<button class="config-btn" onclick="etqOpenGerenciar()">✏️ Gerenciar produtos</button>' : ''}
        ${IS_ADMIN ? '<button class="config-btn" onclick="etqOpenResponsaveis()">👥 Responsáveis</button>' : ''}
        <button class="config-btn" onclick="etqOpenHistorico()">📜 Histórico de etiquetas</button>
        <button class="config-btn" onclick="etqPairPrinter()">${etqUsbDevice ? '🖨️ Impressora pareada ✓' : '🖨️ Parear impressora'}</button>
      </div>
    </div>
    <div id="etqLoteBar" class="etq-lote-bar" style="display:none"></div>
  `;
  etqRenderModoBadge();
  etqRenderLoteBar();
  etqRenderDashboard();
  etqRenderResults();
}

function etqSetGrupoFiltro(grupoId) {
  etqGrupoFiltro = grupoId;
  etqRenderHome();
}

// ── Dashboard: vencidos / vencendo / pendente impressão / pendente revisão ──
function etqGetBuckets() {
  const hoje = new Date();
  hoje.setHours(0,0,0,0);
  const isoHoje = etqIsoLocal(hoje);

  const alvoVencendo = etqDiasAlvoHoje(); // já trata sábado/domingo

  const ativos = etqState.pedidos.filter(p => !p.tratado);

  const vencidos  = ativos.filter(p => p.validade < isoHoje);
  const vencendo  = ativos.filter(p => p.validade >= isoHoje && alvoVencendo.has(p.validade));
  const pendImpressao = etqState.pedidos.filter(p => p.status === 'pendente' && !p.tratado);
  const pendRevisao   = etqState.catalogo.filter(i => i.pendenteRevisao && i.ativo !== false);

  const seteDiasAtras = new Date(hoje); seteDiasAtras.setDate(seteDiasAtras.getDate() - 7);
  const isoSeteDias = etqIsoLocal(seteDiasAtras);
  const desperdicioSemana = etqState.desperdicios
    .filter(d => (d.criadoEm || '').slice(0,10) >= isoSeteDias)
    .sort((a,b) => (b.criadoEm||'').localeCompare(a.criadoEm||''));

  return { vencidos, vencendo, pendImpressao, pendRevisao, desperdicioSemana };
}

function etqDiasAlvoHoje() {
  const hoje = new Date();
  hoje.setHours(0,0,0,0);
  const dow = hoje.getDay(); // 0=domingo, 6=sábado
  const iso = etqIsoLocal;
  const alvo = new Set([iso(hoje)]);
  if (dow === 6) { const amanha = new Date(hoje); amanha.setDate(amanha.getDate()+1); alvo.add(iso(amanha)); }
  if (dow === 1) { const ontem  = new Date(hoje); ontem.setDate(ontem.getDate()-1);  alvo.add(iso(ontem));  }
  return alvo;
}

// Mantido por compatibilidade (badge simples) — mesma base do dashboard novo
function etqGetAlertaHoje() {
  const b = etqGetBuckets();
  return [...b.vencidos, ...b.vencendo];
}

function etqRenderDashboard() {
  const el = document.getElementById('etqDash');
  if (!el) return;
  const b = etqGetBuckets();

  const tile = (key, icon, label, count, tone) => `
    <div class="etq-tile etq-tile-${tone}${etqActiveBucket === key ? ' etq-tile-open' : ''}" onclick="etqToggleBucket('${key}')">
      <span class="etq-tile-num">${icon} ${count}</span>
      <span class="etq-tile-label">${label}</span>
    </div>`;

  const valorSemana = b.desperdicioSemana.reduce((s, d) => s + (d.valorPerdido || 0), 0);
  const despLabel = valorSemana > 0 ? `Perdeu R$ ${fmt(valorSemana)}` : 'Desperdício (7 dias)';

  el.innerHTML = `
    <div class="etq-dash-grid">
      ${tile('vencidos', '🔴', 'Vencidos', b.vencidos.length, 'red')}
      ${tile('vencendo', '🟠', 'Vencendo', b.vencendo.length, 'orange')}
      ${tile('pendImpressao', '🖨️', 'Sem imprimir', b.pendImpressao.length, 'blue')}
      ${tile('pendRevisao', '⚠️', 'Revisar cadastro', b.pendRevisao.length, 'gray')}
      ${tile('desperdicio', '🗑️', despLabel, b.desperdicioSemana.length, 'gray')}
    </div>
    <div id="etqDashDetail"></div>
  `;
  etqRenderBucketDetail();
}

function etqToggleBucket(key) {
  etqActiveBucket = etqActiveBucket === key ? null : key;
  etqRenderDashboard();
}

function etqRenderBucketDetail() {
  const el = document.getElementById('etqDashDetail');
  if (!el) return;
  if (!etqActiveBucket) { el.innerHTML = ''; return; }

  const b = etqGetBuckets();
  const titles = { vencidos: 'Vencidos', vencendo: 'Vencendo', pendImpressao: 'Sem imprimir', pendRevisao: 'Cadastro pendente de revisão' };

  if (etqActiveBucket === 'pendRevisao') {
    el.innerHTML = `
      <div class="etq-dash-list">
        ${b.pendRevisao.length === 0 ? '<p class="etq-hint">Nada pra revisar.</p>' : b.pendRevisao.map(i => `
          <div class="etq-dash-row">
            <div>
              <strong>${escHtml(i.nome)}</strong>
              <div class="etq-hist-meta">categoria atual: ${escHtml(etqCategoriaById(i.cat).nome)}</div>
            </div>
            <select class="etq-inline-select" onchange="etqAjustarCategoriaCatalogo('${i.id}', this.value)">
              ${etqState.categorias.map(c => `<option value="${c.id}" ${c.id===i.cat?'selected':''}>${escHtml(c.nome)}</option>`).join('')}
            </select>
          </div>`).join('')}
      </div>`;
    return;
  }

  if (etqActiveBucket === 'desperdicio') {
    el.innerHTML = `
      <div class="etq-dash-list">
        ${b.desperdicioSemana.length === 0 ? '<p class="etq-hint">Nenhum desperdício registrado nos últimos 7 dias.</p>' : b.desperdicioSemana.map(d => `
          <div class="etq-dash-row">
            <div>
              <strong>${escHtml(d.produto)}</strong>${d.valorPerdido ? ` <span style="color:#dc2626;font-weight:700">R$ ${fmt(d.valorPerdido)}</span>` : ''}
              <div class="etq-hist-meta">${escHtml(d.quantidade)} ${escHtml(d.unidade)} · ${escHtml(etqMotivoNome(d.motivo))} · ${escHtml(d.responsavel)}</div>
              ${d.obs ? `<div class="etq-hist-meta">${escHtml(d.obs)}</div>` : ''}
            </div>
          </div>`).join('')}
      </div>`;
    return;
  }

  const list = b[etqActiveBucket] || [];
  const isExpiryBucket = etqActiveBucket === 'vencidos' || etqActiveBucket === 'vencendo';
  el.innerHTML = `
    <div class="etq-dash-list">
      ${list.length === 0 ? '<p class="etq-hint">Nada aqui.</p>' : list.map(p => `
        <div class="etq-dash-row">
          <div>
            <strong>${escHtml(p.produto)}</strong>
            <div class="etq-hist-meta">lote ${escHtml(p.lote)} · validade ${etqFmtData(p.validade)} · ${p.status === 'impresso' ? '🖨️ impresso' : '⏳ não impresso'}</div>
          </div>
          ${isExpiryBucket ? `
            <div style="display:flex;gap:6px">
              <button class="etq-reprint-btn" onclick="etqMarcarTratado('${p.id}')" title="Usei / tratei sem desperdício">✓</button>
              <button class="etq-reprint-btn" onclick="etqOpenDesperdicio('${p.id}')" title="Registrar como desperdício">🗑️</button>
            </div>
          ` : `<button class="etq-reprint-btn" onclick="etqMarcarTratado('${p.id}')" title="Marcar como tratado">✓</button>`}
        </div>`).join('')}
    </div>`;
}

function etqMotivoNome(id) {
  return (ETQ_MOTIVOS_DESPERDICIO.find(m => m.id === id) || {}).nome || id;
}

async function etqAjustarCategoriaCatalogo(itemId, novaCat) {
  const item = etqState.catalogo.find(i => i.id === itemId);
  if (!item) return;
  await etqUpdateCatalogo(l => {
    const x = l.find(i => i.id === itemId);
    if (x) { x.cat = novaCat; x.pendenteRevisao = false; }
  });
  showToast('Categoria atualizada ✓');
  etqRenderDashboard();
}

// A fila de pedidos também é alterada pela ponte de impressão do PC da loja (marca "impresso").
// Por isso toda escrita re-lê o estado atual antes de gravar, pra não desfazer a alteração do outro lado.
async function etqUpdatePedidos(mutate) {
  const fresh = await etqFetchKV(ETQ_CLOUD_PEDIDOS);
  const lista = (fresh && fresh.itens) ? fresh.itens : etqState.pedidos;
  mutate(lista);
  etqState.pedidos = lista;
  await etqSaveKV(ETQ_CLOUD_PEDIDOS, lista);
}

async function etqMarcarTratado(pedidoId) {
  const p = etqState.pedidos.find(x => x.id === pedidoId);
  if (!p) return;
  await etqUpdatePedidos(l => { const x = l.find(i => i.id === pedidoId); if (x) x.tratado = true; });
  showToast('Marcado como tratado ✓');
  etqRenderDashboard();
}

// ── Registro de desperdício (vencidos descartados + erros avulsos) ──
// pedidoId: se veio da lista de vencidos/vencendo, pré-preenche produto e motivo 'vencido'
//           e marca o pedido como tratado ao salvar. Null = lançamento avulso (erro, queda, etc).
// Acha o item do catálogo pelo nome exato (usado pra puxar o preço automaticamente)
function etqCatalogoPorNome(nome) {
  const n = normalizeForMatch(nome || '');
  return etqState.catalogo.find(i => i.ativo !== false && normalizeForMatch(i.nome) === n);
}

function etqOpenDesperdicio(pedidoId) {
  const pedido = pedidoId ? etqState.pedidos.find(x => x.id === pedidoId) : null;
  const motivoOptions = ETQ_MOTIVOS_DESPERDICIO.map(m =>
    `<option value="${m.id}" ${pedido && m.id === 'vencido' ? 'selected' : ''}>${escHtml(m.nome)}</option>`).join('');
  const itemCatalogo = pedido ? etqCatalogoPorNome(pedido.produto) : null;
  const infoPreco    = itemCatalogo ? etqPrecoItem(itemCatalogo) : null;
  const precoInicial = infoPreco && infoPreco.preco != null ? infoPreco.preco : '';

  etqShowInlineModal(`
    <h2>🗑️ Registrar Desperdício</h2>
    <input type="hidden" id="etqDespPedidoId" value="${pedido ? pedido.id : ''}">
    <div class="nota-field">
      <label>Produto</label>
      <input id="etqDespProduto" type="text" value="${escHtml(pedido ? pedido.produto : '')}" placeholder="Nome do produto" autocomplete="off"
             onchange="etqAutoPrecoDesperdicio(this.value)">
    </div>
    <div class="nota-field">
      <label>Quantidade</label>
      <input id="etqDespQtd" type="text" inputmode="decimal" placeholder="Ex: 2" autocomplete="off" oninput="etqRecalcValorDesperdicio()">
    </div>
    <div class="nota-field">
      <label>Unidade</label>
      <input id="etqDespUnidade" type="text" placeholder="kg, un, porção..." value="${escHtml(infoPreco ? infoPreco.unidade : 'un')}" autocomplete="off">
    </div>
    <div class="nota-field">
      <label>Preço unitário (R$) <span style="font-weight:400;color:#9ca3af">— opcional, calcula o prejuízo</span></label>
      <input id="etqDespPreco" type="text" inputmode="decimal" placeholder="Ex: 18,00" value="${precoInicial}" autocomplete="off" oninput="etqRecalcValorDesperdicio()">
    </div>
    <p id="etqDespValorInfo" style="font-size:13px;font-weight:700;color:#dc2626;margin:4px 0 0"></p>
    <div class="nota-field">
      <label>Motivo</label>
      <select id="etqDespMotivo" class="inv-select-linha">${motivoOptions}</select>
    </div>
    <div class="nota-field">
      <label>Observação (opcional)</label>
      <input id="etqDespObs" type="text" placeholder="Detalhe rápido..." autocomplete="off">
    </div>
    <div class="nota-field"><label>Responsável</label>${etqRespBoxHtml()}</div>
    <button id="etqSalvarDespBtn" class="inv-modal-btn" disabled onclick="etqSalvarDesperdicio()">Salvar</button>
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Cancelar</button>
  `, true);
  etqRenderRespBox(etqModo() === 'lote' ? etqLote.resp : null);
  etqRecalcValorDesperdicio();
}

// Ao digitar/trocar o nome do produto (cadastro avulso), tenta achar o preço no catálogo
function etqAutoPrecoDesperdicio(nome) {
  const item = etqCatalogoPorNome(nome);
  const precoEl = document.getElementById('etqDespPreco');
  const unidadeEl = document.getElementById('etqDespUnidade');
  const info = item ? etqPrecoItem(item) : null;
  if (info && precoEl && !precoEl.value) precoEl.value = info.preco != null ? info.preco : '';
  if (info && unidadeEl) unidadeEl.value = info.unidade;
  etqRecalcValorDesperdicio();
}

function etqRecalcValorDesperdicio() {
  const qtd   = parseFloat((document.getElementById('etqDespQtd')?.value || '').replace(',','.'));
  const preco = parseFloat((document.getElementById('etqDespPreco')?.value || '').replace(',','.'));
  const info  = document.getElementById('etqDespValorInfo');
  if (!info) return;
  if (qtd > 0 && preco > 0) {
    info.textContent = `💸 Prejuízo estimado: R$ ${fmt(qtd * preco)}`;
  } else {
    info.textContent = '';
  }
}

async function etqSalvarDesperdicio() {
  const pedidoId = document.getElementById('etqDespPedidoId').value || null;
  const produto  = document.getElementById('etqDespProduto').value.trim();
  const qtd      = document.getElementById('etqDespQtd').value.trim();
  const unidade  = document.getElementById('etqDespUnidade').value.trim() || 'un';
  const preco    = parseFloat(document.getElementById('etqDespPreco').value.replace(',','.'));
  const motivo   = document.getElementById('etqDespMotivo').value;
  const obs      = document.getElementById('etqDespObs').value.trim();

  if (!produto) { showToast('Digite o produto'); return; }
  if (!window._etqResp) { showToast('Escolha o responsável'); return; }

  const qtdNum = parseFloat(qtd.replace(',','.'));
  const valorPerdido = (qtdNum > 0 && preco > 0) ? Math.round(qtdNum * preco * 100) / 100 : null;

  const registro = {
    id: 'd_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6),
    produto, quantidade: qtd || '—', unidade,
    precoUnitario: preco > 0 ? preco : null,
    valorPerdido,
    motivo, obs,
    pedidoOrigemId: pedidoId,
    responsavel: window._etqResp,
    criadoEm: new Date().toISOString(),
  };
  etqState.desperdicios.unshift(registro);
  await etqSaveKV(ETQ_CLOUD_DESPERDICIO, etqState.desperdicios);

  if (pedidoId) {
    const p = etqState.pedidos.find(x => x.id === pedidoId);
    if (p) await etqUpdatePedidos(l => { const x = l.find(i => i.id === pedidoId); if (x) x.tratado = true; });
  }

  etqCloseInlineModal();
  showToast(valorPerdido ? `Desperdício registrado — R$ ${fmt(valorPerdido)} ✓` : 'Desperdício registrado ✓');
  etqRenderDashboard();
}

function etqOnSearch(val) {
  etqSearchTerm = val;
  etqRenderResults();
}

function etqRenderResults() {
  const list = document.getElementById('etqResultsList');
  if (!list) return;
  const q = normalizeForMatch(etqSearchTerm || '');

  if (!q && !etqGrupoFiltro) { list.innerHTML = '<p class="etq-hint">Digite pra buscar ou escolha um grupo acima.</p>'; return; }

  let matches = etqState.catalogo.filter(i => i.ativo !== false && (!q || normalizeForMatch(i.nome).includes(q)));
  if (etqGrupoFiltro) matches = matches.filter(i => (i.grupo || 'outros') === etqGrupoFiltro);
  matches = matches.slice(0, 40);

  let html = matches.map(item => `
    <div class="etq-item-row" onclick="etqEnsureModo(() => etqOpenPrintModal('${item.id}'))">
      <span class="etq-item-nome">${escHtml(item.nome)}${item.pendenteRevisao ? ' <em class="etq-badge-revisar">revisar</em>' : ''}</span>
      <span class="etq-item-cat">${escHtml(etqCategoriaById(item.cat).nome)}</span>
    </div>
  `).join('');

  if (q) {
    html += `
      <div class="etq-item-row etq-item-new" onclick="etqEnsureModo(() => etqOpenCadastroRapido(document.getElementById('etqNewItemName').textContent))">
        <span>➕ Cadastrar "<span id="etqNewItemName">${escHtml(etqSearchTerm)}</span>" como novo produto</span>
      </div>`;
  }

  list.innerHTML = html || '<p class="etq-hint">Nenhum item encontrado.</p>';
}

// ── Alerta diário (badge) — considera loja fechada aos domingos ──
function etqGetAlertaHoje() {
  const hoje = new Date();
  hoje.setHours(0,0,0,0);
  const dow = hoje.getDay(); // 0=domingo, 6=sábado

  const alvo = new Set();
  const iso = etqIsoLocal;
  alvo.add(iso(hoje));
  if (dow === 6) { const amanha = new Date(hoje); amanha.setDate(amanha.getDate()+1); alvo.add(iso(amanha)); } // sábado: inclui domingo
  if (dow === 1) { const ontem  = new Date(hoje); ontem.setDate(ontem.getDate()-1);  alvo.add(iso(ontem));  } // segunda: catch-up domingo

  return etqState.pedidos.filter(p => p.status !== 'cancelado' && alvo.has(p.validade));
}

function etqFmtData(iso) {
  if (!iso) return '—';
  const [y,m,d] = iso.split('-');
  return `${d}/${m}`;
}

// ── Auto-categorização por palavra-chave (mesma heurística usada pra importar o CUSTOS) ──
const ETQ_AUTOCAT_REGRAS = [
  { cat: 'pescado_cozido',    grupo: 'pescados',   kws: ['tilapia grelhad','tilápia grelhad','peixe grelhad','salmao grelhad','salmão grelhad','peixe assad','peixe frit','tilapia assad','tilápia assad','pescado cozid','pescado grelhad'] },
  { cat: 'pescado_cru',       grupo: 'pescados',   kws: ['tilapia','tilápia','peixe','salmao','salmão','camarao','camarão'] },
  { cat: 'carne_moida_temperada', grupo: 'carnes', kws: ['carne moida','carne moída','moida','moída','temperad','espeto','bife rolê','bife role'] },
  { cat: 'carnes_aves_cruas', grupo: 'frango',      kws: ['frango','peito de peru','peru'] },
  { cat: 'carnes_aves_cruas', grupo: 'carnes',      kws: ['mignon','bacon','calabresa','costelinha','carne','posta','presunto'] },
  { cat: 'ovos',              grupo: 'hortifruti',  kws: ['ovo'] },
  { cat: 'laticinios',        grupo: 'laticinios',  kws: ['queijo','muçarela','mucarela','leite','iogurte','manteiga','requeijão','requeijao','ricota','gorgonzola','creme de leite','parmesão','parmesao'] },
  { cat: 'maionese_derivados',grupo: 'secos',       kws: ['maionese','molho','vinagrete','pesto','guacamole'] },
  { cat: 'hortifruti_higienizado', grupo: 'hortifruti', kws: ['alface','folha','repolho','escarola','manjeric','couve','aipim','cogumelo','tomate','berinjela','abobrinha','cebola','cebolinha','cenoura','pepino','abacate','limão','limao','salsinha','brócolis','brocolis','abóbora','abobora','mandioca','batata','pupunha','edamame'] },
  { cat: 'preparado_geral',   grupo: 'bebidas',     kws: ['suco','chá','cha ','refrigerante','kombucha','cerveja','vinho'] },
  { cat: 'secos_graos',       grupo: 'secos',       kws: ['açúcar','acucar','arroz','farinha','feijão','feijao','macarrão','macarrao','aveia','tapioca','chia','linhaça','linhaca','quinoa','amêndoa','amendoa','amendoim','noz','gergelin','gergelim','girassol','orégano','oregano','louro','páprica','paprica','pimenta','mel','vinagre','azeite','óleo','oleo','mostarda','shoyu','alho','tempero','ervas','café','cafe','mate','trigo','água','agua','milho','pão','pao','sal'] },
];

function etqAutoCategorizar(nome) {
  const n = ' ' + nome.toLowerCase() + ' ';
  for (const regra of ETQ_AUTOCAT_REGRAS) {
    if (regra.kws.some(kw => n.includes(kw))) return { cat: regra.cat, grupo: regra.grupo };
  }
  return { cat: 'preparado_geral', grupo: 'producao' }; // fallback: item feito na hora (ex: sobremesa avulsa)
}

// ── Cadastro rápido de item novo — categorização automática ──
function etqOpenCadastroRapido(nomeInicial) {
  etqShowInlineModal(`
    <h2>Cadastrar Produto</h2>
    <div class="nota-field">
      <label>Nome do produto</label>
      <input id="etqNewNome" type="text" value="${escHtml(nomeInicial || '')}" autocomplete="off">
    </div>
    <p style="font-size:12px;color:#6b7280;margin-top:6px">A categoria de validade é detectada automaticamente pelo nome e fica marcada como "pendente revisão" pra gerência confirmar depois.</p>
    <button class="inv-modal-btn" onclick="etqSaveCadastroRapido()">Salvar e Continuar</button>
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Cancelar</button>
  `);
}

async function etqSaveCadastroRapido() {
  const nome = document.getElementById('etqNewNome').value.trim();
  if (!nome) return;
  const { cat, grupo } = etqAutoCategorizar(nome);

  const id = 'loja_' + nome.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'') + '_' + Date.now().toString(36);

  const item = { id, nome, unidade: 'un', cat, grupo, origem: 'cadastro_loja', pendenteRevisao: true };
  etqAutoVincularItem(item);
  await etqUpdateCatalogo(l => l.push(item));
  etqCloseInlineModal();
  showToast(`Produto cadastrado como "${etqCategoriaById(cat).nome}" ✓`);
  etqOpenPrintModal(id);
}

// ── Estado de armazenamento: qual variante da categoria usar ──
function etqEstadosDisponiveis(cat) {
  const variantes = cat.variantes || {};
  return ETQ_ARMAZENAMENTO_DEFAULT.filter(a => variantes[a.id]);
}
function etqEstadoDefault(cat) {
  const disponiveis = etqEstadosDisponiveis(cat);
  const preferido = disponiveis.find(a => a.id === 'resfriado');
  return (preferido || disponiveis[0] || {}).id || 'resfriado';
}
function etqVariante(cat, estadoId) {
  return (cat.variantes && cat.variantes[estadoId]) || Object.values(cat.variantes || {})[0] || { dias: 3, temp: '—', fonte: '—' };
}

// ── Confirmar lote/validade e gerar pedido de impressão ──────
function etqOpenPrintModal(itemId) {
  const item = etqState.catalogo.find(i => i.id === itemId);
  if (!item) return;
  const cat = etqCategoriaById(item.cat);
  const estadoInicial = etqEstadoDefault(cat);
  const hoje = new Date();
  const isoHoje = etqIsoLocal(hoje);
  const modoLote = etqModo() === 'lote';

  etqShowInlineModal(`
    <h2>${escHtml(item.nome)}</h2>
    <input type="hidden" id="etqPrintCatId" value="${cat.id}">
    <div class="nota-field">
      <label>Armazenamento</label>
      <div class="etq-estado-btns" id="etqEstadoBtns">
        ${etqEstadosDisponiveis(cat).map(a => `
          <button type="button" class="etq-estado-btn${a.id===estadoInicial?' etq-estado-btn-active':''}"
                  data-estado="${a.id}" onclick="etqSelecionarEstado('${a.id}')">${a.icon} ${escHtml(a.nome)}</button>
        `).join('')}
      </div>
      <p id="etqEstadoInfo" style="font-size:12px;color:#6b7280;margin-top:8px"></p>
    </div>
    <div class="nota-field">
      <label>Data de manipulação/abertura</label>
      <input id="etqDataManip" type="date" value="${isoHoje}" onchange="etqRecalcValidade()">
    </div>
    <div class="nota-field">
      <label>Validade calculada</label>
      <input id="etqDataValidade" type="date" value="${isoHoje}">
    </div>
    <div class="nota-field">
      <label>Lote (opcional)</label>
      <input id="etqLote" type="text" placeholder="Ex: L001" autocomplete="off">
    </div>
    ${modoLote
      ? `<p style="font-size:12px;color:#6b7280;margin:0 0 8px">Responsável do lote: <strong>${escHtml(etqLote.resp || '')}</strong></p>
         <button class="inv-modal-btn" onclick="etqAdicionarAoLote('${item.id}')">➕ Adicionar ao lote</button>`
      : `<div class="nota-field"><label>Responsável por esta etiqueta</label>${etqRespBoxHtml()}</div>
         <button id="etqGerarBtn" class="inv-modal-btn" disabled onclick="etqConfirmarPedido('${item.id}')">🖨️ Gerar Etiqueta</button>`}
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Cancelar</button>
  `);
  window._etqEstadoAtual = estadoInicial;
  etqRecalcValidade();
  if (!modoLote) etqRenderRespBox(null); // uma por vez: sempre pergunta o responsável
}

function etqSelecionarEstado(estadoId) {
  window._etqEstadoAtual = estadoId;
  document.querySelectorAll('#etqEstadoBtns .etq-estado-btn').forEach(b =>
    b.classList.toggle('etq-estado-btn-active', b.dataset.estado === estadoId));
  etqRecalcValidade();
}

function etqRecalcValidade() {
  const manipEl = document.getElementById('etqDataManip');
  const validEl = document.getElementById('etqDataValidade');
  const infoEl  = document.getElementById('etqEstadoInfo');
  const catId   = document.getElementById('etqPrintCatId')?.value;
  if (!manipEl || !validEl || !catId) return;

  const cat = etqCategoriaById(catId);
  const estado = window._etqEstadoAtual || etqEstadoDefault(cat);
  const v = etqVariante(cat, estado);

  const d = new Date(manipEl.value + 'T00:00:00');
  d.setDate(d.getDate() + (v.dias || 3));
  validEl.value = etqIsoLocal(d);
  if (infoEl) infoEl.textContent = `${cat.nome} · ${v.temp} · ${v.dias} dias (${v.fonte})`;
}

async function etqConfirmarPedido(itemId) {
  const item = etqState.catalogo.find(i => i.id === itemId);
  if (!item) return;
  if (!window._etqResp) { showToast('Escolha o responsável'); return; }
  const dataManip    = document.getElementById('etqDataManip').value;
  const dataValidade = document.getElementById('etqDataValidade').value;
  const lote          = document.getElementById('etqLote').value.trim();
  const armazenamento = window._etqEstadoAtual || 'resfriado';

  const pedido = {
    id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6),
    produto: item.nome,
    lote: lote || '—',
    manipulacao: dataManip,
    validade: dataValidade,
    armazenamento,
    criadoPor: window._etqResp,
    modo: 'individual',
    criadoEm: new Date().toISOString(),
    status: 'pendente', // pendente | impresso
  };
  // ZPL pronto vai junto no pedido: a ponte de impressão do PC só precisa enviar, sem recriar o layout.
  pedido.zpl = etqBuildZPL(pedido);

  await etqUpdatePedidos(l => l.unshift(pedido));
  etqCloseInlineModal();

  if (etqUsbDevice) {
    await etqPrintPedido(pedido);
  } else {
    showToast('Etiqueta enviada pra fila de impressão ✓');
  }
  window._etqResp = null; // a próxima etiqueta pergunta o responsável de novo
  etqRenderHome();
}

function etqArmazenamentoNome(id) {
  return (ETQ_ARMAZENAMENTO_DEFAULT.find(a => a.id === id) || {}).nome || id || '—';
}

// ── Histórico ─────────────────────────────────────────────────
function etqOpenHistorico() {
  const rows = etqState.pedidos.slice(0, 100).map(p => `
    <div class="etq-hist-row">
      <div>
        <strong>${escHtml(p.produto)}</strong>
        <div class="etq-hist-meta">Lote ${escHtml(p.lote)} · ${escHtml(etqArmazenamentoNome(p.armazenamento))} · manip. ${etqFmtData(p.manipulacao)} · validade ${etqFmtData(p.validade)}</div>
        <div class="etq-hist-meta">${escHtml(p.criadoPor)} · ${p.status === 'impresso' ? '🖨️ impresso' : '⏳ pendente'}</div>
      </div>
      <button class="etq-reprint-btn" onclick="etqReimprimir('${p.id}')" title="${p.status === 'impresso' ? 'Imprimir de novo' : 'Imprimir'}">🖨️</button>
    </div>`).join('');

  etqShowInlineModal(`
    <h2>Histórico de Etiquetas</h2>
    <div class="etq-hist-list">${rows || '<p class="etq-hint">Nenhuma etiqueta ainda.</p>'}</div>
    <div id="etqHistArquivo"><button class="inv-modal-cancel" onclick="etqVerArquivo()">📦 Ver mais antigos</button></div>
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Fechar</button>
  `, true);
}

// Histórico arquivado (vencidos/cancelados) — só baixa quando alguém pede
async function etqVerArquivo() {
  const box = document.getElementById('etqHistArquivo');
  if (!box) return;
  box.innerHTML = '<p class="etq-hint">Carregando…</p>';
  const hist = await etqFetchKV(ETQ_CLOUD_HISTORICO);
  const itens = ((hist && hist.itens) || []).slice().sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || '')).slice(0, 200);
  box.innerHTML = itens.length ? `<div class="etq-hist-list">${itens.map(p => `
    <div class="etq-hist-row">
      <div>
        <strong>${escHtml(p.produto)}</strong>
        <div class="etq-hist-meta">Lote ${escHtml(p.lote)} · manip. ${etqFmtData(p.manipulacao)} · validade ${etqFmtData(p.validade)}</div>
        <div class="etq-hist-meta">${escHtml(p.criadoPor)} · ${p.status === 'cancelado' ? '✖ cancelado' : '🖨️ impresso'}</div>
      </div>
    </div>`).join('')}</div>` : '<p class="etq-hint">Nada arquivado.</p>';
}

async function etqReimprimir(pedidoId) {
  const p = etqState.pedidos.find(x => x.id === pedidoId);
  if (!p) return;
  if (etqUsbDevice) {
    await etqPrintPedido(p);
  } else {
    // Sem impressora neste aparelho: volta pra fila e a ponte do PC da loja imprime.
    await etqUpdatePedidos(l => {
      const x = l.find(i => i.id === pedidoId);
      if (x) { x.status = 'pendente'; x.zpl = etqBuildZPL(x); delete x.impressoEm; }
    });
    showToast('Etiqueta enviada pra fila de impressão ✓');
  }
  etqOpenHistorico();
}

// ── Modal genérico inline (reaproveita estilo .inv-modal) ─────
function etqShowInlineModal(html, wide) {
  let overlay = document.getElementById('etqInlineOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'etqInlineOverlay';
    overlay.className = 'inv-overlay';
    document.body.appendChild(overlay);
  }
  overlay.innerHTML = `<div class="inv-modal${wide ? ' etq-modal-wide' : ''}">${html}</div>`;
  overlay.classList.add('open');
}
function etqCloseInlineModal() {
  const overlay = document.getElementById('etqInlineOverlay');
  if (overlay) overlay.classList.remove('open');
}

// ── Impressão térmica (WebUSB + ZPL) ──────────────────────────
// Elgin L42DT: térmica direta, reconhece ZPL automaticamente, 203dpi.
// Rolo em uso: 60x40mm = 480x320 dots (8 dots/mm).
const ETQ_LABEL_WIDTH_DOTS  = 480;
const ETQ_LABEL_HEIGHT_DOTS = 320;

// Logo All Natural (cenoura) 48x90 dots, 1-bit — formato ^GFA: total,total,bytesPorLinha,hex
const ETQ_LOGO_GFA = "540,540,6,006000000000003800000000003C0000000000120000000000090000000000048000100000044000700000026000800000023001A0000001100140000001080240000000880480000000840C80000000440800000000461900000000621000000000231200000C002132004006003124020003001124048001C01164090000E018C81300003008C82200000808C84400002C0CD04C00001604D08800000B04D19800000584D110000004C6C22000000242E26000000162E640000000B3E4C000000093E4800000005949800000002949000000002D5300001CF015523FF83FF813763FF838100B640038300003640018300001EC0018300001C80018300001C80018300001D00018300001D00018300000E00018300000E00018300000E00018300000C00018300000C00018300000C00018300000C0001830007EFC00183001C007001830030001801830060000C01830060000401830060000401830060001401830020001C0183002000040183002000080183003000080183001000080183001000180183001800100183001800100183000800300183000800200183000C00200183000400200183000401C00183000601C00183000200400183000200C001830003008001830001008001830001E18001830001E10001830000810001830000810001830000C300018300004200038383004203FF83FF802603FF8100002400000000002400000000001C00000000001800000000001800000";

function etqBuildZPL(pedido) {
  const esc = s => String(s || '').replace(/[\^~]/g, '');
  const boxW = ETQ_LABEL_WIDTH_DOTS - 40; // margem de 20 dots nas duas bordas
  return [
    '^XA',
    '^CI28', // UTF-8 (acentos)
    `^PW${ETQ_LABEL_WIDTH_DOTS}`,
    `^LL${ETQ_LABEL_HEIGHT_DOTS}`,
    // ^FB permite nome longo quebrar em até 2 linhas em vez de estourar a borda
    `^FO20,14^A0N,30,30^FB${boxW},2,2,L,0^FD${esc(pedido.produto)}^FS`,
    `^FO20,92^A0N,22,22^FDLote: ${esc(pedido.lote)} · ${esc(etqArmazenamentoNome(pedido.armazenamento))}^FS`,
    `^FO20,120^A0N,22,22^FDManipulado: ${etqFmtDataBR(pedido.manipulacao)}^FS`,
    // quadro da validade: rótulo pequeno + data grande (data curta cabe com folga na largura)
    `^FO20,152^GB${boxW},62,3^FS`,
    `^FO34,172^A0N,22,22^FDVALIDADE^FS`,
    `^FO160,160^A0N,46,46^FD${etqFmtDataBR(pedido.validade)}^FS`,
    `^FO20,240^A0N,20,20^FDAll Natural - Batel · ${esc(pedido.criadoPor)}^FS`,
    `^FO412,222^GFA,${ETQ_LOGO_GFA}^FS`,
    '^XZ',
  ].join('\n');
}

function etqFmtDataBR(iso) {
  if (!iso) return '—';
  const [y,m,d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

async function etqPairPrinter() {
  if (!('usb' in navigator)) {
    showToast('Este navegador não suporta WebUSB (use Chrome/Edge)');
    return;
  }
  try {
    const device = await navigator.usb.requestDevice({ filters: [] });
    await device.open();
    if (device.configuration === null) await device.selectConfiguration(1);
    await device.claimInterface(0);
    etqUsbDevice = device;
    startEtiquetasPolling();
    showToast('Impressora pareada ✓');
    etqRenderHome();
  } catch (e) {
    showToast('Pareamento cancelado ou falhou');
  }
}

async function etqSendZPLToDevice(zpl) {
  if (!etqUsbDevice) return false;
  try {
    const data = new TextEncoder().encode(zpl);
    // endpoint OUT de impressoras USB costuma ser o 1 — ajustar se necessário ao testar no aparelho real
    await etqUsbDevice.transferOut(1, data);
    return true;
  } catch (e) {
    showToast('Erro ao imprimir — confira a conexão USB');
    return false;
  }
}

async function etqPrintPedido(pedido) {
  const zpl = etqBuildZPL(pedido);
  const ok = await etqSendZPLToDevice(zpl);
  if (ok) {
    await etqUpdatePedidos(l => {
      const x = l.find(i => i.id === pedido.id);
      if (x) { x.status = 'impresso'; x.impressoEm = new Date().toISOString(); delete x.zpl; }
    });
  }
  return ok;
}

// ── Estação: escuta pedidos pendentes e imprime sozinha ───────
// Só roda depois que a impressora for pareada neste aparelho (botão "Parear impressora").
function startEtiquetasPolling() {
  if (etqPollTimer) return;
  let ultimoStamp = null;
  etqPollTimer = setInterval(async () => {
    if (!etqUsbDevice) return;
    // Pergunta só "mudou?" (poucos bytes); baixa a fila só quando mudou ou se ficou pendente da última vez
    const stamp = await etqFetchStamp(ETQ_CLOUD_PEDIDOS);
    const temPendente = etqState.pedidos.some(p => p.status === 'pendente');
    if (stamp && stamp === ultimoStamp && !temPendente) return;
    ultimoStamp = stamp;
    const fresh = await etqFetchKV(ETQ_CLOUD_PEDIDOS);
    if (!fresh || !fresh.itens) return;
    etqState.pedidos = fresh.itens;
    const pendentes = etqState.pedidos.filter(p => p.status === 'pendente');
    for (const p of pendentes) {
      await etqPrintPedido(p);
    }
    const el = document.getElementById('etiquetasContent');
    if (el && getCurrentView && getCurrentView() === 'etiquetas') etqRenderHome();
  }, 8000);
}

// ═══════════════════════════════════════════════════════════════
// ── Gerenciar produtos (gerência): editar nome, criar, arquivar, ──
// ── e preço automático puxado das notas fiscais do estoque ───────
// ═══════════════════════════════════════════════════════════════

// O catálogo também é gravado por outros aparelhos (cadastro rápido) — re-lê antes de gravar.
async function etqUpdateCatalogo(mutate) {
  const fresh = await etqFetchKV(ETQ_CLOUD_CATALOGO);
  const lista = (fresh && fresh.itens) ? fresh.itens : etqState.catalogo;
  mutate(lista);
  etqState.catalogo = lista;
  await etqSaveKV(ETQ_CLOUD_CATALOGO, lista);
}

// Itens do estoque (contagem): onde as notas fiscais gravam o último preço pago
function etqItensEstoque() {
  const out = [];
  for (const section of SECTIONS) {
    if (section.key === 'RESUMO' || section.key === 'CMV') continue;
    for (const g of section.groups) for (const it of g.items) out.push({ s: section.key, n: it.name, u: it.unit || 'un' });
  }
  return out;
}

function etqEstoqueItem(ref) {
  if (!ref) return null;
  return etqItensEstoque().find(i => i.s === ref.s && i.n === ref.n) || null;
}

function etqNormUnidade(u) {
  u = normalizeForMatch(u || '');
  if (/^(kg|kgs|kilo|kilos|quilo|quilos)$/.test(u)) return 'kg';
  if (/^(l|lt|lts|litro|litros)$/.test(u)) return 'lt';
  if (/^(un|uni|unid|unids|unidade|unidades)$/.test(u)) return 'un';
  if (/^(mc|maco|macos)$/.test(u)) return 'mc';
  if (/^(pct|pacote|pacotes)$/.test(u)) return 'pct';
  return u;
}

// Preço do item: usa o da última nota SÓ quando o item está vinculado ao estoque E a unidade é a mesma
// (ex: alface é kg no catálogo mas pacote no estoque → o preço da nota é por pacote, não serve:
// fica o preço por kg manual/da planilha). Assim nunca se mistura kg com pacote.
function etqPrecoItem(item) {
  const est = etqEstoqueItem(item.estoqueRef);
  if (est && etqNormUnidade(est.u) === etqNormUnidade(item.unidade)) {
    const p = getLastPrice(est.s, est.n);
    if (p > 0) return { preco: p, unidade: item.unidade || 'un', origem: 'nota' };
  }
  if (item.preco != null) return { preco: item.preco, unidade: item.unidade || 'un', origem: 'manual' };
  return { preco: null, unidade: item.unidade || 'un', origem: null };
}

// Vínculo automático só quando o nome é idêntico (ignora maiúsculas/acentos). Retorna true se vinculou.
function etqAutoVincularItem(item) {
  if (item.estoqueRef || item.vinculoManual === false) return false;
  const alvo = normalizeForMatch(item.nome);
  const achou = etqItensEstoque().find(i => normalizeForMatch(i.n) === alvo);
  if (!achou) return false;
  item.estoqueRef = { s: achou.s, n: achou.n };
  return true;
}
function etqAutoVincularTodos() {
  let mudou = false;
  for (const it of etqState.catalogo) if (it.ativo !== false && etqAutoVincularItem(it)) mudou = true;
  return mudou;
}

function etqOpenGerenciar(filtro) {
  const q = normalizeForMatch(filtro || '');
  const itens = etqState.catalogo
    .filter(i => i.ativo !== false && (!q || normalizeForMatch(i.nome).includes(q)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, 60);
  const linhas = itens.map(i => {
    const pr = etqPrecoItem(i);
    const precoTxt = pr.preco != null
      ? `R$ ${fmt(pr.preco)}/${escHtml(pr.unidade)} · ${pr.origem === 'nota' ? 'última nota' : 'manual'}`
      : 'sem preço';
    return `
      <div class="etq-hist-row" style="cursor:pointer" onclick="etqOpenEditarProduto('${i.id}')">
        <div>
          <strong>${escHtml(i.nome)}</strong>${i.pendenteRevisao ? ' <em class="etq-badge-revisar">revisar</em>' : ''}
          <div class="etq-hist-meta">${escHtml(etqCategoriaById(i.cat).nome)} · ${precoTxt}</div>
        </div>
        <span style="color:#9ca3af">›</span>
      </div>`;
  }).join('');
  etqShowInlineModal(`
    <h2>Gerenciar produtos</h2>
    <button class="inv-modal-btn" style="margin-bottom:10px" onclick="etqOpenEditarProduto(null)">+ Novo produto</button>
    <div class="nota-field"><input id="etqGerBusca" type="text" placeholder="🔍 Buscar..." value="${escHtml(filtro || '')}" autocomplete="off"
         onchange="etqOpenGerenciar(this.value)"></div>
    <div class="etq-hist-list">${linhas || '<p class="etq-hint">Nenhum produto.</p>'}</div>
    <button class="inv-modal-cancel" onclick="etqCloseInlineModal()">Fechar</button>
  `, true);
}

function etqOpenEditarProduto(itemId) {
  const item = itemId ? etqState.catalogo.find(i => i.id === itemId) : null;
  const novo = !item;
  const grupos = (typeof ETQ_GRUPOS_DEFAULT !== 'undefined') ? ETQ_GRUPOS_DEFAULT : [];
  const grupoOpts = grupos.map(g => `<option value="${g.id}" ${item && (item.grupo || 'outros') === g.id ? 'selected' : ''}>${g.icon} ${escHtml(g.nome)}</option>`).join('');
  const catOpts = etqState.categorias.map(c => `<option value="${c.id}" ${item && item.cat === c.id ? 'selected' : ''}>${escHtml(c.nome)}</option>`).join('');
  const nomes = [...new Set(etqItensEstoque().map(i => i.n))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const datalist = nomes.map(n => `<option value="${escHtml(n)}">`).join('');
  const refNome = item && item.estoqueRef ? item.estoqueRef.n : '';
  const pr = item ? etqPrecoItem(item) : null;
  const estVinc = item ? etqEstoqueItem(item.estoqueRef) : null;
  const dicaUn = (estVinc && etqNormUnidade(estVinc.u) !== etqNormUnidade(item.unidade))
    ? `<p style="font-size:12px;color:#b45309;margin:2px 0 8px">No estoque este item é contado em <strong>${escHtml(estVinc.u)}</strong> e aqui o preço é por <strong>${escHtml(item.unidade || 'un')}</strong>. Como as unidades são diferentes, o preço das notas não é usado — vale o preço manual.</p>` : '';

  etqShowInlineModal(`
    <h2>${novo ? 'Novo produto' : 'Editar produto'}</h2>
    <input type="hidden" id="etqEdId" value="${item ? item.id : ''}">
    <div class="nota-field"><label>Nome</label>
      <input id="etqEdNome" type="text" value="${escHtml(item ? item.nome : '')}" autocomplete="off" ${novo ? 'onchange="etqEdSugerir()"' : ''}></div>
    <div class="nota-field"><label>Grupo</label><select id="etqEdGrupo" class="inv-select-linha">${grupoOpts}</select></div>
    <div class="nota-field"><label>Categoria de validade</label><select id="etqEdCat" class="inv-select-linha">${catOpts}</select></div>
    <div class="nota-field"><label>Unidade do preço (kg, un, litro...)</label>
      <input id="etqEdUnidade" type="text" value="${escHtml(item ? (item.unidade || 'un') : 'kg')}" autocomplete="off"></div>
    <div class="nota-field"><label>Preço manual (R$) <span style="font-weight:400;color:#9ca3af">— usado se não houver nota</span></label>
      <input id="etqEdPreco" type="text" inputmode="decimal" value="${item && item.preco != null ? item.preco : ''}" placeholder="Ex: 18,00" autocomplete="off"></div>
    <div class="nota-field"><label>Item do estoque (puxa o preço das notas)</label>
      <input id="etqEdEstoque" list="etqEdEstoqueList" type="text" value="${escHtml(refNome)}" placeholder="Digite pra buscar no estoque" autocomplete="off">
      <datalist id="etqEdEstoqueList">${datalist}</datalist></div>
    ${dicaUn}
    ${pr && pr.preco != null ? `<p style="font-size:12px;color:#6b7280;margin:2px 0 8px">Preço em uso agora: <strong>R$ ${fmt(pr.preco)}/${escHtml(pr.unidade)}</strong> (${pr.origem === 'nota' ? 'última nota' : 'manual'})</p>` : ''}
    <button class="inv-modal-btn" onclick="etqSalvarProduto()">Salvar</button>
    ${novo ? '' : '<button class="inv-modal-cancel" style="color:#dc2626" onclick="etqArquivarProduto()">Remover produto</button>'}
    <button class="inv-modal-cancel" onclick="etqOpenGerenciar()">Voltar</button>
  `, true);
}

function etqEdSugerir() {
  const nome = document.getElementById('etqEdNome').value.trim();
  if (!nome) return;
  const s = etqAutoCategorizar(nome);
  document.getElementById('etqEdCat').value = s.cat;
  document.getElementById('etqEdGrupo').value = s.grupo;
  const alvo = normalizeForMatch(nome);
  const achou = etqItensEstoque().find(i => normalizeForMatch(i.n) === alvo);
  if (achou) document.getElementById('etqEdEstoque').value = achou.n;
}

async function etqSalvarProduto() {
  const id    = document.getElementById('etqEdId').value || null;
  const nome  = document.getElementById('etqEdNome').value.trim();
  const grupo = document.getElementById('etqEdGrupo').value;
  const cat   = document.getElementById('etqEdCat').value;
  const precoNum = parseFloat(document.getElementById('etqEdPreco').value.replace(',', '.'));
  const unidade = document.getElementById('etqEdUnidade').value.trim() || 'un';
  const refNome = document.getElementById('etqEdEstoque').value.trim();
  if (!nome) { showToast('Digite o nome'); return; }

  let ref = null, semVinculo = false;
  if (refNome) {
    const est = etqItensEstoque().find(i => i.n === refNome);
    if (!est) { showToast('Item do estoque não encontrado — escolha da lista'); return; }
    ref = { s: est.s, n: est.n };
  } else if (id) {
    semVinculo = true; // gerência tirou o vínculo de propósito: não revincular sozinho
  }

  await etqUpdateCatalogo(l => {
    let x = id ? l.find(i => i.id === id) : null;
    if (!x) {
      const slug = nome.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      x = { id: 'adm_' + slug + '_' + Date.now().toString(36), origem: 'cadastro_gerencia' };
      l.push(x);
    }
    x.nome = nome; x.grupo = grupo; x.cat = cat; x.unidade = unidade;
    x.preco = precoNum > 0 ? precoNum : null;
    x.pendenteRevisao = false;
    if (ref) { x.estoqueRef = ref; delete x.vinculoManual; }
    else { delete x.estoqueRef; if (semVinculo) x.vinculoManual = false; }
    if (!id) etqAutoVincularItem(x);
  });
  showToast('Produto salvo ✓');
  etqOpenGerenciar();
  etqRenderHome();
}

async function etqArquivarProduto() {
  const id = document.getElementById('etqEdId').value;
  const item = etqState.catalogo.find(i => i.id === id);
  if (!item) return;
  if (!confirm('Remover "' + item.nome + '" do catálogo? As etiquetas já impressas continuam no histórico.')) return;
  await etqUpdateCatalogo(l => { const x = l.find(i => i.id === id); if (x) x.ativo = false; });
  showToast('Produto removido');
  etqOpenGerenciar();
  etqRenderHome();
}
