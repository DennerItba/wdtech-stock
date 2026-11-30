const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3001;

const pools = {};

function getPool(host, database, user = 'postgres', password = 'atma123@#$') {
  const cleanHost = (!host || host === 'localhost' || host === '127.0.0.1') ? '127.0.0.1' : host;
  const cleanDb = database || 'ansg';
  const cleanUser = user || 'postgres';
  const key = `${cleanHost}_${cleanDb}_${cleanUser}`;

  if (!pools[key]) {
    pools[key] = new Pool({
      host: cleanHost,
      port: 5432,
      database: cleanDb,
      user: cleanUser,
      password: password || 'atma123@#$',
      connectionTimeoutMillis: 5000,
      application_name: 'ANSETUP',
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

    // Passo 1: Localiza com precisão o id_prod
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

    const idProd = idResult.rows[0].id_prod;

    // Passo 2: Busca dados cadastrais e saldo real em eq_prod_qtde da empresa selecionada
    const detailQuery = `
      SELECT 
        p.id_prod,
        p.descricao,
        p.cd_auxiliar,
        COALESCE(u.sigla, 'UN') as unidade,
        COALESCE(
          (SELECT e.ean13 FROM public.eq_prod_ean e WHERE e.id_prod = p.id_prod ORDER BY e.id_prod_ean ASC LIMIT 1),
          ''
        ) as ean13,
        COALESCE(
          (SELECT r.codigo FROM public.eq_prod_ref r WHERE r.id_prod = p.id_prod ORDER BY r.id_prod_ref ASC LIMIT 1),
          ''
        ) as referencia,
        COALESCE(
          (SELECT q.qtde FROM public.eq_prod_qtde q WHERE q.id_prod = p.id_prod AND q.id_emp = $2 LIMIT 1),
          (SELECT q.qtde FROM public.eq_prod_qtde q WHERE q.id_prod = p.id_prod LIMIT 1),
          0
        ) as qtde
      FROM public.eq_prod p
      LEFT JOIN public.tb_unid u ON u.id_unid = p.id_unid_v
      WHERE p.id_prod = $1
    `;

    const detailResult = await pool.query(detailQuery, [idProd, empresaId]);
    const prod = detailResult.rows[0];

    return res.json({
      codigo: String(prod.id_prod),
      descricao: prod.descricao,
      cdAuxiliar: prod.cd_auxiliar || '',
      referencia: prod.referencia || '',
      ean: prod.ean13 || '',
      quantidade: parseFloat(prod.qtde) || 0,
      unidade: prod.unidade || 'UN',
    });
  } catch (error) {
    console.error('Erro na consulta por id_prod no ansg:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// 3. Rota de Auditoria com ATUALIZAÇÃO DIRETA NO BANCO ANSG
// Cria a sessão transacional compatível com o ANSG (ANSETUP / vtransacion_temp)
// Atualiza o saldo real em eq_prod_qtde e alimenta eq_audit_prod
app.post('/api/auditoria', async (req, res) => {
  const { produtoCodigo, quantidadeInformada, empresaId, banco, host } = req.body;
  const dbHost = host || '127.0.0.1';
  const database = banco || 'ansg';

  const idProd = parseInt(produtoCodigo, 10);
  const novaQtde = parseFloat(quantidadeInformada);
  const empId = parseInt(empresaId || '1', 10);

  if (isNaN(idProd) || isNaN(novaQtde)) {
    return res.status(400).json({ error: 'Código ou quantidade inválida.' });
  }

  const pool = getPool(dbHost, database);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query("SET application_name = 'ANSETUP'");
    
    // Tabela temporária de auditoria requerida pela trigger fun_trg_gerar_log do ANSG
    await client.query(`
      CREATE TEMP TABLE IF NOT EXISTS vtransacion_temp (
        guid varchar,
        id_usr int,
        ds_usr varchar,
        provider varchar,
        metodo varchar,
        db_host varchar,
        db_user varchar,
        db_password varchar,
        db_name varchar,
        db_port varchar
      ) ON COMMIT DROP;
    `);

    await client.query(`
      DELETE FROM vtransacion_temp;
      INSERT INTO vtransacion_temp 
      VALUES ('WDTECH-ESTOQUE', 1, 'OPERADOR', 'WDTECH', 'AuditoriaEstoque', '127.0.0.1', 'postgres', 'atma123@#$', 'ansg', '5432');
    `);

    // 1. Obter quantidade atual do produto antes da alteração
    const saldoAtualRes = await client.query(
      `SELECT qtde FROM public.eq_prod_qtde WHERE id_prod = $1 AND id_emp = $2 LIMIT 1`,
      [idProd, empId]
    );

    const qtdeAnterior = saldoAtualRes.rows.length > 0 ? parseFloat(saldoAtualRes.rows[0].qtde) : 0;

    // 2. Atualizar ou inserir saldo real em eq_prod_qtde
    if (saldoAtualRes.rows.length > 0) {
      await client.query(
        `UPDATE public.eq_prod_qtde 
         SET qtde = $1, dt_hr_ult_alteracao = NOW() 
         WHERE id_prod = $2 AND id_emp = $3`,
        [novaQtde, idProd, empId]
      );
    } else {
      await client.query(
        `INSERT INTO public.eq_prod_qtde (id_prod, id_emp, id_tipo_estoque, qtde, dt_hr_ult_alteracao)
         VALUES ($1, $2, 1, $3, NOW())`,
        [idProd, empId, novaQtde]
      );
    }

    // 3. Registrar auditoria em eq_audit_prod (histórico oficial do ERP ANSG)
    try {
      const auditNextIdRes = await client.query(
        `SELECT COALESCE(MAX(id_audit_prod), 0) + 1 as next_id FROM public.eq_audit_prod`
      );
      const nextAuditId = auditNextIdRes.rows[0].next_id;

      await client.query(
        `INSERT INTO public.eq_audit_prod 
         (id_audit_prod, id_audit, id_prod, id_tipo_estoque, qtde, qtde_a, dt_auditoria, hr_auditoria)
         VALUES ($1, 1, $2, 1, $3, $4, CURRENT_DATE, CURRENT_TIME)`,
        [nextAuditId, idProd, novaQtde, qtdeAnterior]
      );
    } catch (auditErr) {
      console.warn('Aviso: eq_audit_prod:', auditErr.message);
    }

    await client.query('COMMIT');

    console.log(`✅ [AUDITORIA ANSG SUCESSO] id_prod: ${idProd} atualizado para ${novaQtde} (Anterior: ${qtdeAnterior}) na Empresa ${empId}`);

    return res.json({
      sucesso: true,
      mensagem: `Estoque do produto ${idProd} atualizado para ${novaQtde} no banco ANSG com sucesso!`,
      id_prod: idProd,
      qtde_anterior: qtdeAnterior,
      qtde_nova: novaQtde,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Erro na transação de auditoria:', err);
    return res.status(500).json({ error: `Erro no PostgreSQL ANSG: ${err.message}` });
  } finally {
    client.release();
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Conector direto PostgreSQL ansg ativo na porta ${PORT}`);
});
