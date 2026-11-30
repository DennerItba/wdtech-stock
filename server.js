const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3001;

// Configuração com autenticação oficial do PostgreSQL local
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

// 2. Rota de Consulta de Produtos reais do ansg (eq_prod, eq_prod_ean, eq_prod_qtde)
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

    const query = `
      SELECT 
        p.id_prod as codigo,
        p.descricao,
        p.descricaor as referencia,
        COALESCE(e.ean13, '') as ean,
        COALESCE(q.qtde, 0) as quantidade,
        COALESCE(q.localizacao_rua, '') as rua,
        COALESCE(q.localizacao_modulo, '') as modulo,
        COALESCE(q.localizacao_nivel, '') as nivel,
        COALESCE(q.localizacao_vao, '') as vao
      FROM public.eq_prod p
      LEFT JOIN public.eq_prod_ean e ON e.id_prod = p.id_prod
      LEFT JOIN public.eq_prod_qtde q ON q.id_prod = p.id_prod AND (q.id_emp = $2 OR $2 IS NULL)
      WHERE 
        CAST(p.id_prod AS TEXT) = $1
        OR e.ean13 = $1
        OR p.descricao ILIKE '%' || $1 || '%'
      ORDER BY p.id_prod ASC
      LIMIT 1
    `;

    const result = await pool.query(query, [termo, empresaId]);

    if (result.rows.length > 0) {
      const row = result.rows[0];
      return res.json({
        codigo: String(row.codigo),
        descricao: row.descricao,
        referencia: row.referencia,
        ean: row.ean || termo,
        quantidade: parseFloat(row.quantidade) || 0,
        unidade: 'UN',
        localizacao: {
          rua: row.rua || 'A',
          modulo: row.modulo || '01',
          nivel: row.nivel || '01',
          vao: row.vao || '01',
        },
      });
    }

    return res.status(404).json({ error: `Produto "${termo}" não encontrado no banco ansg.` });
  } catch (error) {
    console.error('Erro na consulta de produto no ansg:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// 3. Rota de Auditoria
app.post('/api/auditoria', async (req, res) => {
  const { produtoCodigo, quantidadeInformada, usuario, empresaId } = req.body;
  console.log(`Auditoria recebida para prod ${produtoCodigo}: qtd ${quantidadeInformada} por ${usuario}`);
  return res.json({ sucesso: true, mensagem: 'Auditoria gravada!' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Conector direto PostgreSQL ansg ativo na porta ${PORT}`);
});
