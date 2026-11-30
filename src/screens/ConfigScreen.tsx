import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { ServerConfig } from '../types';
import { StorageService } from '../services/storage';
import { ApiService } from '../services/api';
import { ArrowLeft, Check, CheckCircle2, ChevronDown } from 'lucide-react-native';

interface Props {
  onVoltar: () => void;
  onSalvo?: () => void;
}

export const ConfigScreen: React.FC<Props> = ({ onVoltar, onSalvo }) => {
  const [ip, setIp] = useState('192.168.x.x');
  const [nomeBanco, setNomeBanco] = useState('ansg');
  const [porta, setPorta] = useState('8888');
  const [empresaId, setEmpresaId] = useState('1');
  const [empresaNome, setEmpresaNome] = useState('1 - AMOR & ARTE PADARIA');
  const [empresasDisponiveis, setEmpresasDisponiveis] = useState<Array<{ id: string; nome: string }>>([
    { id: '1', nome: '1 - AMOR & ARTE PADARIA' },
    { id: '2', nome: '2 - AMOR & ARTE' },
  ]);
  const [conectando, setConectando] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [dropdownAberto, setDropdownAberto] = useState(false);

  useEffect(() => {
    carregar();
  }, []);

  const carregar = async () => {
    const config = await StorageService.obterConfig();
    setIp(config.servidorIp || '192.168.1.11');
    setNomeBanco(config.nomeBanco || 'ansg');
    setPorta(config.porta || '8888');
    setEmpresaId(config.empresaId || '1');
    setEmpresaNome(config.empresaNome || '1 - AMOR & ARTE PADARIA');
  };

  const handleConectar = async () => {
    if (!ip.trim() || ip === '192.168.x.x') {
      Alert.alert('Atenção', 'Informe o IP do servidor.');
      return;
    }

    setConectando(true);
    setConectado(false);

    try {
      const res = await ApiService.testarConexao(ip, nomeBanco);
      if (res.empresas && res.empresas.length > 0) {
        setEmpresasDisponiveis(res.empresas);
        setEmpresaId(res.empresas[0].id);
        setEmpresaNome(res.empresas[0].nome);
      }
      setConectado(true);
      setDropdownAberto(true);
    } catch {
      Alert.alert('Erro', 'Não foi possível conectar ao servidor e carregar as empresas.');
    } finally {
      setConectando(false);
    }
  };

  const salvar = async () => {
    const config: ServerConfig = {
      servidorIp: ip.trim(),
      nomeBanco: nomeBanco.trim(),
      porta: porta.trim() || '8888',
      empresaId,
      empresaNome,
    };

    await StorageService.salvarConfig(config);
    if (onSalvo) onSalvo();
    onVoltar();
  };

  return (
    <View style={styles.container}>
      {/* Top Header - Idêntico à imagem original */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onVoltar} style={styles.headerIconBtn}>
          <Text style={styles.headerIconText}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Configurações</Text>
        <TouchableOpacity onPress={salvar} style={styles.headerIconBtn}>
          <Check size={24} color="#555555" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Campo Servidor - IP */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Servidor - IP</Text>
          <TextInput
            style={styles.fieldInput}
            value={ip}
            onChangeText={setIp}
            placeholder="192.168.x.x"
            placeholderTextColor="#888888"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {/* Campo Servidor - Porta */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Servidor - Porta</Text>
          <TextInput
            style={styles.fieldInput}
            value={porta}
            onChangeText={setPorta}
            placeholder="8888"
            placeholderTextColor="#888888"
            keyboardType="numeric"
          />
        </View>

        {/* Botão Conectar - Exatamente como na foto */}
        <TouchableOpacity
          style={[styles.btnConectar, conectando && styles.btnDesabilitado]}
          onPress={handleConectar}
          disabled={conectando}
        >
          {conectando ? (
            <ActivityIndicator color="#444444" />
          ) : (
            <Text style={styles.btnConectarTexto}>Conectar</Text>
          )}
        </TouchableOpacity>

        {/* Campo Empresa com Dropdown */}
        <View style={styles.empresaSection}>
          <Text style={styles.fieldLabel}>Empresa</Text>
          <TouchableOpacity
            style={styles.comboEmpresa}
            onPress={() => setDropdownAberto(!dropdownAberto)}
          >
            <Text style={styles.comboEmpresaTexto}>{empresaNome}</Text>
            <ChevronDown size={20} color="#777777" />
          </TouchableOpacity>

          {/* Lista de Empresas cadastradas no ansg (cg_emp) */}
          {dropdownAberto && (
            <View style={styles.dropdownLista}>
              {empresasDisponiveis.map((emp) => (
                <TouchableOpacity
                  key={emp.id}
                  style={[
                    styles.dropdownItem,
                    empresaId === emp.id && styles.dropdownItemSelecionado,
                  ]}
                  onPress={() => {
                    setEmpresaId(emp.id);
                    setEmpresaNome(emp.nome);
                    setDropdownAberto(false);
                  }}
                >
                  <Text
                    style={[
                      styles.dropdownItemTexto,
                      empresaId === emp.id && styles.dropdownItemTextoSelecionado,
                    ]}
                  >
                    {emp.nome}
                  </Text>
                  {empresaId === emp.id && <CheckCircle2 size={16} color="#0052cc" />}
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F7',
  },
  header: {
    height: 56,
    backgroundColor: '#EEEEEE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#DDDDDD',
  },
  headerIconBtn: {
    padding: 8,
  },
  headerIconText: {
    fontSize: 20,
    color: '#555555',
    fontWeight: '300',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#222222',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  fieldGroup: {
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#DDDDDD',
    paddingBottom: 8,
  },
  fieldLabel: {
    fontSize: 14,
    color: '#333333',
    marginBottom: 4,
  },
  fieldInput: {
    fontSize: 16,
    color: '#222222',
    paddingVertical: 4,
  },
  btnConectar: {
    backgroundColor: '#E0E0E0',
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 4,
    marginTop: 8,
    marginBottom: 24,
  },
  btnConectarTexto: {
    color: '#333333',
    fontSize: 15,
    fontWeight: '500',
  },
  btnDesabilitado: {
    opacity: 0.6,
  },
  empresaSection: {
    marginTop: 8,
  },
  comboEmpresa: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#DDDDDD',
  },
  comboEmpresaTexto: {
    fontSize: 16,
    color: '#222222',
  },
  dropdownLista: {
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  dropdownItem: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dropdownItemSelecionado: {
    backgroundColor: '#EBF3FC',
  },
  dropdownItemTexto: {
    fontSize: 15,
    color: '#333333',
  },
  dropdownItemTextoSelecionado: {
    color: '#0052cc',
    fontWeight: 'bold',
  },
});
