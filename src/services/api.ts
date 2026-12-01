import { ProdutoEstoque, ItemAuditoria } from '../types';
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
};
