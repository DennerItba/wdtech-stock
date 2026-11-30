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
import { ArrowLeft, Save, Server, Building2, CheckCircle2 } from 'lucide-react-native';

interface Props {
  onVoltar: () => void;
  onSalvo?: () => void;
}

export const ConfigScreen: React.FC<Props> = ({ onVoltar, onSalvo }) => {
  const [ip, setIp] = useState('localhost');
  const [porta, setPorta] = useState('8888');
  const [empresaId, setEmpresaId] = useState('1');
  const [empresaNome, setEmpresaNome] = useState('01 - MATRIZ NEREUS');
  const [empresasDisponiveis, setEmpresasDisponiveis] = useState<Array<{ id: string; nome: string }>>([
    { id: '1', nome: '01 - MATRIZ NEREUS' },
    { id: '2', nome: '02 - FILIAL CENTRO' },
  ]);
  const [testando, setTestando] = useState(false);
  const [msgStatus, setMsgStatus] = useState<string | null>(null);

  useEffect(() => {
    carregar();
  }, []);

  const carregar = async () => {
    const config = await StorageService.obterConfig();
    setIp(config.servidorIp);
    setPorta(config.servidorPorta);
    setEmpresaId(config.empresaId);
    setEmpresaNome(config.empresaNome);
  };

  const testarConexao = async () => {
    setTestando(true);
    setMsgStatus(null);
    try {
      const res = await ApiService.testarConexao(ip, porta);
      setMsgStatus(res.mensagem);
      if (res.empresas && res.empresas.length > 0) {
        setEmpresasDisponiveis(res.empresas);
        if (!res.empresas.some((e) => e.id === empresaId)) {
          setEmpresaId(res.empresas[0].id);
          setEmpresaNome(res.empresas[0].nome);
        }
      }
    } catch {
      setMsgStatus('Falha ao tentar conectar ao servidor.');
    } finally {
      setTestando(false);
    }
  };

  const salvar = async () => {
    if (!ip.trim() || !porta.trim()) {
      Alert.alert('Atenção', 'Informe o IP e a Porta do servidor.');
      return;
    }
    const config: ServerConfig = {
      servidorIp: ip.trim(),
      servidorPorta: porta.trim(),
      empresaId,
      empresaNome,
    };
    await StorageService.salvarConfig(config);
    Alert.alert('Sucesso', 'Configurações salvas com sucesso!');
    if (onSalvo) onSalvo();
    onVoltar();
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onVoltar} style={styles.headerBtn}>
          <ArrowLeft size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Configurações</Text>
        <TouchableOpacity onPress={salvar} style={styles.headerBtn}>
          <Save size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconHeader}>
            <Server size={28} color="#0052cc" />
            <Text style={styles.cardTitle}>Servidor de Dados</Text>
          </View>

          <Text style={styles.label}>Servidor - IP</Text>
          <TextInput
            style={styles.input}
            value={ip}
            onChangeText={setIp}
            placeholder="Ex: 192.168.0.100 ou localhost"
            placeholderTextColor="#888"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>Servidor - Porta</Text>
          <TextInput
            style={styles.input}
            value={porta}
            onChangeText={setPorta}
            placeholder="Ex: 8888"
            placeholderTextColor="#888"
            keyboardType="numeric"
          />

          <TouchableOpacity
            style={[styles.btnSecundario, testando && styles.btnDesabilitado]}
            onPress={testarConexao}
            disabled={testando}
          >
            {testando ? (
              <ActivityIndicator color="#0052cc" />
            ) : (
              <Text style={styles.btnSecundarioTexto}>Testar Conexão</Text>
            )}
          </TouchableOpacity>

          {msgStatus && (
            <View style={styles.statusBox}>
              <CheckCircle2 size={16} color="#00875a" />
              <Text style={styles.statusTexto}>{msgStatus}</Text>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.iconHeader}>
            <Building2 size={28} color="#0052cc" />
            <Text style={styles.cardTitle}>Empresa</Text>
          </View>

          <Text style={styles.label}>Selecione a Filial / Unidade:</Text>
          {empresasDisponiveis.map((emp) => (
            <TouchableOpacity
              key={emp.id}
              style={[
                styles.opcaoEmpresa,
                empresaId === emp.id && styles.opcaoEmpresaSelecionada,
              ]}
              onPress={() => {
                setEmpresaId(emp.id);
                setEmpresaNome(emp.nome);
              }}
            >
              <Text
                style={[
                  styles.opcaoEmpresaTexto,
                  empresaId === emp.id && styles.opcaoEmpresaTextoSelecionado,
                ]}
              >
                {emp.nome}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={styles.btnSalvar} onPress={salvar}>
          <Text style={styles.btnSalvarTexto}>Salvar Configuração</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F5F7',
  },
  header: {
    height: 60,
    backgroundColor: '#0747A6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerBtn: {
    padding: 8,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  iconHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#172B4D',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#5E6C84',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#172B4D',
    marginBottom: 14,
    backgroundColor: '#FAFBFC',
  },
  btnSecundario: {
    borderWidth: 1,
    borderColor: '#0052cc',
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  btnSecundarioTexto: {
    color: '#0052cc',
    fontWeight: '600',
    fontSize: 14,
  },
  btnDesabilitado: {
    opacity: 0.6,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E3FCEF',
    padding: 10,
    borderRadius: 6,
    marginTop: 12,
  },
  statusTexto: {
    color: '#006644',
    fontSize: 13,
    fontWeight: '500',
  },
  opcaoEmpresa: {
    padding: 14,
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
    marginBottom: 8,
    backgroundColor: '#FAFBFC',
  },
  opcaoEmpresaSelecionada: {
    borderColor: '#0052cc',
    backgroundColor: '#DEEBFF',
  },
  opcaoEmpresaTexto: {
    color: '#172B4D',
    fontSize: 14,
  },
  opcaoEmpresaTextoSelecionado: {
    color: '#0747A6',
    fontWeight: 'bold',
  },
  btnSalvar: {
    backgroundColor: '#0052cc',
    borderRadius: 6,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  btnSalvarTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
});
