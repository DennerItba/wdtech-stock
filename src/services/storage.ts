import AsyncStorage from '@react-native-async-storage/async-storage';
import { ServerConfig, UserSession, ProdutoEstoque, ItemAuditoria } from '../types';

const STORAGE_KEYS = {
  CONFIG: '@nereus:config',
  USER: '@nereus:user',
  AUDITORIA: '@nereus:auditoria',
  CACHE_PRODUTOS: '@nereus:produtos_cache',
};

export const StorageService = {
  async salvarConfig(config: ServerConfig): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  },

  async obterConfig(): Promise<ServerConfig> {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CONFIG);
    if (!raw) {
      return {
        servidorIp: 'localhost',
        servidorPorta: '8888',
        empresaId: '1',
        empresaNome: 'Empresa Principal',
      };
    }
    try {
      return JSON.parse(raw);
    } catch {
      return {
        servidorIp: 'localhost',
        servidorPorta: '8888',
        empresaId: '1',
        empresaNome: 'Empresa Principal',
      };
    }
  },

  async salvarUsuario(user: UserSession): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
  },

  async obterUsuario(): Promise<UserSession | null> {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.USER);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  async limparUsuario(): Promise<void> {
    const user = await this.obterUsuario();
    if (user && user.lembrar) {
      // Mantém o nome/usuario mas limpa a sessão ativa
      await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify({ ...user, token: undefined }));
    } else {
      await AsyncStorage.removeItem(STORAGE_KEYS.USER);
    }
  },

  async salvarItensAuditoria(itens: ItemAuditoria[]): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.AUDITORIA, JSON.stringify(itens));
  },

  async obterItensAuditoria(): Promise<ItemAuditoria[]> {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.AUDITORIA);
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  },

  async adicionarAuditoria(item: ItemAuditoria): Promise<void> {
    const lista = await this.obterItensAuditoria();
    lista.unshift(item);
    await this.salvarItensAuditoria(lista);
  }
};
