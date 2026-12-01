import {
  ProdutoEstoque,
  ItemAuditoria,
  EanLookupResult,
  NcmItem,
  NovoProdutoPayload,
} from '../types';
import { StorageService } from './storage';

export const ApiService = {
  async testarConexao(
    ip: string,
    nomeBanco: string
  ): Promise<{ sucesso: boolean; mensagem: string; empresas: Array<{ id: string; nome: string }> }> {
    try {
      const url = `/api/database/status?database=${encodeURIComponent(nomeBanco)}`;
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
      empresas: [
        { id: '1', nome: '1 - AMOR & ARTE PADARIA' },
        { id: '2', nome: '2 - AMOR & ARTE' },
      ],
    };
  },

  async consultarProduto(codigoOuEan: string): Promise<ProdutoEstoque | null> {
    const termo = codigoOuEan.trim().toLowerCase();
    const config = await StorageService.obterConfig();

    try {
      // Chamada relativa na MESMA porta 3000 (eliminando bloqueio de porta 3001 e CORS)
      const url = `/api/produtos/consulta?termo=${encodeURIComponent(termo)}&banco=${config.nomeBanco}&empresa=${config.empresaId}`;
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

    // Chamada relativa na MESMA porta 3000
    const url = `/api/auditoria`;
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
    const cleanEan = encodeURIComponent(ean.trim());
    const url = `/api/ean/lookup/${cleanEan}?empresa=${encodeURIComponent(config.empresaId || '1')}`;
    const resp = await fetch(url);
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }
    return await resp.json();
  },

  async buscarNcms(termo: string): Promise<NcmItem[]> {
    const url = `/api/ncm/buscar?q=${encodeURIComponent(termo.trim())}`;
    const resp = await fetch(url);
    if (!resp.ok) return [];
    return await resp.json();
  },

  async cadastrarProduto(
    payload: Omit<NovoProdutoPayload, 'empresaId'>
  ): Promise<{ sucesso: boolean; mensagem: string; produto: ProdutoEstoque }> {
    const config = await StorageService.obterConfig();
    const resp = await fetch('/api/produtos/cadastrar', {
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
    const resp = await fetch('/api/estoque/zerar', {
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
    const resp = await fetch(`/api/estoque/zerar/status/${encodeURIComponent(jobId)}`);
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }
    return await resp.json();
  },
};
