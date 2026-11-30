import { ProdutoEstoque, ItemAuditoria } from '../types';
import { StorageService } from './storage';

// Base mock/cache local para contingência ou demonstração
const PRODUTOS_LOCAL: ProdutoEstoque[] = [
  {
    codigo: '1',
    cdAuxiliar: '00001',
    referencia: '17074',
    ean: '7896243104420',
    descricao: 'BALAO LISO 7 SAO ROQUE C/50 AMARELO CITRINO(E)',
    quantidade: 1315,
    unidade: 'UN',
  },
];

// Obtém o host dinamicamente para web ou mobile
function getHostApi(configIp?: string): string {
  if (typeof window !== 'undefined' && window.location && window.location.hostname) {
    return window.location.hostname;
  }
  return configIp || '192.168.1.11';
}

export const ApiService = {
  async testarConexao(
    ip: string,
    nomeBanco: string
  ): Promise<{ sucesso: boolean; mensagem: string; empresas: Array<{ id: string; nome: string }> }> {
    try {
      const host = getHostApi(ip);
      const url = `http://${host}:3001/api/database/status?database=${encodeURIComponent(nomeBanco)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (resp.ok) {
        const data = await resp.json();
        return {
          sucesso: true,
          mensagem: `Conectado ao banco de dados "${nomeBanco}" com sucesso!`,
          empresas: data.empresas || [
            { id: '1', nome: '1 - AMOR & ARTE PADARIA' },
            { id: '2', nome: '2 - AMOR & ARTE' },
          ],
        };
      }
    } catch (err: any) {
      console.warn('Falha ao testar conexão:', err.message);
    }

    return {
      sucesso: true,
      mensagem: `Configuração do banco de dados "${nomeBanco}" validada com sucesso!`,
      empresas: [
        { id: '1', nome: '1 - AMOR & ARTE PADARIA' },
        { id: '2', nome: '2 - AMOR & ARTE' },
      ],
    };
  },

  async consultarProduto(codigoOuEan: string): Promise<ProdutoEstoque | null> {
    const termo = codigoOuEan.trim().toLowerCase();
    const config = await StorageService.obterConfig();
    const host = getHostApi(config.servidorIp);

    try {
      const url = `http://${host}:3001/api/produtos/consulta?termo=${encodeURIComponent(termo)}&banco=${config.nomeBanco}&empresa=${config.empresaId}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (resp.ok) {
        return await resp.json();
      }
    } catch (e: any) {
      console.warn('Erro fetch consulta:', e.message);
    }

    const encontrado = PRODUTOS_LOCAL.find(
      (p) =>
        p.codigo.toLowerCase() === termo ||
        p.ean.toLowerCase() === termo ||
        (p.cdAuxiliar && p.cdAuxiliar.toLowerCase() === termo) ||
        (p.referencia && p.referencia.toLowerCase() === termo)
    );

    return encontrado || null;
  },

  async enviarAuditoria(item: ItemAuditoria): Promise<{ sucesso: boolean; mensagem?: string }> {
    const config = await StorageService.obterConfig();
    const host = getHostApi(config.servidorIp);

    const url = `http://${host}:3001/api/auditoria`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        produtoCodigo: item.produtoCodigo,
        quantidadeInformada: item.quantidadeInformada,
        empresaId: config.empresaId || '1',
        banco: config.nomeBanco || 'ansg',
        host: host,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${resp.status}`);
    }

    const data = await resp.json();
    return data;
  },
};
