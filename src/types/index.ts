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
