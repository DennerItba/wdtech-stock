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
import { ArrowLeft, Save, Database, Building2, CheckCircle2, Zap } from 'lucide-react-native';

interface Props {
  onVoltar: () => void;
  onSalvo?: () => void;
}

export const ConfigScreen: React.FC<Props> = ({ onVoltar, onSalvo }) => {
  const [ip, setIp] = useState('localhost');
  const [nomeBanco, setNomeBanco] = useState('ansg');
  // Porta automática configurada sem precisar digitar
  const [portaAutomatica] = useState('5432');
  const [empresaId, setEmpresaId] = useState('1');
  const [empresaNome, setEmpresaNome] = useState('01 - MATRIZ WDTECH');
  const [empresasDisponiveis, setEmpresasDisponiveis] = useState<Array<{ id: string; nome: string }>>([
    { id: '1', nome: '01 - MATRIZ WDTECH' },
    { id: '2', nome: '02 - FILIAL CENTRO' },
  ]);
  const [testando, setTestando] = useState(false);
  const [msgStatus, setMsgStatus] = useState<string | null>(null);

  useEffect(() => {
    carregar();
  }, []);

  const carregar = async () => {
    const config = await StorageService.obterConfig();
    setIp(config.servidorIp || 'localhost');
    setNomeBanco(config.nomeBanco || 'ansg');
    setEmpresaId(config.empresaId || '1');
    setEmpresaNome(config.empresaNome || '01 - MATRIZ WDTECH');
  };

  const testarConexao = async () => {
    setTestando(true);
    setMsgStatus(null);
    try {
      const res = await ApiService.testarConexao(ip, nomeBanco);
      setMsgStatus(res.mensagem);
      if (res.empresas && res.empresas.length > 0) {
        setEmpresasDisponiveis(res.empresas);
        if (!res.empresas.some((e) => e.id === empresaId)) {
          setEmpresaId(res.empresas[0].id);
          setEmpresaNome(res.empresas[0].nome);
        }
      }
    } catch {
      setMsgStatus('Falha ao tentar conectar ao banco de dados.');
    } finally {
      setTestando(false);
    }
  };

  const salvar = async () => {
    if (!ip.trim()) {
      Alert.alert('Atenção', 'Informe o endereço IP do servidor de banco de dados.');
      return;
    }
    if (!nomeBanco.trim()) {
      Alert.alert('Atenção', 'Informe o nome do banco de dados (ex: ansg).');
      return;
    }

    const config: ServerConfig = {
      servidorIp: ip.trim(),
      nomeBanco: nomeBanco.trim(),
      porta: portaAutomatica, // Porta automática inteligente (5432)
      empresaId,
      empresaNome,
    };

    await StorageService.salvarConfig(config);
    Alert.alert('Sucesso', 'Endereço do banco de dados salvo com sucesso!');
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
        <Text style={styles.headerTitle}>Configuração do Banco</Text>
        <TouchableOpacity onPress={salvar} style={styles.headerBtn}>
          <Save size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconHeader}>
            <Database size={26} color="#0052cc" />
            <View>
              <Text style={styles.cardTitle}>Conexão de Banco de Dados</Text>
              <Text style={styles.cardSubtitle}>Defina o IP e o nome do banco de dados</Text>
            </View>
          </View>

          {/* Endereço IP */}
          <Text style={styles.label}>Endereço IP do Servidor</Text>
          <TextInput
            style={styles.input}
            value={ip}
            onChangeText={setIp}
            placeholder="Ex: 192.168.1.100 ou localhost"
            placeholderTextColor="#888"
            autoCapitalize="none"
            autoCorrect={false}
          />

          {/* Nome do Banco de Dados */}
          <Text style={styles.label}>Nome do Banco de Dados</Text>
          <TextInput
            style={styles.input}
            value={nomeBanco}
            onChangeText={setNomeBanco}
            placeholder="Ex: ansg"
            placeholderTextColor="#888"
            autoCapitalize="none"
            autoCorrect={false}
          />

          {/* Porta Automática (Sem necessidade de digitação) */}
          <View style={styles.portaAutoBox}>
            <View style={styles.portaAutoHeader}>
              <Zap size={16} color="#00875A" />
              <Text style={styles.portaAutoTitulo}>Porta de Comunicação: Automática</Text>
            </View>
            <Text style={styles.portaAutoDesc}>
              A porta é gerenciada automaticamente pelo aplicativo (padrão {portaAutomatica} do PostgreSQL), dispensando configuração manual.
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.btnSecundario, testando && styles.btnDesabilitado]}
            onPress={testarConexao}
            disabled={testando}
          >
            {testando ? (
              <ActivityIndicator color="#0052cc" />
            ) : (
              <Text style={styles.btnSecundarioTexto}>Testar Conexão com o Banco</Text>
            )}
          </TouchableOpacity>

          {msgStatus && (
            <View style={styles.statusBox}>
              <CheckCircle2 size={16} color="#00875a" />
              <Text style={styles.statusTexto}>{msgStatus}</Text>
            </View>
          )}
        </View>

        {/* Seleção de Empresa */}
        <View style={styles.card}>
          <View style={styles.iconHeader}>
            <Building2 size={26} color="#0052cc" />
            <Text style={styles.cardTitle}>Empresa / Unidade</Text>
          </View>

          <Text style={styles.label}>Filial Ativa:</Text>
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
    gap: 10,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#172B4D',
  },
  cardSubtitle: {
    fontSize: 12,
    color: '#6B778C',
    marginTop: 2,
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
  portaAutoBox: {
    backgroundColor: '#E3FCEF',
    borderWidth: 1,
    borderColor: '#ABF5D1',
    borderRadius: 6,
    padding: 12,
    marginBottom: 14,
  },
  portaAutoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  portaAutoTitulo: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#006644',
  },
  portaAutoDesc: {
    fontSize: 12,
    color: '#006644',
    lineHeight: 16,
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
