import { Platform } from 'react-native';
import { ServerConfig, ProdutoEstoque, ItemAuditoria, EanLookupResult, NcmItem, NovoProdutoPayload } from '../types';
import { StorageService } from './storage';

function buildBaseUrl(ipInput?: string, portaInput?: string): string {
  const host = (ipInput || '').trim();
  const porta = (portaInput || '').trim();

  if (host.startsWith('http://') || host.startsWith('https://')) {
    return host.replace(/\/+$/, '');
  }

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const sameHost = !host || host === 'localhost' || host === '127.0.0.1' || host === window.location.hostname;
      if (sameHost || window.location.protocol === 'https:' || porta === '5432') {
        return '';
      }
      return `http://${host}:${porta || '3000'}`;
    }
    return '';
  }

  if (!host) return '';
  if (host.includes(':')) return `http://${host}`;
  return `http://${host}:${porta === '5432' ? '3000' : porta || '3000'}`;
}

function buildPgHeaders(config: Partial<ServerConfig>): Record<string, string> {
  const headers: Record<string, string> = {};
  if (config.porta === '5432' && config.servidorIp) {
    headers['x-pg-host'] = config.servidorIp.trim();
    headers['x-pg-port'] = '5432';
  }
  if (config.nomeBanco) {
    headers['x-pg-database'] = config.nomeBanco.trim();
  }
  return headers;
}

async function getApiBaseUrl(): Promise<string> {
  const config = await StorageService.obterConfig();
  return buildBaseUrl(config.servidorIp, config.porta);
}

export const ApiService = {
  async testarConexao(
    ip: string,
    nomeBanco: string,
    porta?: string
  ): Promise<{ sucesso: boolean; mensagem: string; empresas: Array<{ id: string; nome: string }> }> {
    try {
      const base = buildBaseUrl(ip, porta);
      const params = new URLSearchParams({
        database: nomeBanco.trim() || 'ansg',
      });
      if (porta?.trim() === '5432' && ip.trim()) {
        params.set('pgHost', ip.trim());
        params.set('pgPort', '5432');
      }
      const url = `${base}/api/database/status?${params.toString()}`;
      const resp = await fetch(url, {
        headers: buildPgHeaders({ servidorIp: ip, porta, nomeBanco }),
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.sucesso) {
        return {
          sucesso: true,
          mensagem: data.mensagem || `Conectado ao banco "${nomeBanco}" com sucesso!`,
          empresas: data.empresas || [],
        };
      }
      return {
        sucesso: false,
        mensagem: data?.mensagem || `Servidor respondeu com erro (${resp.status}).`,
        empresas: [],
      };
    } catch (err: any) {
      return {
        sucesso: false,
        mensagem: `Falha ao conectar: ${err?.message || 'servidor inacessível'}`,
        empresas: [],
      };
    }
  },

  async consultarProduto(codigoOuEan: string): Promise<ProdutoEstoque | null> {
    const termo = codigoOuEan.trim().toLowerCase();
    const config = await StorageService.obterConfig();
    const base = await getApiBaseUrl();

    try {
      const url = `${base}/api/produtos/consulta?termo=${encodeURIComponent(termo)}&banco=${encodeURIComponent(config.nomeBanco || 'ansg')}&empresa=${encodeURIComponent(config.empresaId || '1')}`;
      const resp = await fetch(url, { headers: buildPgHeaders(config) });
      if (resp.ok) {
        return await resp.json();
      }
    } catch (e: any) {
      console.error('Erro na consulta:', e.message);
    }

    return null;
  },

  async enviarAuditoria(
    item: ItemAuditoria
  ): Promise<{ sucesso: boolean; mensagem?: string; qtde_anterior?: number; qtde_nova?: number }> {
    const config = await StorageService.obterConfig();
    const base = await getApiBaseUrl();

    const url = `${base}/api/auditoria`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildPgHeaders(config) },
      body: JSON.stringify({
        produtoCodigo: item.produtoCodigo,
        quantidadeInformada: item.quantidadeInformada,
        empresaId: config.empresaId || '1',
        banco: config.nomeBanco || 'ansg',
      }),
    });

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }

    return await resp.json();
  },

  async buscarDadosOnlinePorEan(ean: string): Promise<EanLookupResult> {
    const config = await StorageService.obterConfig();
    const base = await getApiBaseUrl();
    const cleanEan = encodeURIComponent(ean.trim());
    const url = `${base}/api/ean/lookup/${cleanEan}?empresa=${encodeURIComponent(config.empresaId || '1')}`;
    const resp = await fetch(url);
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }
    return await resp.json();
  },

  async buscarNcms(termo: string): Promise<NcmItem[]> {
    const base = await getApiBaseUrl();
    const url = `${base}/api/ncm/buscar?q=${encodeURIComponent(termo.trim())}`;
    const resp = await fetch(url);
    if (!resp.ok) return [];
    return await resp.json();
  },

  async cadastrarProduto(
    payload: Omit<NovoProdutoPayload, 'empresaId'>
  ): Promise<{ sucesso: boolean; mensagem: string; produto: ProdutoEstoque }> {
    const config = await StorageService.obterConfig();
    const base = await getApiBaseUrl();
    const resp = await fetch(`${base}/api/produtos/cadastrar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildPgHeaders(config) },
      body: JSON.stringify({
        ...payload,
        empresaId: config.empresaId || '1',
      }),
    });

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }

    return await resp.json();
  },

  async zerarEstoque(): Promise<{
    sucesso: boolean;
    jaConcluido?: boolean;
    jobId?: string;
    totalZerados: number;
    backupArquivo?: string | null;
    mensagem?: string;
  }> {
    const config = await StorageService.obterConfig();
    const base = await getApiBaseUrl();
    const resp = await fetch(`${base}/api/estoque/zerar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildPgHeaders(config) },
      body: JSON.stringify({
        empresaId: config.empresaId || '1',
      }),
    });

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }

    return await resp.json();
  },

  async consultarStatusZeragem(jobId: string): Promise<{
    status: 'RODANDO' | 'CONCLUIDO' | 'ERRO';
    total: number;
    processados: number;
    percentual: number;
    mensagem?: string;
    erro?: string | null;
  }> {
    const base = await getApiBaseUrl();
    const resp = await fetch(`${base}/api/estoque/zerar/status/${encodeURIComponent(jobId)}`);
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }
    return await resp.json();
  },

  async verificarVersaoServidor(): Promise<{
    version: string;
    bundleHash: string;
    buildId: string;
    updatedAt: string;
  } | null> {
    try {
      const base = await getApiBaseUrl();
      const resp = await fetch(`${base}/api/app/version?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    }
  },
};
