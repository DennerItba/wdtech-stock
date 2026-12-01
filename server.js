const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

// Desabilitar cache para APIs para garantir leitura em tempo real do banco ANSG
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

const PORT = 3000;
const HTTPS_PORT = 3443;

const pool = new Pool({
  host: '127.0.0.1',
  port: 5432,
  database: 'ansg',
  user: 'postgres',
  password: 'atma123@#$',
  connectionTimeoutMillis: 5000,
  application_name: 'ANSETUP',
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

// 2. Consulta de Produtos
app.get('/api/produtos/consulta', async (req, res) => {
  const termo = (req.query.termo || '').trim();
  const empresaId = parseInt(req.query.empresa || '1', 10);

  if (!termo) {
    return res.status(400).json({ error: 'Informe um código ou EAN' });
  }

  try {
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

// 3. Auditoria e Atualização real no ansg
app.post('/api/auditoria', async (req, res) => {
  const { produtoCodigo, quantidadeInformada, empresaId } = req.body;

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

// Arquivos estáticos do app (sem cache em index.html para evitar bundle antigo no celular)
const distPath = path.join(__dirname, 'dist');
app.use(
  express.static(distPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      }
    },
  })
);

// Fallback SPA sem wildcard problemático
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.sendFile(path.join(distPath, 'index.html'));
  }
  next();
});

http.createServer(app).listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Servidor HTTP Ativo na porta ${PORT} (Frontend + API PostgreSQL ANSG)`);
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
  });
} else {
  console.warn('⚠️ Certificados TLS não encontrados em ./cert; apenas HTTP ativo.');
}
