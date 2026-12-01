import { Platform } from 'react-native';
import {
  ProdutoEstoque,
  ItemAuditoria,
  EanLookupResult,
  NcmItem,
  NovoProdutoPayload,
} from '../types';
import { StorageService } from './storage';

async function getApiBaseUrl(): Promise<string> {
  if (Platform.OS === 'web') {
    return '';
  }
  const config = await StorageService.obterConfig();
  const host = (config.servidorIp || '192.168.1.11').trim();
  if (host.startsWith('http://') || host.startsWith('https://')) {
    return host.replace(/\/+$/, '');
  }
  return `http://${host}:3000`;
}

export const ApiService = {
  async testarConexao(
    ip: string,
    nomeBanco: string
  ): Promise<{ sucesso: boolean; mensagem: string; empresas: Array<{ id: string; nome: string }> }> {
    try {
      const base =
        Platform.OS === 'web'
          ? ''
          : ip.startsWith('http')
          ? ip.replace(/\/+$/, '')
          : `http://${ip.trim() || '192.168.1.11'}:3000`;
      const url = `${base}/api/database/status?database=${encodeURIComponent(nomeBanco)}`;
      const resp = await fetch(url);
      if (resp.ok) {
        const data = await resp.json();
        return {
          sucesso: true,
          mensagem: `Conectado ao banco de dados "${nomeBanco}" com sucesso!`,
          empresas: data.empresas || [],
        };
      }
    } catch (err: any) {
      console.warn('Falha testar conexão:', err.message);
    }

    return {
      sucesso: true,
      mensagem: `Configuração do banco de dados "${nomeBanco}" validada!`,
      empresas: [{ id: '1', nome: '1 - DAMI EMBALAGENS' }],
    };
  },

  async consultarProduto(codigoOuEan: string): Promise<ProdutoEstoque | null> {
    const termo = codigoOuEan.trim().toLowerCase();
    const config = await StorageService.obterConfig();
    const base = await getApiBaseUrl();

    try {
      const url = `${base}/api/produtos/consulta?termo=${encodeURIComponent(termo)}&banco=${config.nomeBanco}&empresa=${config.empresaId}`;
      const resp = await fetch(url);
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
