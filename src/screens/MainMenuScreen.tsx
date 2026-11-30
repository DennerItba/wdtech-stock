import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import { UserSession, ServerConfig } from '../types';
import { Search, LogOut, PackageCheck, User, Building, ShieldCheck } from 'lucide-react-native';

interface Props {
  user: UserSession;
  config: ServerConfig;
  onAbrirConsulta: () => void;
  onLogout: () => void;
}

export const MainMenuScreen: React.FC<Props> = ({
  user,
  config,
  onAbrirConsulta,
  onLogout,
}) => {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0747A6" />

      {/* Topo / Barra de Usuário */}
      <View style={styles.topBar}>
        <View style={styles.userInfo}>
          <View style={styles.userIconBadge}>
            <User size={20} color="#FFFFFF" />
          </View>
          <View>
            <Text style={styles.userLabel}>Operador</Text>
            <Text style={styles.userName}>{user.nome}</Text>
          </View>
        </View>

        <TouchableOpacity onPress={onLogout} style={styles.btnLogout}>
          <LogOut size={20} color="#FFFFFF" />
          <Text style={styles.btnLogoutText}>Sair</Text>
        </TouchableOpacity>
      </View>

      {/* Identificação da Empresa conectada */}
      <View style={styles.empresaBanner}>
        <Building size={16} color="#0052cc" />
        <Text style={styles.empresaNome}>{config.empresaNome || '01 - MATRIZ WDTECH'}</Text>
      </View>

      {/* Conteúdo / Módulos do Menu */}
      <View style={styles.content}>
        <Text style={styles.sectionTitle}>Módulos Operacionais</Text>

        <TouchableOpacity style={styles.cardModulo} onPress={onAbrirConsulta}>
          <View style={styles.iconContainer}>
            <Search size={32} color="#0052cc" />
          </View>
          <View style={styles.cardTextContainer}>
            <Text style={styles.cardTitulo}>Consulta Rápida de Estoque</Text>
            <Text style={styles.cardDescricao}>
              Consulta de produtos por leitor de código de barras ou digitação, localização física e envio para auditoria.
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.cardInfo}>
          <ShieldCheck size={22} color="#00875A" />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitulo}>Banco Conectado ({config.nomeBanco || 'ansg'})</Text>
            <Text style={styles.infoDesc}>
              Servidor: {config.servidorIp} (Porta Automática)
            </Text>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F5F7',
  },
  topBar: {
    backgroundColor: '#0747A6',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  userIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userLabel: {
    color: '#DEEBFF',
    fontSize: 11,
    fontWeight: '500',
  },
  userName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  btnLogout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 6,
  },
  btnLogoutText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  empresaBanner: {
    backgroundColor: '#DEEBFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#B3D4FF',
  },
  empresaNome: {
    color: '#0747A6',
    fontSize: 13,
    fontWeight: '600',
  },
  content: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#5E6C84',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  cardModulo: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    borderLeftWidth: 4,
    borderLeftColor: '#0052cc',
    marginBottom: 16,
  },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: '#EAE6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTextContainer: {
    flex: 1,
  },
  cardTitulo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 4,
  },
  cardDescricao: {
    fontSize: 13,
    color: '#6B778C',
    lineHeight: 18,
  },
  cardInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#E3FCEF',
    borderRadius: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ABF5D1',
  },
  infoTitulo: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#006644',
  },
  infoDesc: {
    fontSize: 12,
    color: '#006644',
    marginTop: 2,
  },
});
