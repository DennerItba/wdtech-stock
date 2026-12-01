export interface ServerConfig {
  servidorIp: string;
  nomeBanco: string;       // Nome do banco: padrão 'ansg'
  porta: string;           // Porta automática padrão '5432' (ou '8888')
  usuarioBanco?: string;   // Padrão 'postgres'
  senhaBanco?: string;
  empresaId: string;
  empresaNome: string;
}

export interface UserSession {
  usuario: string;
  nome: string;
  token?: string;
  lembrar: boolean;
}

export interface LocalizacaoEstoque {
  rua: string;
  modulo: string;
  nivel: string;
  vao: string;
}

export interface ProdutoEstoque {
  codigo: string;
  cdAuxiliar?: string;
  referencia?: string;
  ean: string;
  descricao: string;
  quantidade: number;
  unidade?: string;
  localizacao: LocalizacaoEstoque;
}

export interface ItemAuditoria {
  id: string;
  produtoCodigo: string;
  descricao: string;
  quantidadeInformada: number;
  dataHora: string;
  usuario: string;
  status: 'PENDENTE' | 'ENVIADO' | 'ERRO';
}

export interface NcmItem {
  id: string;
  codigo: string;
  descricao: string;
}

export interface EanLookupResult {
  sucesso: boolean;
  encontradoOnline: boolean;
  fonte: string;
  ean: string;
  descricao: string;
  marca: string;
  idMarca: string;
  categoria?: string;
  quantidadeTexto?: string;
  peso: number;
  imagemUrl?: string;
  idUnid: string;
  idDpto: string;
  idGradeTrib: string;
  ncm: NcmItem | null;
  produtoReferenciaMesmoFabricante?: string | null;
  catalogos: {
    unidades: Array<{ id: string; sigla: string; descricao: string }>;
    departamentos: Array<{ id: string; descricao: string }>;
  };
}

export interface NovoProdutoPayload {
  ean: string;
  descricao: string;
  descricaor?: string;
  cdAuxiliar?: string;
  referencia?: string;
  idUnid: string;
  idDpto: string;
  idMarca: string;
  marcaNome: string;
  idNcm: string;
  idGradeTrib: string;
  precoCusto: number;
  precoVenda: number;
  estoqueInicial: number;
  peso: number;
  empresaId: string;
}
