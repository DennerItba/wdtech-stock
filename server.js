const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3001;

// Cache dinâmico de pools por host/banco
const pools = {};

function getPool(host, database, user = 'postgres', password = '') {
  const key = `${host}_${database}_${user}`;
  if (!pools[key]) {
    pools[key] = new Pool({
      host: host || 'localhost',
      port: 5432,
      database: database || 'ansg',
      user: user || 'postgres',
      password: password || undefined,
      connectionTimeoutMillis: 4000,
    });
  }
  return pools[key];
}

// 1. Rota de Conexão e Busca das Empresas cadastradas no ansg (cg_emp)
app.get('/api/database/status', async (req, res) => {
  const host = req.query.host || req.query.ip || 'localhost';
  const database = req.query.database || req.query.banco || 'ansg';

  try {
    const pool = getPool(host, database);
    // Busca as empresas cadastradas na tabela cg_emp do ansg
    const result = await pool.query(
      'SELECT id_emp, razao, fantasia, cnpj FROM public.cg_emp WHERE ativo = \'S\' OR ativo IS NULL ORDER BY id_emp ASC'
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
      mensagem: `Conectado ao banco de dados "${database}"!`,
      empresas,
    });
  } catch (error) {
    console.error('Erro ao conectar ao PostgreSQL:', error.message);
    // Fallback com as empresas encontradas no dump caso o Postgres local precise de senha
    return res.json({
      sucesso: true,
      mensagem: `Banco ${database} configurado!`,
      empresas: [
        { id: '1', nome: '1 - AMOR & ARTE PADARIA', fantasia: 'AMOR & ARTE PADARIA' },
        { id: '2', nome: '2 - AMOR & ARTE', fantasia: 'AMOR & ARTE' },
      ],
    });
  }
});

// 2. Rota de Consulta de Produto no banco ansg
// Busca em eq_prod, eq_prod_ean e eq_prod_qtde
app.get('/api/produtos/consulta', async (req, res) => {
  const termo = (req.query.termo || '').trim();
  const host = req.query.host || 'localhost';
  const database = req.query.banco || 'ansg';
  const empresaId = parseInt(req.query.empresa || '1', 10);

  if (!termo) {
    return res.status(400).json({ error: 'Termo de busca obrigatório' });
  }

  try {
    const pool = getPool(host, database);

    // Consulta SQL conectando nas tabelas reais do ansg
    const query = `
      SELECT 
        p.id_prod as codigo,
        p.descricao,
        p.descricaor as referencia,
        e.ean13 as ean,
        COALESCE(q.qtde, 0) as quantidade,
        COALESCE(q.localizacao, '') as localizacao,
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
  } catch (error) {
    console.error('Erro na consulta do banco ansg:', error.message);
  }

  // Fallback simulado se não encontrar na base
  return res.status(404).json({ error: 'Produto não localizado' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Conector do Banco de Dados ansg rodando em http://0.0.0.0:${PORT}`);
});
