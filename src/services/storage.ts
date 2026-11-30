import AsyncStorage from '@react-native-async-storage/async-storage';
import { ServerConfig, UserSession, ItemAuditoria } from '../types';

const STORAGE_KEYS = {
  CONFIG: '@wdtech:config',
  USER: '@wdtech:user',
  AUDITORIA: '@wdtech:auditoria',
  CACHE_PRODUTOS: '@wdtech:produtos_cache',
};

export const DEFAULT_CONFIG: ServerConfig = {
  servidorIp: 'localhost',
  nomeBanco: 'ansg',
  porta: '5432', // Porta automática
  usuarioBanco: 'postgres',
  empresaId: '1',
  empresaNome: '01 - MATRIZ WDTECH',
};

export const StorageService = {
  async salvarConfig(config: ServerConfig): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  },

  async obterConfig(): Promise<ServerConfig> {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CONFIG);
    if (!raw) return DEFAULT_CONFIG;
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        nomeBanco: parsed.nomeBanco || 'ansg',
        porta: parsed.porta || '5432',
      };
    } catch {
      return DEFAULT_CONFIG;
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
  },
};
