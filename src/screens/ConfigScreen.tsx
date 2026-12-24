import React, { useState, useEffect } from 'react';
import { Platform, View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ServerConfig } from '../types';
import { StorageService } from '../services/storage';
import { ApiService } from '../services/api';
import { ArrowLeft, Check, CheckCircle2, ChevronDown } from 'lucide-react-native';

interface Props {
  onVoltar: () => void;
  onSalvo?: () => void;
}

export const ConfigScreen: React.FC<Props> = ({ onVoltar, onSalvo }) => {
  const insets = useSafeAreaInsets();
  const [ip, setIp] = useState('');
  const [nomeBanco, setNomeBanco] = useState('ansg');
  const [porta, setPorta] = useState('');
  const [empresaId, setEmpresaId] = useState('');
  const [empresaNome, setEmpresaNome] = useState('');
  const [empresasDisponiveis, setEmpresasDisponiveis] = useState<Array<{ id: string; nome: string }>>([]);
  const [conectando, setConectando] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [dropdownAberto, setDropdownAberto] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    carregar();
  }, []);

  const carregar = async () => {
    const config = await StorageService.obterConfig();
    setIp(config.servidorIp || '');
    setNomeBanco(config.nomeBanco || 'ansg');
    setPorta(config.porta || '');
    setEmpresaId(config.empresaId || '');
    setEmpresaNome(config.empresaNome || '');
    if (config.empresaId && config.empresaNome) {
      setEmpresasDisponiveis([{ id: config.empresaId, nome: config.empresaNome }]);
    } else {
      setEmpresasDisponiveis([]);
    }
  };

  const mostrarAlerta = (titulo: string, msg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${titulo}: ${msg}`);
    } else {
      Alert.alert(titulo, msg);
    }
  };

  const handleConectar = async () => {
    const ipLimpo = ip.trim();
    const portaLimpa = porta.trim() || '3000';
    const bancoLimpo = nomeBanco.trim() || 'ansg';

    if (!ipLimpo) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe o IP ou endereço do servidor.' });
      mostrarAlerta('Atenção', 'Informe o IP do servidor.');
      return;
    }

    setConectando(true);
    setConectado(false);
    setStatusMsg(null);
    setEmpresasDisponiveis([]);
    setEmpresaId('');
    setEmpresaNome('');

    try {
      const res = await ApiService.testarConexao(ipLimpo, bancoLimpo, portaLimpa);
      if (res.sucesso && res.empresas && res.empresas.length > 0) {
        setEmpresasDisponiveis(res.empresas);
        setEmpresaId(res.empresas[0].id);
        setEmpresaNome(res.empresas[0].nome);
        setConectado(true);
        setDropdownAberto(true);
        setStatusMsg({
          tipo: 'ok',
          texto: `Conectado ao banco "${bancoLimpo}". ${res.empresas.length} empresa(s) encontrada(s) em cg_emp.`,
        });
      } else {
        setStatusMsg({
          tipo: 'erro',
          texto: res.mensagem || 'Nenhuma empresa encontrada na tabela cg_emp.',
        });
        mostrarAlerta('Erro', res.mensagem || 'Nenhuma empresa encontrada na tabela cg_emp.');
      }
    } catch {
      setStatusMsg({ tipo: 'erro', texto: 'Não foi possível conectar ao servidor.' });
      mostrarAlerta('Erro', 'Não foi possível conectar ao servidor e carregar as empresas.');
    } finally {
      setConectando(false);
    }
  };

  const handleLimpar = async () => {
    await StorageService.limparTudo();
    setIp('');
    setPorta('');
    setNomeBanco('ansg');
    setEmpresaId('');
    setEmpresaNome('');
    setEmpresasDisponiveis([]);
    setConectado(false);
    setDropdownAberto(false);
    setStatusMsg(null);
  };

  const salvar = async () => {
    if (!ip.trim()) {
      mostrarAlerta('Atenção', 'Informe o IP do servidor e clique em Conectar.');
      return;
    }
    if (!empresaId) {
      mostrarAlerta('Atenção', 'Clique em Conectar e selecione uma empresa cadastrada.');
      return;
    }

    const config: ServerConfig = {
      servidorIp: ip.trim(),
      nomeBanco: nomeBanco.trim() || 'ansg',
      porta: porta.trim() || '3000',
      empresaId,
      empresaNome,
    };

    await StorageService.salvarConfig(config);
    if (onSalvo) onSalvo();
    onVoltar();
  };

  return (
    <View style={styles.container}>
      {/* Top Header com SafeArea para nunca ficar sob a barra de status no Android */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Platform.OS === 'web' ? 0 : Math.max(insets.top, 12),
            height: Platform.OS === 'web' ? 56 : 56 + Math.max(insets.top, 12),
          },
        ]}
      >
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
            placeholder="Ex: 192.168.1.215"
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
            placeholder="Ex: 3000 ou 5432"
            placeholderTextColor="#888888"
            keyboardType="numeric"
          />
        </View>

        {/* Campo Banco de Dados */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Banco de Dados</Text>
          <TextInput
            style={styles.fieldInput}
            value={nomeBanco}
            onChangeText={setNomeBanco}
            placeholder="ansg"
            placeholderTextColor="#888888"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {/* Botão Conectar */}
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

        {statusMsg && (
          <View style={[styles.statusBox, statusMsg.tipo === 'ok' ? styles.statusBoxOk : styles.statusBoxErro]}>
            <Text style={statusMsg.tipo === 'ok' ? styles.statusTextoOk : styles.statusTextoErro}>
              {statusMsg.texto}
            </Text>
          </View>
        )}

        {/* Campo Empresa com Dropdown */}
        <View style={styles.empresaSection}>
          <Text style={styles.fieldLabel}>Empresa</Text>
          <TouchableOpacity
            style={styles.comboEmpresa}
            onPress={() => setDropdownAberto(!dropdownAberto)}
          >
            <Text style={[styles.comboEmpresaTexto, !empresaNome && { color: '#888888' }]}>
              {empresaNome || 'Conecte para buscar na tabela cg_emp'}
            </Text>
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

        <TouchableOpacity style={styles.btnLimpar} onPress={handleLimpar}>
          <Text style={styles.btnLimparTexto}>Limpar Configuração</Text>
        </TouchableOpacity>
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
  statusBox: {
    padding: 12,
    borderRadius: 6,
    marginBottom: 16,
  },
  statusBoxOk: {
    backgroundColor: '#E3FCEF',
    borderWidth: 1,
    borderColor: '#57D9A3',
  },
  statusBoxErro: {
    backgroundColor: '#FFEBE6',
    borderWidth: 1,
    borderColor: '#FF8F73',
  },
  statusTextoOk: {
    color: '#006644',
    fontSize: 13,
  },
  statusTextoErro: {
    color: '#BF2600',
    fontSize: 13,
  },
  btnLimpar: {
    marginTop: 28,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#CCCCCC',
  },
  btnLimparTexto: {
    color: '#666666',
    fontSize: 14,
  },
});
