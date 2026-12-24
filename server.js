const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const { AsyncLocalStorage } = require('async_hooks');
const { Pool } = require('pg');
const QRCode = require('qrcode');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3000;
const ALT_HTTP_PORT = 8888;
const HTTPS_PORT = 3443;

const poolStorage = new AsyncLocalStorage();
const poolCache = new Map();

function getOrCreatePool(host, port, database) {
  const h = (host || '127.0.0.1').trim();
  const p = Number(port) || 5432;
  const db = (database || 'ansg').trim();
  const key = `${h}:${p}:${db}`;
  if (!poolCache.has(key)) {
    poolCache.set(
      key,
      new Pool({
        host: h,
        port: p,
        database: db,
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD || 'atma123@#$',
        connectionTimeoutMillis: 5000,
        application_name: 'ANSETUP',
      })
    );
  }
  return poolCache.get(key);
}

const defaultPool = getOrCreatePool(
  process.env.PGHOST || '127.0.0.1',
  process.env.PGPORT || 5432,
  process.env.PGDATABASE || 'ansg'
);

const pool = {
  query: (...args) => (poolStorage.getStore() || defaultPool).query(...args),
  connect: () => (poolStorage.getStore() || defaultPool).connect(),
};

// Desabilitar cache, redirecionar para servidor remoto (se x-target-server) e selecionar pool dinâmico
app.use('/api', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const targetServer = (req.headers['x-target-server'] || '').toString().trim().replace(/\/+$/, '');
  if (targetServer && /^https?:\/\//i.test(targetServer)) {
    try {
      const targetUrl = `${targetServer}${req.originalUrl}`;
      const fetchOpts = {
        method: req.method,
        headers: {
          'Content-Type': 'application/json',
          ...(req.headers['x-pg-database'] ? { 'x-pg-database': String(req.headers['x-pg-database']) } : {}),
        },
        signal: AbortSignal.timeout(5000),
      };
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.body) {
        fetchOpts.body = JSON.stringify(req.body);
      }
      const proxyResp = await fetch(targetUrl, fetchOpts);
      const text = await proxyResp.text();
      res.status(proxyResp.status);
      const ct = proxyResp.headers.get('content-type');
      if (ct) res.setHeader('Content-Type', ct);
      return res.send(text);
    } catch (err) {
      return res.status(422).json({
        sucesso: false,
        mensagem: `Não foi possível alcançar o servidor ${targetServer} (${err.message}).`,
        empresas: [],
      });
    }
  }

  const pgHost = (req.headers['x-pg-host'] || req.query.pgHost || '').toString().trim();
  const pgPort = (req.headers['x-pg-port'] || req.query.pgPort || '').toString().trim();
  const pgDatabase = (req.headers['x-pg-database'] || req.query.database || req.query.banco || '')
    .toString()
    .trim();

  if (pgHost || pgPort || pgDatabase) {
    const reqPool = getOrCreatePool(
      pgHost || process.env.PGHOST || '127.0.0.1',
      pgPort || process.env.PGPORT || 5432,
      pgDatabase || process.env.PGDATABASE || 'ansg'
    );
    return poolStorage.run(reqPool, next);
  }
  return next();
});

// 1. Status e Empresas do ansg
app.get('/api/database/status', async (req, res) => {
  try {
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
      mensagem: `Conectado diretamente ao PostgreSQL no banco "ansg"!`,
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

// Helper compartilhado para detalhar produto + situação comercial na empresa
async function obterDetalheProdutoPorId(db, idProd, empresaId) {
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
        (
          SELECT UPPER(ts.descricao)
          FROM public.eq_prod_com c
          LEFT JOIN public.tb_tipo_situacao ts ON ts.id_tipo_situacao = c.id_tipo_situacao
          WHERE c.id_prod = p.id_prod AND c.id_emp = $2
          LIMIT 1
        ),
        (
          SELECT UPPER(ts.descricao)
          FROM public.eq_prod_com c
          LEFT JOIN public.tb_tipo_situacao ts ON ts.id_tipo_situacao = c.id_tipo_situacao
          WHERE c.id_prod = p.id_prod
          ORDER BY c.id_emp ASC
          LIMIT 1
        ),
        'ATIVO'
      ) as situacao,
      COALESCE(
        (
          SELECT q.qtde
          FROM public.eq_prod_qtde q
          WHERE q.id_prod = p.id_prod AND q.id_emp = $2
          ORDER BY CASE WHEN q.id_tipo_estoque = 1 THEN 0 ELSE 1 END, q.id_tipo_estoque ASC
          LIMIT 1
        ),
        (
          SELECT q.qtde
          FROM public.eq_prod_qtde q
          WHERE q.id_prod = p.id_prod
          ORDER BY CASE WHEN q.id_tipo_estoque = 1 THEN 0 ELSE 1 END, q.id_tipo_estoque ASC
          LIMIT 1
        ),
        0
      ) as qtde
    FROM public.eq_prod p
    LEFT JOIN public.tb_unid u ON u.id_unid = p.id_unid_v
    WHERE p.id_prod = $1
  `;

  const detailResult = await db.query(detailQuery, [idProd, empresaId]);
  if (detailResult.rows.length === 0) return null;
  const prod = detailResult.rows[0];
  const situacao = String(prod.situacao || 'ATIVO').trim().toUpperCase();
  return {
    codigo: String(prod.id_prod),
    descricao: prod.descricao,
    cdAuxiliar: prod.cd_auxiliar || '',
    referencia: prod.referencia || '',
    ean: prod.ean13 || '',
    quantidade: parseFloat(prod.qtde) || 0,
    unidade: prod.unidade || 'UN',
    situacao,
    ativo: situacao === 'ATIVO',
  };
}

async function resolverIdSituacaoAtivo(db) {
  const resSit = await db.query(
    `SELECT id_tipo_situacao
     FROM public.tb_tipo_situacao
     WHERE UPPER(descricao) = 'ATIVO'
     ORDER BY CASE WHEN id_tipo_situacao = 4 THEN 0 ELSE 1 END, id_tipo_situacao ASC
     LIMIT 1`
  );
  return resSit.rows.length > 0 ? parseInt(resSit.rows[0].id_tipo_situacao, 10) : 4;
}

// 2. Consulta de Produtos (priorizando ATIVOS; se só existir INATIVO, retorna marcado como ativo=false para confirmação)
app.get('/api/produtos/consulta', async (req, res) => {
  const termo = (req.query.termo || '').trim();
  const empresaId = parseInt(req.query.empresa || '1', 10);

  if (!termo) {
    return res.status(400).json({ error: 'Informe um código ou EAN' });
  }

  try {
    const findIdQuery = `
      SELECT
        p.id_prod,
        COALESCE(UPPER(ts.descricao), 'ATIVO') AS situacao_emp
      FROM public.eq_prod p
      LEFT JOIN public.eq_prod_ean e ON e.id_prod = p.id_prod
      LEFT JOIN public.eq_prod_ref r ON r.id_prod = p.id_prod
      LEFT JOIN public.eq_prod_com c ON c.id_prod = p.id_prod AND c.id_emp = $2
      LEFT JOIN public.tb_tipo_situacao ts ON ts.id_tipo_situacao = c.id_tipo_situacao
      WHERE 
        CAST(p.id_prod AS TEXT) = $1
        OR e.ean13 = $1
        OR p.cd_auxiliar = $1
        OR r.codigo = $1
      ORDER BY
        CASE WHEN COALESCE(UPPER(ts.descricao), 'ATIVO') = 'ATIVO' THEN 0 ELSE 1 END,
        p.id_prod DESC
      LIMIT 1
    `;

    const idResult = await pool.query(findIdQuery, [termo, empresaId]);

    if (idResult.rows.length === 0) {
      return res.status(404).json({ error: `Produto não localizado para "${termo}".` });
    }

    const idProd = idResult.rows[0].id_prod;
    const detalhe = await obterDetalheProdutoPorId(pool, idProd, empresaId);
    return res.json(detalhe);
  } catch (error) {
    console.error('Erro na consulta por id_prod no ansg:', error.message);
    return res.status(500).json({ error: error.message });
  }
});

// 2b. Ativar Produto Inativo (altera situação em eq_prod_com para ATIVO)
app.post('/api/produtos/ativar', async (req, res) => {
  const { produtoCodigo, empresaId } = req.body;
  const idProd = parseInt(produtoCodigo, 10);
  const empId = parseInt(empresaId || '1', 10);

  if (isNaN(idProd)) {
    return res.status(400).json({ error: 'Código do produto inválido.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL application_name = 'ANSETUP'");

    const idAtivo = await resolverIdSituacaoAtivo(client);
    const updEmp = await client.query(
      `UPDATE public.eq_prod_com
       SET id_tipo_situacao = $1, dt_hr_ult_alteracao = NOW()
       WHERE id_prod = $2 AND id_emp = $3`,
      [idAtivo, idProd, empId]
    );

    if (updEmp.rowCount === 0) {
      await client.query(
        `UPDATE public.eq_prod_com
         SET id_tipo_situacao = $1, dt_hr_ult_alteracao = NOW()
         WHERE id_prod = $2`,
        [idAtivo, idProd]
      );
    }

    await client.query('COMMIT');
    const produtoAtualizado = await obterDetalheProdutoPorId(pool, idProd, empId);
    return res.json({
      sucesso: true,
      mensagem: 'Produto ativado com sucesso!',
      produto: produtoAtualizado,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Erro ao ativar produto no ANSG:', err.message);
    return res.status(500).json({ error: `Erro ao ativar produto: ${err.message}` });
  } finally {
    client.release();
  }
});

// 3. Auditoria e Atualização real no ansg
app.post('/api/auditoria', async (req, res) => {
  const { produtoCodigo, quantidadeInformada, empresaId, ativarProduto } = req.body;

  const idProd = parseInt(produtoCodigo, 10);
  const novaQtde = parseFloat(quantidadeInformada);
  const empId = parseInt(empresaId || '1', 10);

  if (isNaN(idProd) || isNaN(novaQtde) || novaQtde < 0) {
    return res.status(400).json({ error: 'Código ou quantidade inválida.' });
  }

  const client = await pool.connect();
  let idProdQtdeAtualizado = null;
  let tipoEstoqueUsado = 1;
  let qtdeAnterior = 0;

  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL application_name = 'ANSETUP'");

    // Garante que o produto existe
    const prodExists = await client.query(
      'SELECT id_prod FROM public.eq_prod WHERE id_prod = $1 LIMIT 1',
      [idProd]
    );
    if (prodExists.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: `Produto id_prod=${idProd} não encontrado.` });
    }

    // Verifica situação ATIVO / INATIVO em eq_prod_com
    const sitRes = await client.query(
      `SELECT c.id_prod_com, COALESCE(UPPER(ts.descricao), 'ATIVO') AS situacao
       FROM public.eq_prod_com c
       LEFT JOIN public.tb_tipo_situacao ts ON ts.id_tipo_situacao = c.id_tipo_situacao
       WHERE c.id_prod = $1
       ORDER BY CASE WHEN c.id_emp = $2 THEN 0 ELSE 1 END, c.id_emp ASC
       LIMIT 1
       FOR UPDATE OF c`,
      [idProd, empId]
    );

    if (sitRes.rows.length > 0) {
      const sitAtual = String(sitRes.rows[0].situacao || 'ATIVO').trim().toUpperCase();
      if (sitAtual !== 'ATIVO') {
        if (!ativarProduto) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            codigoErro: 'PRODUTO_INATIVO',
            situacao: sitAtual,
            error: `Este produto está ${sitAtual}. Deseja colocá-lo como ATIVO para lançar o estoque?`,
          });
        }
        const idAtivo = await resolverIdSituacaoAtivo(client);
        const updEmp = await client.query(
          `UPDATE public.eq_prod_com
           SET id_tipo_situacao = $1, dt_hr_ult_alteracao = NOW()
           WHERE id_prod = $2 AND id_emp = $3`,
          [idAtivo, idProd, empId]
        );
        if (updEmp.rowCount === 0) {
          await client.query(
            `UPDATE public.eq_prod_com
             SET id_tipo_situacao = $1, dt_hr_ult_alteracao = NOW()
             WHERE id_prod = $2`,
            [idAtivo, idProd]
          );
        }
      }
    }

    // Bloqueia e obtém exatamente o registro de estoque principal (priorizando id_tipo_estoque = 1)
    const saldoAtualRes = await client.query(
      `SELECT id_prod_qtde, id_tipo_estoque, qtde
       FROM public.eq_prod_qtde
       WHERE id_prod = $1 AND id_emp = $2
       ORDER BY CASE WHEN id_tipo_estoque = 1 THEN 0 ELSE 1 END, id_tipo_estoque ASC
       LIMIT 1
       FOR UPDATE`,
      [idProd, empId]
    );

    if (saldoAtualRes.rows.length > 0) {
      idProdQtdeAtualizado = saldoAtualRes.rows[0].id_prod_qtde;
      tipoEstoqueUsado = parseInt(saldoAtualRes.rows[0].id_tipo_estoque, 10) || 1;
      qtdeAnterior = parseFloat(saldoAtualRes.rows[0].qtde) || 0;

      const updRes = await client.query(
        `UPDATE public.eq_prod_qtde
         SET qtde = $1, dt_hr_ult_alteracao = NOW()
         WHERE id_prod_qtde = $2
         RETURNING id_prod_qtde, qtde`,
        [novaQtde, idProdQtdeAtualizado]
      );
      if (updRes.rowCount !== 1) {
        throw new Error(`Falha ao atualizar eq_prod_qtde (id_prod_qtde=${idProdQtdeAtualizado}).`);
      }
    } else {
      const insRes = await client.query(
        `INSERT INTO public.eq_prod_qtde
           (id_prod_qtde, id_prod, id_emp, id_tipo_estoque, qtde, qtde_minima, qtde_maxima, dt_hr_ult_alteracao)
         VALUES
           (nextval('public.g_id_prod_qtde'), $1, $2, 1, $3, 0, 0, NOW())
         RETURNING id_prod_qtde, qtde`,
        [idProd, empId, novaQtde]
      );
      idProdQtdeAtualizado = insRes.rows[0].id_prod_qtde;
      tipoEstoqueUsado = 1;
      qtdeAnterior = 0;
    }

    // Registra histórico de auditoria em SAVEPOINT isolado para NUNCA abortar o UPDATE principal
    await client.query('SAVEPOINT sp_audit');
    try {
      let idAudit = null;
      const existingAudit = await client.query(
        `SELECT id_audit
         FROM public.eq_audit
         WHERE id_emp = $1
           AND descricao = 'AUDITORIA APP WDTECH STOCK'
           AND dt_abertura = CURRENT_DATE
         ORDER BY id_audit DESC
         LIMIT 1`,
        [empId]
      );

      if (existingAudit.rows.length > 0) {
        idAudit = existingAudit.rows[0].id_audit;
      } else {
        const funRes = await client.query(
          `SELECT COALESCE(
             (SELECT id_pes_fun FROM public.eq_audit ORDER BY id_audit DESC LIMIT 1),
             (SELECT id_pes FROM public.fn_pes ORDER BY id_pes ASC LIMIT 1)
           ) AS id_pes_fun`
        );
        const idPesFun = funRes.rows[0].id_pes_fun;

        const newAuditRes = await client.query(
          `INSERT INTO public.eq_audit
             (id_audit, id_emp, id_pes_fun, dt_abertura, dt_fechamento, descricao, status, tipo, acumulativa, geral)
           VALUES
             (nextval('public.g_id_audit'), $1, $2, CURRENT_DATE, CURRENT_DATE, 'AUDITORIA APP WDTECH STOCK', 'FECHADO', 'AUDITORIA', 'NAO', 'NAO')
           RETURNING id_audit`,
          [empId, idPesFun]
        );
        idAudit = newAuditRes.rows[0].id_audit;
      }

      const qtdeDiferenca = novaQtde - qtdeAnterior;
      await client.query(
        `INSERT INTO public.eq_audit_prod
           (id_audit_prod, id_audit, id_prod, id_tipo_estoque, qtde, qtde_a, qtde_d, dt_auditoria, hr_auditoria)
         VALUES
           (nextval('public.g_id_audit_prod'), $1, $2, $3, $4, $5, $6, CURRENT_DATE, CURRENT_TIME)`,
        [idAudit, idProd, tipoEstoqueUsado, novaQtde, qtdeAnterior, qtdeDiferenca]
      );

      await client.query('RELEASE SAVEPOINT sp_audit');
    } catch (auditErr) {
      await client.query('ROLLBACK TO SAVEPOINT sp_audit');
      console.warn('Aviso ao gravar histórico eq_audit_prod (estoque principal preservado):', auditErr.message);
    }

    const commitRes = await client.query('COMMIT');
    if (commitRes.command !== 'COMMIT') {
      throw new Error(`Transação PostgreSQL abortada no commit (${commitRes.command}).`);
    }
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    console.error('Erro na transação de auditoria:', err);
    return res.status(500).json({ error: `Erro no PostgreSQL ANSG: ${err.message}` });
  } finally {
    client.release();
  }

  // Confirmação real pós-commit fora da transação
  try {
    const verifyRes = await pool.query(
      'SELECT qtde, dt_hr_ult_alteracao FROM public.eq_prod_qtde WHERE id_prod_qtde = $1',
      [idProdQtdeAtualizado]
    );
    const qtdePersistida = verifyRes.rows.length > 0 ? parseFloat(verifyRes.rows[0].qtde) : null;

    if (qtdePersistida === null || Math.abs(qtdePersistida - novaQtde) > 0.0009) {
      throw new Error(
        `Divergência após commit: esperado ${novaQtde}, encontrado ${qtdePersistida} no banco.`
      );
    }

    console.log(
      `✅ [AUDITORIA ANSG CONFIRMADA NO BANCO] id_prod=${idProd} (id_prod_qtde=${idProdQtdeAtualizado}) | ${qtdeAnterior} -> ${qtdePersistida} | Empresa ${empId}`
    );

    return res.json({
      sucesso: true,
      mensagem: `Estoque do produto ${idProd} atualizado para ${qtdePersistida} no banco ANSG com sucesso!`,
      id_prod: idProd,
      qtde_anterior: qtdeAnterior,
      qtde_nova: qtdePersistida,
    });
  } catch (verifyErr) {
    console.error('Falha na verificação pós-commit:', verifyErr);
    return res.status(500).json({ error: `Erro de confirmação no PostgreSQL: ${verifyErr.message}` });
  }
});

// Helper HTTP GET JSON com timeout seguro para consulta de EAN online
function fetchExternalJson(url, timeoutMs = 9000) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'WDTECH-Stock/1.0' }, timeout: timeoutMs },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode, data: null });
          }
        });
      }
    );
    req.on('error', () => resolve({ status: 0, data: null }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 0, data: null });
    });
  });
}

function parseWeightAndUnit(rawQuantity, rawUnit, rawWeight) {
  const combined = `${rawQuantity || ''} ${rawUnit || ''} ${rawWeight || ''}`.toLowerCase();
  const match = combined.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|gr|l|lt|ml)\b/);
  let pesoKg = 0;
  let unidadeSigla = 'UN';

  if (match) {
    const val = parseFloat(match[1].replace(',', '.'));
    const unit = match[2];
    if (!isNaN(val)) {
      if (unit === 'kg') {
        pesoKg = val;
        unidadeSigla = 'KG';
      } else if (unit === 'g' || unit === 'gr') {
        pesoKg = val / 1000;
        unidadeSigla = 'UN';
      } else if (unit === 'l' || unit === 'lt') {
        pesoKg = val;
        unidadeSigla = 'LT';
      } else if (unit === 'ml') {
        pesoKg = val / 1000;
        unidadeSigla = 'UN';
      }
    }
  }
  return { pesoKg: Number(pesoKg.toFixed(3)), unidadeSigla };
}

// 4. Busca online de informações do produto por EAN + inteligência GS1 local do ANSG
app.get('/api/ean/lookup/:ean', async (req, res) => {
  const ean = (req.params.ean || '').replace(/\D/g, '').trim();
  const empresaId = parseInt(req.query.empresa || '1', 10);

  if (!ean) {
    return res.status(400).json({ error: 'Informe um código EAN válido.' });
  }

  try {
    const offFields =
      'fields=product_name,product_name_pt,generic_name,generic_name_pt,brands,categories,quantity,product_quantity,product_quantity_unit,image_front_url,image_url';

    // Dispara consultas online (payload enxuto via fields=) e inteligência local no ANSG em paralelo
    const [offFood, offProd, offBeauty, upcDb, gs1Match, catalogUnid, catalogDpto, catalogFatorCx, defaultStats] =
      await Promise.all([
        fetchExternalJson(`https://world.openfoodfacts.org/api/v2/product/${ean}.json?${offFields}`),
        fetchExternalJson(`https://world.openproductsfacts.org/api/v2/product/${ean}.json?${offFields}`),
        fetchExternalJson(`https://world.openbeautyfacts.org/api/v2/product/${ean}.json?${offFields}`),
        fetchExternalJson(`https://api.upcitemdb.com/prod/trial/lookup?upc=${ean}`),
        pool.query(
          `SELECT p.id_dpto_d, p.id_marca, m.descricao AS marca_nome, p.id_ncm,
                  n.codigo AS ncm_codigo, n.descricao AS ncm_descricao,
                  p.id_unid_v, u.sigla AS unid_sigla, c.id_grade_trib, p.descricao AS ref_produto
           FROM public.eq_prod_ean e
           JOIN public.eq_prod p ON p.id_prod = e.id_prod
           LEFT JOIN public.eq_marca m ON m.id_marca = p.id_marca
           LEFT JOIN public.tb_ncm n ON n.id_ncm = p.id_ncm
           LEFT JOIN public.tb_unid u ON u.id_unid = p.id_unid_v
           LEFT JOIN public.eq_prod_com c ON c.id_prod = p.id_prod AND c.id_emp = $2
           WHERE LENGTH($1) >= 7 AND LEFT(e.ean13, 8) = LEFT($1, 8)
           ORDER BY p.id_prod DESC
           LIMIT 1`,
          [ean, empresaId]
        ),
        pool.query('SELECT id_unid, sigla, descricao FROM public.tb_unid ORDER BY id_unid ASC LIMIT 15'),
        pool.query(
          "SELECT id_dpto, descricao FROM public.eq_dpto WHERE tipo = 'DEPTO' ORDER BY id_dpto ASC LIMIT 25"
        ),
        pool.query(
          'SELECT id_fatorcx, sigla, fator FROM public.tb_fatorcx ORDER BY fator ASC, id_fatorcx ASC LIMIT 40'
        ),
        pool.query(
          `SELECT
             (SELECT id_ncm FROM public.eq_prod GROUP BY id_ncm ORDER BY count(*) DESC LIMIT 1) AS default_ncm,
             (SELECT id_grade_trib FROM public.eq_prod_com WHERE id_grade_trib IS NOT NULL GROUP BY id_grade_trib ORDER BY count(*) DESC LIMIT 1) AS default_grade_trib`
        ),
      ]);

    let descricao = '';
    let marca = '';
    let categoria = '';
    let quantidadeTexto = '';
    let imagemUrl = '';
    let peso = 0;
    let unidadeSugerida = 'UN';
    let fonte = '';

    // Avalia OpenFoodFacts -> OpenProductsFacts -> OpenBeautyFacts
    const offCandidates = [
      { name: 'Open Food Facts', res: offFood },
      { name: 'Open Products Facts', res: offProd },
      { name: 'Open Beauty Facts', res: offBeauty },
    ];

    for (const candidate of offCandidates) {
      const p = candidate.res?.data?.product;
      if (candidate.res?.status === 200 && candidate.res?.data?.status === 1 && p) {
        const rawDesc =
          p.product_name_pt || p.product_name || p.generic_name_pt || p.generic_name || '';
        const rawBrand = (p.brands || '').split(',')[0].trim();
        const rawCat = (p.categories || '').split(',').pop()?.trim() || '';
        const qtyStr = p.quantity || (p.product_quantity ? `${p.product_quantity} ${p.product_quantity_unit || ''}` : '');

        if (rawDesc) {
          descricao = `${rawDesc}${qtyStr && !rawDesc.toLowerCase().includes(qtyStr.toLowerCase()) ? ` ${qtyStr}` : ''}`.trim();
        }
        marca = rawBrand;
        categoria = rawCat;
        quantidadeTexto = qtyStr;
        imagemUrl = p.image_front_url || p.image_url || '';
        const parsed = parseWeightAndUnit(p.quantity, p.product_quantity_unit, p.product_quantity);
        peso = parsed.pesoKg;
        unidadeSugerida = parsed.unidadeSigla;
        fonte = candidate.name;
        break;
      }
    }

    // Fallback UPCitemdb se não achou nas bases OpenFacts
    if (!descricao && upcDb?.status === 200 && Array.isArray(upcDb?.data?.items) && upcDb.data.items.length > 0) {
      const item = upcDb.data.items[0];
      descricao = (item.title || item.description || '').trim();
      marca = (item.brand || '').trim();
      categoria = (item.category || '').trim();
      imagemUrl = Array.isArray(item.images) && item.images.length > 0 ? item.images[0] : '';
      const parsed = parseWeightAndUnit(item.size, '', item.weight);
      peso = parsed.pesoKg;
      unidadeSugerida = parsed.unidadeSigla;
      fonte = 'UPCitemdb';
    }

    // Normaliza descrição para padrão comercial maiúsculo (limite 100 chars do ANSG)
    const descricaoNormalizada = descricao
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .slice(0, 100)
      .trim();

    // Cruzamento inteligente com o banco ANSG (prefixo GS1, marca e NCM)
    const gs1Row = gs1Match.rows[0] || null;
    let idMarcaSugerida = gs1Row?.id_marca ? String(gs1Row.id_marca) : '1';
    let marcaSugeridaNome = marca || gs1Row?.marca_nome || 'GERAL';

    if (marca) {
      const marcaRes = await pool.query(
        'SELECT id_marca, descricao FROM public.eq_marca WHERE UPPER(descricao) = UPPER($1) LIMIT 1',
        [marca.slice(0, 50)]
      );
      if (marcaRes.rows.length > 0) {
        idMarcaSugerida = String(marcaRes.rows[0].id_marca);
        marcaSugeridaNome = marcaRes.rows[0].descricao;
      }
    }

    // NCM sugerido: primeiro prefixo GS1, senão palavra-chave na tb_ncm, senão padrão da loja
    let ncmInfo = null;
    if (gs1Row?.id_ncm) {
      ncmInfo = {
        id: String(gs1Row.id_ncm),
        codigo: gs1Row.ncm_codigo,
        descricao: gs1Row.ncm_descricao,
      };
    } else if (descricaoNormalizada) {
      const firstWord = descricaoNormalizada.split(/\s+/).find((w) => w.length >= 4);
      if (firstWord) {
        const ncmSearch = await pool.query(
          'SELECT id_ncm, codigo, descricao FROM public.tb_ncm WHERE UPPER(descricao) LIKE $1 LIMIT 1',
          [`%${firstWord}%`]
        );
        if (ncmSearch.rows.length > 0) {
          ncmInfo = {
            id: String(ncmSearch.rows[0].id_ncm),
            codigo: ncmSearch.rows[0].codigo,
            descricao: ncmSearch.rows[0].descricao,
          };
        }
      }
    }

    if (!ncmInfo) {
      const fallbackNcmId = defaultStats.rows[0]?.default_ncm || '19286';
      const fallbackNcm = await pool.query(
        'SELECT id_ncm, codigo, descricao FROM public.tb_ncm WHERE id_ncm = $1 LIMIT 1',
        [fallbackNcmId]
      );
      if (fallbackNcm.rows.length > 0) {
        ncmInfo = {
          id: String(fallbackNcm.rows[0].id_ncm),
          codigo: fallbackNcm.rows[0].codigo,
          descricao: fallbackNcm.rows[0].descricao,
        };
      }
    }

    const unidMatch = catalogUnid.rows.find((u) => u.sigla === unidadeSugerida) || catalogUnid.rows[0];
    const idUnidSugerida = gs1Row?.id_unid_v ? String(gs1Row.id_unid_v) : String(unidMatch?.id_unid || '1');

    const defaultFatorRow =
      catalogFatorCx.rows.find((f) => f.sigla === '01' || Number(f.fator) === 1) ||
      catalogFatorCx.rows[0];
    const defaultFatorId = String(defaultFatorRow?.id_fatorcx || '1');

    return res.json({
      sucesso: true,
      encontradoOnline: Boolean(descricaoNormalizada),
      fonte: fonte || (gs1Row ? 'Prefixo Fabricante ANSG' : 'Cadastro Manual ANSG'),
      ean,
      descricao: descricaoNormalizada,
      marca: marcaSugeridaNome.toUpperCase(),
      idMarca: idMarcaSugerida,
      categoria,
      quantidadeTexto,
      peso,
      imagemUrl,
      idUnid: idUnidSugerida,
      idDpto: gs1Row?.id_dpto_d ? String(gs1Row.id_dpto_d) : '1',
      idGradeTrib: gs1Row?.id_grade_trib
        ? String(gs1Row.id_grade_trib)
        : String(defaultStats.rows[0]?.default_grade_trib || '230'),
      idFatorCxEntrada: defaultFatorId,
      idFatorCxSaida: defaultFatorId,
      ncm: ncmInfo,
      produtoReferenciaMesmoFabricante: gs1Row?.ref_produto || null,
      catalogos: {
        unidades: catalogUnid.rows.map((u) => ({
          id: String(u.id_unid),
          sigla: u.sigla,
          descricao: u.descricao,
        })),
        departamentos: catalogDpto.rows.map((d) => ({
          id: String(d.id_dpto),
          descricao: d.descricao,
        })),
        fatoresCx: catalogFatorCx.rows.map((f) => ({
          id: String(f.id_fatorcx),
          sigla: f.sigla,
          fator: parseFloat(f.fator) || 1,
        })),
      },
    });
  } catch (err) {
    console.error('Erro no lookup online de EAN:', err);
    return res.status(500).json({ error: `Falha ao buscar informações do EAN: ${err.message}` });
  }
});

// 5. Busca rápida de NCM na tabela oficial tb_ncm do ANSG
app.get('/api/ncm/buscar', async (req, res) => {
  const q = (req.query.q || '').trim();
  try {
    const queryText = q
      ? `SELECT id_ncm, codigo, descricao
         FROM public.tb_ncm
         WHERE codigo LIKE $1 OR UPPER(descricao) LIKE UPPER($2)
         ORDER BY codigo ASC
         LIMIT 20`
      : `SELECT n.id_ncm, n.codigo, n.descricao
         FROM public.tb_ncm n
         WHERE n.id_ncm IN (
           SELECT id_ncm FROM public.eq_prod GROUP BY id_ncm ORDER BY count(*) DESC LIMIT 15
         )
         ORDER BY n.codigo ASC`;

    const params = q ? [`${q}%`, `%${q}%`] : [];
    const result = await pool.query(queryText, params);
    return res.json(
      result.rows.map((r) => ({
        id: String(r.id_ncm),
        codigo: r.codigo,
        descricao: r.descricao,
      }))
    );
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 6. Cadastro Completo de Novo Produto no banco ANSG (eq_prod + eq_prod_ean + eq_prod_com + eq_prod_qtde)
app.post('/api/produtos/cadastrar', async (req, res) => {
  const {
    ean,
    descricao,
    descricaor,
    cdAuxiliar,
    referencia,
    idUnid,
    idDpto,
    idMarca,
    marcaNome,
    idNcm,
    idGradeTrib,
    idFatorCxEntrada,
    idFatorCxSaida,
    precoCusto,
    precoVenda,
    estoqueInicial,
    peso,
    empresaId,
  } = req.body || {};

  const descLimpa = String(descricao || '').trim().toUpperCase().slice(0, 100);
  const eanLimpo = String(ean || '').replace(/\D/g, '').trim().slice(0, 14);
  const empId = parseInt(empresaId || '1', 10) || 1;
  const custoNum = Math.max(0, parseFloat(precoCusto) || 0);
  const vendaNum = Math.max(0, parseFloat(precoVenda) || 0);
  const qtdeNum = Math.max(0, parseFloat(estoqueInicial) || 0);
  const pesoNum = Math.max(0, parseFloat(peso) || 0);

  if (!descLimpa) {
    return res.status(400).json({ error: 'A descrição do produto é obrigatória.' });
  }

  const client = await pool.connect();
  let novoIdProd = null;

  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL application_name = 'ANSETUP'");

    // Evita cadastro duplicado para o mesmo EAN
    if (eanLimpo) {
      const existingEan = await client.query(
        `SELECT e.id_prod, p.descricao
         FROM public.eq_prod_ean e
         JOIN public.eq_prod p ON p.id_prod = e.id_prod
         WHERE e.ean13 = $1
         LIMIT 1`,
        [eanLimpo]
      );
      if (existingEan.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `EAN ${eanLimpo} já está cadastrado no produto ${existingEan.rows[0].id_prod} - ${existingEan.rows[0].descricao}.`,
        });
      }
    }

    // Resolve ou cria marca na tabela eq_marca
    let marcaIdFinal = parseInt(idMarca || '1', 10) || 1;
    const marcaTexto = String(marcaNome || '').trim().toUpperCase().slice(0, 50);
    if (marcaTexto && marcaTexto !== 'GERAL') {
      const mRes = await client.query(
        'SELECT id_marca FROM public.eq_marca WHERE UPPER(descricao) = UPPER($1) LIMIT 1',
        [marcaTexto]
      );
      if (mRes.rows.length > 0) {
        marcaIdFinal = parseInt(mRes.rows[0].id_marca, 10);
      } else {
        const newMarca = await client.query(
          `INSERT INTO public.eq_marca (id_marca, descricao)
           VALUES (nextval('public.g_id_marca'), $1)
           RETURNING id_marca`,
          [marcaTexto]
        );
        marcaIdFinal = parseInt(newMarca.rows[0].id_marca, 10);
      }
    }

    // Garante NCM válido
    let ncmIdFinal = parseInt(idNcm || '19286', 10) || 19286;
    const ncmCheck = await client.query('SELECT id_ncm FROM public.tb_ncm WHERE id_ncm = $1 LIMIT 1', [ncmIdFinal]);
    if (ncmCheck.rows.length === 0) {
      const firstNcm = await client.query('SELECT id_ncm FROM public.tb_ncm ORDER BY id_ncm ASC LIMIT 1');
      ncmIdFinal = parseInt(firstNcm.rows[0].id_ncm, 10);
    }

    const unidIdFinal = parseInt(idUnid || '1', 10) || 1;
    const dptoIdFinal = parseInt(idDpto || '1', 10) || 1;
    const gradeTribFinal = idGradeTrib ? parseInt(idGradeTrib, 10) : 230;

    // Resolve Fator Cx Entrada e Saída (padrão id_fatorcx = 1 -> sigla '01' / fator 1)
    let fatorEntradaId = parseInt(idFatorCxEntrada || '1', 10) || 1;
    let fatorSaidaId = parseInt(idFatorCxSaida || '1', 10) || 1;
    const fatorCheck = await client.query(
      'SELECT id_fatorcx, fator FROM public.tb_fatorcx WHERE id_fatorcx = ANY($1::bigint[])',
      [[fatorEntradaId, fatorSaidaId]]
    );
    const fatorMap = new Map(fatorCheck.rows.map((r) => [parseInt(r.id_fatorcx, 10), parseFloat(r.fator) || 1]));
    if (!fatorMap.has(fatorEntradaId)) fatorEntradaId = 1;
    if (!fatorMap.has(fatorSaidaId)) fatorSaidaId = 1;
    const cpFatorCxValor = Math.max(1, Math.round(fatorMap.get(fatorEntradaId) || 1));

    // 1. Inserir em eq_prod
    const nextIdRes = await client.query("SELECT nextval('public.g_id_prod') AS id_prod");
    novoIdProd = parseInt(nextIdRes.rows[0].id_prod, 10);

    const descResumida = String(descricaor || descLimpa).trim().toUpperCase().slice(0, 100);
    const auxFinal = String(cdAuxiliar || String(novoIdProd).padStart(5, '0')).trim().slice(0, 40);
    const refFinal = referencia ? String(referencia).trim().slice(0, 500) : null;

    await client.query(
      `INSERT INTO public.eq_prod (
         id_prod, id_dpto_d, id_unid_v, id_unid_c, id_unid_t, id_marca, id_ncm,
         id_tipo_prod, id_fatorcx_t, descricao, descricaor, cd_auxiliar, cd_referencia,
         perecivel, balanca, especial, negociar_item, prn_truncado, prn_composicao, med_periodico,
         peso, dt_cad, escala_relevante, xtax_atualizar, exibir_mobile, extra, dt_hr_ult_alteracao
       ) VALUES (
         $1, $2, $3, $3, $3, $4, $5,
         1, $11, $6, $7, $8, $9,
         'NAO', 'NAO', 'NAO', 'NAO', 'SIM', 'NAO', 'NAO',
         $10, CURRENT_DATE, 'SIM', 'SIM', 'NAO', 'NAO', NOW()
       )`,
      [
        novoIdProd,
        dptoIdFinal,
        unidIdFinal,
        marcaIdFinal,
        ncmIdFinal,
        descLimpa,
        descResumida,
        auxFinal,
        refFinal,
        pesoNum,
        fatorSaidaId,
      ]
    );

    // 2. Inserir código de barras em eq_prod_ean
    if (eanLimpo) {
      await client.query(
        `INSERT INTO public.eq_prod_ean (id_prod_ean, id_prod, ean13)
         VALUES (nextval('public.g_id_prod_ean'), $1, $2)`,
        [novoIdProd, eanLimpo]
      );
    }

    // 3. Inserir vínculo comercial em eq_prod_com (obrigatório para aparecer nas telas do Nereus ERP)
    const margemSobreCusto = custoNum > 0 && vendaNum > 0 ? ((vendaNum - custoNum) / custoNum) * 100 : 0;
    const margemSobreVenda = vendaNum > 0 && custoNum > 0 ? ((vendaNum - custoNum) / vendaNum) * 100 : 0;

    await client.query(
      `INSERT INTO public.eq_prod_com (
         id_prod_com, id_prod, id_emp, id_grade_trib, id_tipo_situacao,
         per_lucro_projetado, per_lucro_projetado_r, per_lucro_efetivo, per_lucro_efetivo_r,
         per_desc_padrao, per_desc_maximo, per_acrescimo,
         vr_custo_aquisicao, vr_custo_reposicao, vr_custo_efetivo, vr_custo_medio,
         vr_venda_atual, vr_venda_sugestao, vr_venda_pmz, vr_venda_pmc, vr_venda_anterior,
         cp_fatorcx, dt_precificacao, pendente_trib, dt_hr_ult_alteracao
       ) VALUES (
         nextval('public.g_id_prod_com'), $1, $2, $3, 4,
         0, $4, 0, $5,
         0, 0, 0,
         $6, $6, $6, $6,
         $7, $7, $7, 0, $7,
         $8, CURRENT_DATE, 'SIM', NOW()
       )`,
      [
        novoIdProd,
        empId,
        gradeTribFinal,
        Number(margemSobreVenda.toFixed(4)),
        Number(margemSobreCusto.toFixed(4)),
        custoNum,
        vendaNum,
        cpFatorCxValor,
      ]
    );

    // 4. Inserir Fator Cx Entrada ('E') e Fator Cx Saída ('S') em eq_prod_fatorcx
    await client.query(
      `INSERT INTO public.eq_prod_fatorcx (id_prod_fatorcx, id_prod, id_fatorcx, operacao)
       VALUES
         (nextval('public.g_id_prod_fatorcx'), $1, $2, 'E'),
         (nextval('public.g_id_prod_fatorcx'), $1, $3, 'S')`,
      [novoIdProd, fatorEntradaId, fatorSaidaId]
    );

    // 5. Inserir saldo inicial em eq_prod_qtde (Estoque Geral = 1)
    await client.query(
      `INSERT INTO public.eq_prod_qtde (
         id_prod_qtde, id_prod, id_emp, id_tipo_estoque, qtde, qtde_minima, qtde_maxima, dt_hr_ult_alteracao
       ) VALUES (
         nextval('public.g_id_prod_qtde'), $1, $2, 1, $3, 0, 0, NOW()
       )`,
      [novoIdProd, empId, qtdeNum]
    );

    const commitRes = await client.query('COMMIT');
    if (commitRes.command !== 'COMMIT') {
      throw new Error(`Transação de cadastro abortada (${commitRes.command}).`);
    }
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    console.error('Erro ao cadastrar produto no ANSG:', err);
    return res.status(500).json({ error: `Erro ao gravar produto no ANSG: ${err.message}` });
  } finally {
    client.release();
  }

  // Confirmação pós-commit
  try {
    const checkProd = await pool.query(
      `SELECT p.id_prod, p.descricao, p.cd_auxiliar, COALESCE(u.sigla, 'UN') AS unidade,
              COALESCE(q.qtde, 0) AS qtde, COALESCE(e.ean13, '') AS ean13
       FROM public.eq_prod p
       LEFT JOIN public.tb_unid u ON u.id_unid = p.id_unid_v
       LEFT JOIN public.eq_prod_qtde q ON q.id_prod = p.id_prod AND q.id_emp = $2 AND q.id_tipo_estoque = 1
       LEFT JOIN public.eq_prod_ean e ON e.id_prod = p.id_prod
       WHERE p.id_prod = $1
       LIMIT 1`,
      [novoIdProd, empId]
    );

    if (checkProd.rows.length === 0) {
      throw new Error('Produto não encontrado após commit.');
    }

    const row = checkProd.rows[0];
    console.log(
      `🆕 [PRODUTO CADASTRADO NO ANSG] id_prod=${row.id_prod} | EAN=${row.ean13} | "${row.descricao}" | Qtde=${row.qtde}`
    );

    return res.json({
      sucesso: true,
      mensagem: `Produto "${row.descricao}" cadastrado no banco ANSG com código ${row.id_prod}!`,
      produto: {
        codigo: String(row.id_prod),
        descricao: row.descricao,
        cdAuxiliar: row.cd_auxiliar || '',
        referencia: referencia || '',
        ean: row.ean13 || eanLimpo,
        quantidade: parseFloat(row.qtde) || 0,
        unidade: row.unidade || 'UN',
      },
    });
  } catch (verifyErr) {
    return res.status(500).json({ error: `Erro pós-cadastro: ${verifyErr.message}` });
  }
});

// 7. Zerar todo o estoque (Estoque Geral = 1) em lotes assíncronos com backup automático e progresso em tempo real
const zeragemJobs = new Map();

async function executarZeragemEmLotes(jobId, empId, idsParaZerar) {
  const job = zeragemJobs.get(jobId);
  if (!job) return;

  const BATCH_SIZE = 300;
  try {
    for (let i = 0; i < idsParaZerar.length; i += BATCH_SIZE) {
      const lote = idsParaZerar.slice(i, i + BATCH_SIZE);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL application_name = 'ANSETUP'");
        await client.query(
          `UPDATE public.eq_prod_qtde
           SET qtde = 0, dt_hr_ult_alteracao = NOW()
           WHERE id_prod_qtde = ANY($1::bigint[])`,
          [lote]
        );
        const cRes = await client.query('COMMIT');
        if (cRes.command !== 'COMMIT') {
          throw new Error(`Lote abortado (${cRes.command}).`);
        }
      } catch (batchErr) {
        try {
          await client.query('ROLLBACK');
        } catch {}
        throw batchErr;
      } finally {
        client.release();
      }

      job.processados = Math.min(idsParaZerar.length, i + lote.length);
      job.percentual = Math.round((job.processados / idsParaZerar.length) * 100);
    }

    // Registra cabeçalho de auditoria em eq_audit após concluir todos os lotes
    try {
      const funRes = await pool.query(
        `SELECT COALESCE(
           (SELECT id_pes_fun FROM public.eq_audit ORDER BY id_audit DESC LIMIT 1),
           (SELECT id_pes FROM public.fn_pes ORDER BY id_pes ASC LIMIT 1)
         ) AS id_pes_fun`
      );
      const idPesFun = funRes.rows[0].id_pes_fun;
      await pool.query(
        `INSERT INTO public.eq_audit
           (id_audit, id_emp, id_pes_fun, dt_abertura, dt_fechamento, descricao, status, tipo, acumulativa, geral)
         VALUES
           (nextval('public.g_id_audit'), $1, $2, CURRENT_DATE, CURRENT_DATE, 'ZERAGEM DE ESTOQUE APP WDTECH', 'FECHADO', 'AUDITORIA', 'NAO', 'SIM')`,
        [empId, idPesFun]
      );
    } catch (auditErr) {
      console.warn('Aviso ao registrar eq_audit da zeragem:', auditErr.message);
    }

    const checkZero = await pool.query(
      'SELECT count(*) AS restantes FROM public.eq_prod_qtde WHERE id_emp = $1 AND id_tipo_estoque = 1 AND qtde <> 0',
      [empId]
    );
    const restantes = parseInt(checkZero.rows[0].restantes, 10) || 0;

    job.status = 'CONCLUIDO';
    job.percentual = 100;
    job.restantes = restantes;
    job.mensagem = `Estoque zerado com sucesso! ${job.total} produto(s) atualizados para 0,000 na Empresa ${empId}.`;
    console.log(
      `🧹 [ZERAGEM ANSG CONCLUÍDA] Empresa=${empId} | Zerados=${job.total} | Restantes!=0=${restantes} | Backup=${job.backupArquivo}`
    );
  } catch (err) {
    console.error('Erro na zeragem em lotes:', err);
    job.status = 'ERRO';
    job.erro = err.message || 'Falha ao zerar estoque.';
  }
}

app.post('/api/estoque/zerar', async (req, res) => {
  const empId = parseInt(req.body?.empresaId || '1', 10) || 1;

  // Evita dois jobs paralelos de zeragem na mesma empresa
  for (const existing of zeragemJobs.values()) {
    if (existing.empresaId === empId && existing.status === 'RODANDO') {
      return res.json({
        sucesso: true,
        jaConcluido: false,
        jobId: existing.id,
        totalZerados: existing.total,
        backupArquivo: existing.backupArquivo,
      });
    }
  }

  try {
    const snapshotRes = await pool.query(
      `SELECT id_prod_qtde, id_prod, id_emp, id_tipo_estoque, qtde
       FROM public.eq_prod_qtde
       WHERE id_emp = $1 AND id_tipo_estoque = 1 AND qtde <> 0
       ORDER BY id_prod ASC`,
      [empId]
    );

    const totalZerados = snapshotRes.rows.length;
    if (totalZerados === 0) {
      return res.json({
        sucesso: true,
        jaConcluido: true,
        totalZerados: 0,
        backupArquivo: null,
        mensagem: `O estoque da Empresa ${empId} já estava todo zerado (0,000).`,
      });
    }

    const externalBackupDir = 'D:\\WDTECH-Stock - contagem nereus\\backups_zeragem';
    let backupDir = path.join(__dirname, 'backups');
    try {
      if (fs.existsSync('D:\\')) {
        fs.mkdirSync(externalBackupDir, { recursive: true });
        backupDir = externalBackupDir;
      } else {
        fs.mkdirSync(backupDir, { recursive: true });
      }
    } catch {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupNome = `estoque_emp${empId}_${stamp}.json`;
    const backupArquivo = path.join(backupDir, backupNome);
    fs.writeFileSync(
      backupArquivo,
      JSON.stringify(
        {
          dataHora: new Date().toISOString(),
          empresaId: empId,
          totalItens: totalZerados,
          itens: snapshotRes.rows,
        },
        null,
        2
      ),
      'utf8'
    );

    const jobId = `zerar_${empId}_${Date.now()}`;
    const idsParaZerar = snapshotRes.rows.map((r) => r.id_prod_qtde);
    zeragemJobs.set(jobId, {
      id: jobId,
      empresaId: empId,
      status: 'RODANDO',
      total: totalZerados,
      processados: 0,
      percentual: 0,
      backupArquivo,
      mensagem: '',
      erro: null,
    });

    // Dispara em segundo plano para nunca estourar timeout HTTP do Cloudflare/Safari
    setImmediate(() => {
      executarZeragemEmLotes(jobId, empId, idsParaZerar);
    });

    return res.json({
      sucesso: true,
      jaConcluido: false,
      jobId,
      totalZerados,
      backupArquivo,
    });
  } catch (err) {
    console.error('Erro ao iniciar zeragem de estoque no ANSG:', err);
    return res.status(500).json({ error: `Erro ao iniciar zeragem no ANSG: ${err.message}` });
  }
});

app.get('/api/estoque/zerar/status/:jobId', (req, res) => {
  const job = zeragemJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'Processo de zeragem não encontrado.' });
  }
  return res.json(job);
});

// Download opcional do Certificado Raiz local para iOS/Android
app.get('/cert/wdtech-ca.crt', (req, res) => {
  const caPath = path.join(__dirname, 'cert', 'wdtech-ca.crt');
  if (!fs.existsSync(caPath)) {
    return res.status(404).send('Certificado não encontrado.');
  }
  res.setHeader('Content-Type', 'application/x-x509-ca-cert');
  res.setHeader('Content-Disposition', 'attachment; filename="wdtech-ca.crt"');
  return res.sendFile(caPath);
});

// Download do Perfil Apple (.mobileconfig) para confiar no HTTPS local no iOS/iPadOS
app.get('/cert/wdtech.mobileconfig', (req, res) => {
  const profilePath = path.join(__dirname, 'cert', 'wdtech.mobileconfig');
  if (!fs.existsSync(profilePath)) {
    return res.status(404).send('Perfil iOS não encontrado.');
  }
  res.setHeader('Content-Type', 'application/x-apple-aspen-config');
  res.setHeader('Content-Disposition', 'attachment; filename="wdtech.mobileconfig"');
  return res.sendFile(profilePath);
});

// Página guiada para liberar o certificado HTTPS local no iPhone/Safari sem avisos
app.get('/certificado', (req, res) => {
  const host = (req.headers.host || '192.168.1.11:3000').split(':')[0];
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Liberar HTTPS Seguro no iPhone - WDTECH Stock</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #F4F5F7; color: #172B4D; margin: 0; padding: 20px; }
    .card { max-width: 460px; margin: 0 auto; background: #fff; border-radius: 14px; padding: 22px; box-shadow: 0 4px 14px rgba(0,0,0,0.08); }
    h1 { font-size: 20px; color: #0747A6; margin-top: 0; }
    .step { background: #F4F5F7; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; font-size: 14px; line-height: 1.45; }
    .btn { display: block; text-align: center; background: #0052cc; color: #fff; font-weight: 700; text-decoration: none; padding: 14px; border-radius: 10px; margin: 14px 0; font-size: 15px; }
    .btn-green { background: #00875A; }
    .note { font-size: 12px; color: #5E6C84; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Liberar Certificado Seguro no iPhone</h1>
    <p style="font-size:14px;color:#42526E;">Para o Safari reconhecer o servidor interno (<b>${host}</b>) como conexão privada sem nenhum aviso de segurança e liberar a câmera ao vivo:</p>
    <a class="btn" href="/cert/wdtech.mobileconfig">1. Baixar Certificado WDTECH (iPhone)</a>
    <div class="step"><b>Passo 1:</b> Toque no botão azul acima e clique em <b>Permitir</b> quando o iPhone pedir para baixar o perfil.</div>
    <div class="step"><b>Passo 2:</b> Abra <b>Ajustes → Geral → VPN e Gerenciamento de Dispositivos</b> (ou <i>Perfil Baixado</i> no topo de Ajustes) e toque em <b>Instalar</b> em <i>WDTECH Stock - Certificado HTTPS</i>.</div>
    <div class="step"><b>Passo 3:</b> Vá em <b>Ajustes → Geral → Sobre → Ajustes de Confiança de Certificado</b> e ative a chave ao lado de <b>WDTECH Stock Local CA</b>.</div>
    <a class="btn btn-green" href="https://${host}:3443">Abrir WDTECH Stock em HTTPS Seguro</a>
    <p class="note">Após ativar uma única vez, o cadeado funciona sem avisos em toda a rede Wi-Fi da loja.</p>
  </div>
</body>
</html>`);
});

// Controle dinâmico de versão do aplicativo (detecta novas compilações automaticamente)
function getServerAppVersion() {
  let version = '1.0.1';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
    if (pkg.version) version = pkg.version;
  } catch {}

  let bundleHash = 'base';
  let updatedAt = new Date().toISOString();
  try {
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    const html = fs.readFileSync(indexPath, 'utf8');
    const stat = fs.statSync(indexPath);
    updatedAt = stat.mtime.toISOString();
    const match = html.match(/\/_expo\/static\/js\/web\/index-([a-f0-9]+)\.js/i);
    if (match && match[1]) {
      bundleHash = match[1];
    }
  } catch {}

  return {
    version,
    bundleHash,
    buildId: `${version}-${bundleHash}`,
    updatedAt,
  };
}

app.get('/api/app/version', (req, res) => {
  return res.json(getServerAppVersion());
});

const GITHUB_APK_URL = 'https://github.com/DennerItba/wdtech-stock/releases/latest/download/WDTECH-Stock.apk';
const GITHUB_RELEASES_URL = 'https://github.com/DennerItba/wdtech-stock/releases/latest';

function findLocalApkPath() {
  const candidates = [
    path.join(__dirname, 'downloads', 'wdtech-stock.apk'),
    path.join(__dirname, 'downloads', 'WDTECH-Stock.apk'),
    path.join(__dirname, '..', 'apk', 'WDTECH-Stock.apk'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function isVpnOrVirtualInterface(name) {
  const n = (name || '').toLowerCase();
  return /vpn|kaspersky|wireguard|wg\b|tailscale|zerotier|hamachi|wsl|vethernet|hyper-v|docker|vmware|virtualbox|vbox|tun\b|tap\b|loopback/.test(n);
}

function getLocalNetworkIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254.')) {
        const isVpn = isVpnOrVirtualInterface(name);
        ips.push({ interface: name, ip: addr.address, isVpnOrVirtual: isVpn });
      }
    }
  }
  // Prioriza Wi-Fi / Ethernet na rede local (192.168.x.x / 10.x.x.x) antes de VPNs/adaptadores virtuais
  ips.sort((a, b) => {
    if (a.isVpnOrVirtual !== b.isVpnOrVirtual) return a.isVpnOrVirtual ? 1 : -1;
    const score = (item) => {
      let s = 0;
      if (/wi-fi|wifi|wlan/i.test(item.interface)) s -= 20;
      else if (/ethernet|eth/i.test(item.interface)) s -= 10;
      if (item.ip.startsWith('192.168.')) s -= 10;
      else if (item.ip.startsWith('10.')) s -= 5;
      return s;
    };
    return score(a) - score(b);
  });
  return ips;
}

async function generateQrDataUrl(text) {
  if (!text) return '';
  return QRCode.toDataURL(String(text), {
    width: 300,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

// Gera QR Code (PNG ou SVG) localmente para instalação em outros celulares
app.get('/api/qrcode', async (req, res) => {
  const text = String(req.query.text || req.query.url || '').trim();
  if (!text || text.length > 2048) {
    return res.status(400).json({ erro: 'Parâmetro text inválido.' });
  }
  try {
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.format === 'svg') {
      const svg = await QRCode.toString(text, {
        type: 'svg',
        width: 300,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      return res.send(svg);
    }
    const pngBuffer = await QRCode.toBuffer(text, {
      type: 'png',
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
    res.setHeader('Content-Type', 'image/png');
    return res.send(pngBuffer);
  } catch (err) {
    return res.status(500).json({ erro: 'Falha ao gerar QR Code.', detalhes: err.message });
  }
});

// Informações de instalação disponíveis (APK local Wi-Fi + APK GitHub + PWA + QR Codes)
app.get('/api/app/install-info', async (req, res) => {
  const ips = getLocalNetworkIps();
  const requestedIp = String(req.query.ip || '').trim();
  const reqHost = (req.headers.host || '').split(':')[0];
  const validReqHost = reqHost && reqHost !== 'localhost' && reqHost !== '127.0.0.1' ? reqHost : '';
  const selectedIp =
    (requestedIp && ips.some((i) => i.ip === requestedIp) ? requestedIp : '') ||
    (ips[0] ? ips[0].ip : '') ||
    validReqHost ||
    '127.0.0.1';

  const localApkPath = findLocalApkPath();
  const localApkDisponivel = Boolean(localApkPath);
  const localApkUrl = `http://${selectedIp}:${PORT}/download/wdtech-stock.apk?local=1`;
  const portalUrl = `http://${selectedIp}:${PORT}/instalar`;
  const appUrl = `http://${selectedIp}:${PORT}/`;

  let qrCodes = {
    apkLocal: '',
    apkGithub: '',
    portal: '',
    app: '',
  };
  try {
    const [qrApkLocal, qrApkGithub, qrPortal, qrApp] = await Promise.all([
      localApkDisponivel ? generateQrDataUrl(localApkUrl) : Promise.resolve(''),
      generateQrDataUrl(GITHUB_APK_URL),
      generateQrDataUrl(portalUrl),
      generateQrDataUrl(appUrl),
    ]);
    qrCodes = {
      apkLocal: qrApkLocal,
      apkGithub: qrApkGithub,
      portal: qrPortal,
      app: qrApp,
    };
  } catch (err) {
    console.warn('⚠️ Falha ao gerar QR Codes em /api/app/install-info:', err.message);
  }

  return res.json({
    version: getServerAppVersion().version,
    apkDisponivel: true,
    apkUrl: GITHUB_APK_URL,
    localApkDisponivel,
    localApkUrl,
    githubReleasesUrl: GITHUB_RELEASES_URL,
    pwaUrl: '/',
    installPageUrl: '/instalar',
    portalUrl,
    appUrl,
    selectedIp,
    ips,
    qrCodes,
  });
});

// Download do APK nativo para Android (Wi-Fi local se ?local=1 e existir, senão GitHub Releases)
app.get('/download/wdtech-stock.apk', (req, res) => {
  if (req.query.local === '1') {
    const apkPath = findLocalApkPath();
    if (apkPath) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="WDTECH-Stock.apk"');
      return res.sendFile(apkPath);
    }
  }
  return res.redirect(302, GITHUB_APK_URL);
});

// Portal unificado de instalação para iOS (iPhone/iPad) e Android
app.get('/instalar', async (req, res) => {
  const ips = getLocalNetworkIps();
  const reqHost = (req.headers.host || '').split(':')[0];
  const bestIp = (ips[0] && ips[0].ip) || (reqHost && reqHost !== 'localhost' && reqHost !== '127.0.0.1' ? reqHost : '192.168.1.11');
  const localApkDisponivel = Boolean(findLocalApkPath());
  const localApkUrl = `http://${bestIp}:${PORT}/download/wdtech-stock.apk?local=1`;
  const portalUrl = `http://${bestIp}:${PORT}/instalar`;
  const defaultQrTarget = localApkDisponivel ? localApkUrl : GITHUB_APK_URL;
  const defaultQrTitle = localApkDisponivel ? 'APK Android (Wi-Fi Local — Mais rápido)' : 'APK Android (GitHub)';
  const qrDefaultDataUrl = await generateQrDataUrl(defaultQrTarget).catch(() => '');

  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Instalar WDTECH Stock - iOS e Android</title>
  <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #F4F5F7; color: #172B4D; margin: 0; padding: 20px; }
    .card { max-width: 480px; margin: 0 auto 16px; background: #fff; border-radius: 14px; padding: 20px; box-shadow: 0 4px 14px rgba(0,0,0,0.08); }
    .head { display: flex; align-items: center; gap: 14px; margin-bottom: 12px; }
    .head img { width: 64px; height: 64px; border-radius: 50%; border: 2px solid #0052cc; background: #050914; }
    h1 { font-size: 20px; color: #0747A6; margin: 0; }
    h2 { font-size: 16px; color: #172B4D; margin: 0 0 10px; }
    .step { background: #F4F5F7; border-radius: 10px; padding: 11px 14px; margin-bottom: 10px; font-size: 14px; line-height: 1.45; }
    .btn { display: block; text-align: center; background: #0052cc; color: #fff; font-weight: 700; text-decoration: none; padding: 14px; border-radius: 10px; margin: 10px 0; font-size: 15px; }
    .btn-green { background: #00875A; }
    .btn-dark { background: #172B4D; }
    .note { font-size: 12px; color: #5E6C84; margin-top: 6px; }
    .qr-box { text-align: center; background: #F8FAFC; border: 1px solid #DFE1E6; border-radius: 12px; padding: 16px; margin-top: 10px; }
    .qr-box img { width: 220px; height: 220px; border-radius: 8px; background: #fff; padding: 8px; border: 1px solid #E2E8F0; }
    .qr-tabs { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; margin-bottom: 12px; }
    .qr-tab { border: 1px solid #CBD5E1; background: #fff; color: #334155; font-size: 12px; font-weight: 600; padding: 6px 10px; border-radius: 999px; cursor: pointer; }
    .qr-tab.active { background: #0747A6; color: #fff; border-color: #0747A6; }
    .qr-url { font-family: monospace; font-size: 11px; color: #475569; word-break: break-all; margin-top: 8px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <img src="/icons/icon-192.png" alt="WDTECH Stock" />
      <div>
        <h1>WDTECH Stock</h1>
        <div style="font-size:13px;color:#5E6C84;">Instalação para iPhone (iOS) e Android</div>
      </div>
    </div>
    <a class="btn btn-green" href="/">Abrir Aplicativo Agora</a>
  </div>

  <div class="card">
    <h2>Instalar em Outros Celulares via QR Code</h2>
    <div class="note" style="margin-bottom:10px;">Aponte a câmera do outro celular para o QR Code abaixo:</div>
    <div class="qr-tabs">
      ${localApkDisponivel ? `<button class="qr-tab active" onclick="setQr('${localApkUrl}', 'APK Android (Wi-Fi Local — Mais rápido)', this)">APK Wi-Fi Local</button>` : ''}
      <button class="qr-tab ${localApkDisponivel ? '' : 'active'}" onclick="setQr('${GITHUB_APK_URL}', 'APK Android (GitHub — Qualquer internet)', this)">APK GitHub</button>
      <button class="qr-tab" onclick="setQr('${portalUrl}', 'Portal iPhone / Android (Wi-Fi Local)', this)">Portal iPhone / Android</button>
    </div>
    <div class="qr-box">
      <div id="qr-title" style="font-size:13px;font-weight:700;color:#0747A6;margin-bottom:8px;">${defaultQrTitle}</div>
      <img id="qr-img" src="${qrDefaultDataUrl}" alt="QR Code de Instalação" />
      <div id="qr-url" class="qr-url">${defaultQrTarget}</div>
    </div>
  </div>

  <div class="card">
    <h2>Android (Instalador APK)</h2>
    ${localApkDisponivel ? `<a class="btn btn-green" href="/download/wdtech-stock.apk?local=1">Baixar APK pelo Wi-Fi Local (Instantâneo)</a>` : ''}
    <a class="btn" href="${GITHUB_APK_URL}">Baixar Instalador Android (.APK) via GitHub</a>
    <div class="step"><b>Passo 1:</b> Baixe o arquivo <b>WDTECH-Stock.apk</b> acima (pelo Wi-Fi local ou GitHub).</div>
    <div class="step"><b>Passo 2:</b> Abra o arquivo baixado para instalar. Se o Android pedir, permita <i>Instalar apps desconhecidos</i> no navegador.</div>
    <div class="step"><b>Pelo Chrome (Sem baixar APK):</b> Abra o aplicativo no Chrome, toque nos <b>3 pontinhos (⋮)</b> e escolha <b>Adicionar à tela inicial / Instalar aplicativo</b>.</div>
  </div>

  <div class="card">
    <h2>iPhone / iPad (iOS Safari)</h2>
    <div class="step"><b>Passo 1:</b> Abra o aplicativo no <b>Safari</b>.</div>
    <div class="step"><b>Passo 2:</b> Toque no ícone <b>Compartilhar</b> (quadrado com seta para cima <b>↑</b> na barra do Safari).</div>
    <div class="step"><b>Passo 3:</b> Role para baixo e toque em <b>"Adicionar à Tela de Início"</b> → <b>"Adicionar"</b>.</div>
    <a class="btn btn-dark" href="/certificado">Se estiver no Wi-Fi local (${bestIp}), liberar Certificado iPhone</a>
    <p class="note">O ícone do WDTECH Stock ficará instalado na tela inicial em modo aplicativo tela cheia.</p>
  </div>

  <script>
    function setQr(url, title, btn) {
      document.querySelectorAll('.qr-tab').forEach(function (b) { b.classList.remove('active'); });
      if (btn) btn.classList.add('active');
      document.getElementById('qr-title').textContent = title;
      document.getElementById('qr-url').textContent = url;
      document.getElementById('qr-img').src = '/api/qrcode?text=' + encodeURIComponent(url);
    }
  </script>
</body>
</html>`);
});

// Arquivos estáticos do app (PWA + bundle web; injeta tags iOS/Android no index.html sem cache)
const distPath = path.join(__dirname, 'dist');
const pwaHeadTags = `
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="WDTECH Stock" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="theme-color" content="#0747A6" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <script>
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
          navigator.serviceWorker.register('/sw.js').catch(function () {});
        });
      }
    </script>
`;

function sendPwaIndexHtml(res) {
  const indexPath = path.join(distPath, 'index.html');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  try {
    let html = fs.readFileSync(indexPath, 'utf8');
    if (!html.includes('manifest.webmanifest')) {
      html = html.replace('</head>', `${pwaHeadTags}</head>`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  } catch {
    return res.sendFile(indexPath);
  }
}

app.use(express.static(distPath, { index: false }));

// Fallback SPA sem wildcard problemático
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    return sendPwaIndexHtml(res);
  }
  next();
});

// getLocalNetworkIps definida acima junto às rotas de instalação/QR Code

app.get('/api/network-info', (req, res) => {
  const ips = getLocalNetworkIps();
  res.json({
    sucesso: true,
    ips,
    httpUrls: ips.map((i) => `http://${i.ip}:${PORT}`),
    httpsUrls: ips.map((i) => `https://${i.ip}:${HTTPS_PORT}`),
  });
});

http.createServer(app).listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Servidor HTTP Ativo na porta ${PORT} (Frontend + API PostgreSQL ANSG)`);
  const ips = getLocalNetworkIps();
  ips.forEach((i) => console.log(`   ➜ HTTP  (${i.interface}): http://${i.ip}:${PORT}`));
});

const altServer = http.createServer(app);
altServer.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') console.warn(`⚠️ Porta ${ALT_HTTP_PORT} indisponível:`, err.message);
});
altServer.listen(ALT_HTTP_PORT, '0.0.0.0', () => {
  console.log(`🚀 Servidor HTTP Alternativo Ativo na porta ${ALT_HTTP_PORT}`);
});

const keyPath = path.join(__dirname, 'cert', 'server.key');
const certPath = path.join(__dirname, 'cert', 'server.crt');
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  const tlsOptions = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  };
  https.createServer(tlsOptions, app).listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`🔒 Servidor HTTPS Ativo na porta ${HTTPS_PORT} (Câmera Ao Vivo iOS/Android)`);
    const ips = getLocalNetworkIps();
    ips.forEach((i) => console.log(`   ➜ HTTPS (${i.interface}): https://${i.ip}:${HTTPS_PORT}`));
  });
} else {
  console.warn('⚠️ Certificados TLS não encontrados em ./cert; apenas HTTP ativo.');
}
