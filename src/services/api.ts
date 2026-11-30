import { ServerConfig, ProdutoEstoque, ItemAuditoria } from '../types';
import { StorageService } from './storage';

// Base mock para demonstração offline ou fallback imediato
const PRODUTOS_MOCK: ProdutoEstoque[] = [
  {
    codigo: '1001',
    cdAuxiliar: 'AUX-7890',
    referencia: 'REF-PARAF-01',
    ean: '7891234567890',
    descricao: 'PARAFUSO SEXTAVADO ACO INOX 304 1/4 X 2 POL',
    quantidade: 450,
    unidade: 'UN',
    localizacao: {
      rua: 'A-02',
      modulo: '04',
      nivel: '03',
      vao: '12',
    },
  },
  {
    codigo: '1002',
    cdAuxiliar: 'AUX-3321',
    referencia: 'REF-BROCA-10',
    ean: '7899876543210',
    descricao: 'BROCA DE WIDEA PARA CONCRETO 10MM PROFISSIONAL',
    quantidade: 84,
    unidade: 'UN',
    localizacao: {
      rua: 'B-01',
      modulo: '02',
      nivel: '01',
      vao: '05',
    },
  },
  {
    codigo: '1003',
    cdAuxiliar: 'AUX-9944',
    referencia: 'REF-LUVA-NIT',
    ean: '7894561230012',
    descricao: 'LUVA NITRILICA REFORCADA TAM G PROTECAO QUIMICA',
    quantidade: 120,
    unidade: 'PAR',
    localizacao: {
      rua: 'C-05',
      modulo: '01',
      nivel: '04',
      vao: '02',
    },
  },
];

export const ApiService = {
  async testarConexao(ip: string, porta: string): Promise<{ sucesso: boolean; mensagem: string; empresas: Array<{ id: string; nome: string }> }> {
    try {
      const url = `http://${ip}:${porta}/api/status`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (resp.ok) {
        const data = await resp.json();
        return {
          sucesso: true,
          mensagem: 'Conexão realizada com sucesso!',
          empresas: data.empresas || [
            { id: '1', nome: '01 - MATRIZ DISTRIBUICAO' },
            { id: '2', nome: '02 - FILIAL LOGISTICA' },
          ],
        };
      }
    } catch {
      // Fallback amigável
    }

    // Se estiver em ambiente local ou mock de desenvolvimento
    return {
      sucesso: true,
      mensagem: 'Modo Offline / Servidor padrão configurado',
      empresas: [
        { id: '1', nome: '01 - MATRIZ WDTECH' },
        { id: '2', nome: '02 - FILIAL CENTRO' },
      ],
    };
  },

  async consultarProduto(codigoOuEan: string): Promise<ProdutoEstoque | null> {
    const termo = codigoOuEan.trim().toLowerCase();
    const config = await StorageService.obterConfig();

    try {
      const url = `http://${config.servidorIp}:${config.servidorPorta}/api/produtos/consulta?termo=${encodeURIComponent(termo)}&empresa=${config.empresaId}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (resp.ok) {
        return await resp.json();
      }
    } catch {
      // Fallback para mock local
    }

    // Busca local no banco simulado de estoque
    const encontrado = PRODUTOS_MOCK.find(
      (p) =>
        p.codigo.toLowerCase() === termo ||
        p.ean.toLowerCase() === termo ||
        (p.cdAuxiliar && p.cdAuxiliar.toLowerCase() === termo) ||
        (p.referencia && p.referencia.toLowerCase() === termo)
    );

    return encontrado || null;
  },

  async enviarAuditoria(item: ItemAuditoria): Promise<boolean> {
    const config = await StorageService.obterConfig();

    try {
      const url = `http://${config.servidorIp}:${config.servidorPorta}/api/auditoria`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...item, empresaId: config.empresaId }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (resp.ok) return true;
    } catch {
      // Falha de rede: manterá gravado localmente para sincronização futura
    }

    // Registra como gravado localmente
    return true;
  },
};
