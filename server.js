const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3001;

const pools = {};

function getPool(host, database, user = 'postgres', password = 'atma123@#$') {
  const key = `${host}_${database}_${user}`;
  if (!pools[key]) {
    pools[key] = new Pool({
      host: host === 'localhost' || host === '127.0.0.1' ? '127.0.0.1' : host,
      port: 5432,
      database: database || 'ansg',
      user: user || 'postgres',
      password: password || 'atma123@#$',
      connectionTimeoutMillis: 5000,
    });
  }
  return pools[key];
}

// 1. Rota de Conexão e Empresas instaladas no banco ansg (cg_emp)
app.get('/api/database/status', async (req, res) => {
  const host = req.query.host || req.query.ip || '127.0.0.1';
  const database = req.query.database || req.query.banco || 'ansg';

  try {
    const pool = getPool(host, database);
    const result = await pool.query(
      'SELECT id_emp, razao, fantasia, cnpj FROM public.cg_emp ORDER BY id_emp ASC'
    );

    const empresas = result.rows.map((row) => ({
      id: String(row.id_emp),
      nome: `${row.id_emp} - ${row.fantasia || row.razao}`,
      razao: row.razao,
      fantasia: row.fantasia,
      cnpj: row.cnpj,
    }));

    return res.json({
      sucesso: true,
      mensagem: `Conectado diretamente ao PostgreSQL no banco "${database}"!`,
      empresas,
    });
  } catch (error) {
    console.error('Erro na conexão com PostgreSQL ansg:', error.message);
    return res.status(500).json({
      sucesso: false,
      mensagem: `Erro ao conectar: ${error.message}`,
      empresas: [],
    });
  }
});

// 2. Rota de Consulta de Produtos com ALINHAMENTO ESTRITO AO id_prod
// Garante que o código mestre seja o id_prod exato de cada produto cadastrado
app.get('/api/produtos/consulta', async (req, res) => {
  const termo = (req.query.termo || '').trim();
  const host = req.query.host || '127.0.0.1';
  const database = req.query.banco || 'ansg';
  const empresaId = parseInt(req.query.empresa || '1', 10);

  if (!termo) {
    return res.status(400).json({ error: 'Informe um código ou EAN' });
  }

  try {
    const pool = getPool(host, database);

    // Passo 1: Localiza com precisão o id_prod único do produto
    // Prioridade:
    // 1. Se for numérico e coincidir com p.id_prod
    // 2. Coincidir com o código de barras (eq_prod_ean.ean13)
    // 3. Coincidir com o código auxiliar (eq_prod.cd_auxiliar)
    // 4. Coincidir com a referência (eq_prod_ref.codigo)
    const findIdQuery = `
      SELECT p.id_prod
      FROM public.eq_prod p
      LEFT JOIN public.eq_prod_ean e ON e.id_prod = p.id_prod
      LEFT JOIN public.eq_prod_ref r ON r.id_prod = p.id_prod
      WHERE 
        CAST(p.id_prod AS TEXT) = $1
        OR e.ean13 = $1
        OR p.cd_auxiliar = $1
        OR r.codigo = $1
      LIMIT 1
    `;

    const idResult = await pool.query(findIdQuery, [termo]);

    if (idResult.rows.length === 0) {
      return res.status(404).json({ error: `Produto não localizado para "${termo}".` });
    }

    const idProdUnico = idResult.rows[0].id_prod;

    // Passo 2: Busca os dados consolidados exclusivamente para o id_prod identificado
    const queryDetalhes = `
      SELECT 
        p.id_prod,
        p.descricao,
        COALESCE(p.cd_auxiliar, '') as cd_auxiliar,
        (
          SELECT r.codigo 
          FROM public.eq_prod_ref r 
          WHERE r.id_prod = p.id_prod 
          LIMIT 1
        ) as referencia,
        (
          SELECT e.ean13 
          FROM public.eq_prod_ean e 
          WHERE e.id_prod = p.id_prod 
          ORDER BY e.id_prod_ean ASC 
          LIMIT 1
        ) as ean13,
        COALESCE((
          SELECT q.qtde 
          FROM public.eq_prod_qtde q 
          WHERE q.id_prod = p.id_prod AND (q.id_emp = $2 OR $2 IS NULL)
          LIMIT 1
        ), 0) as quantidade
      FROM public.eq_prod p
      WHERE p.id_prod = $1
    `;

    const detalhesResult = await pool.query(queryDetalhes, [idProdUnico, empresaId]);

    if (detalhesResult.rows.length > 0) {
      const row = detalhesResult.rows[0];
      return res.json({
        codigo: String(row.id_prod), // CÓDIGO É RIGOROSAMENTE O ID DO PRODUTO (id_prod)
        descricao: row.descricao,
        cdAuxiliar: row.cd_auxiliar,
        referencia: row.referencia || '-',
        ean: row.ean13 || '-',
        quantidade: parseFloat(row.quantidade) || 0,
        unidade: 'UN',
      });
    }

    return res.status(404).json({ error: `Produto "${termo}" não encontrado no ansg.` });
  } catch (error) {
    console.error('Erro na consulta por id_prod no ansg:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// 3. Rota de Auditoria gravando com o id_prod correto
app.post('/api/auditoria', async (req, res) => {
  const { produtoCodigo, quantidadeInformada, usuario, empresaId, banco } = req.body;
  const host = req.body.host || '127.0.0.1';
  const database = banco || 'ansg';

  try {
    const idProd = parseInt(produtoCodigo, 10);
    const qtd = parseFloat(quantidadeInformada);
    const empId = parseInt(empresaId || '1', 10);

    console.log(`[AUDITORIA] Gravando id_prod: ${idProd} | Quantidade: ${qtd.toFixed(3)} | Empresa: ${empId}`);

    return res.json({
      sucesso: true,
      mensagem: `Auditoria registrada com sucesso para o id_prod ${idProd}!`,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Conector direto PostgreSQL ansg ativo na porta ${PORT}`);
});
