import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { ProdutoEstoque, UserSession } from '../types';
import { ApiService } from '../services/api';
import { StorageService } from '../services/storage';
import {
  ArrowLeft,
  Search,
  RotateCcw,
  Camera,
  MapPin,
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  Barcode,
} from 'lucide-react-native';

interface Props {
  user: UserSession;
  onVoltar: () => void;
  onAbrirCamera: (onScanned: (code: string) => void) => void;
}

export const ConsultaRapidaScreen: React.FC<Props> = ({
  user,
  onVoltar,
  onAbrirCamera,
}) => {
  const [codigoInput, setCodigoInput] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [produto, setProduto] = useState<ProdutoEstoque | null>(null);
  const [erroMsg, setErroMsg] = useState<string | null>(null);

  // Modal de Auditoria
  const [modalAuditoria, setModalAuditoria] = useState(false);
  const [qtdAuditoria, setQtdAuditoria] = useState('');
  const [enviandoAuditoria, setEnviandoAuditoria] = useState(false);

  const consultar = async (termoParaConsultar?: string) => {
    const termo = termoParaConsultar || codigoInput;
    if (!termo.trim()) {
      Alert.alert('Atenção', 'Informe o código do produto ou leia o código de barras.');
      return;
    }

    setCarregando(true);
    setErroMsg(null);
    setProduto(null);

    try {
      const res = await ApiService.consultarProduto(termo);
      if (res) {
        setProduto(res);
        setCodigoInput(res.codigo);
      } else {
        setErroMsg(`Nenhum produto localizado para o código: "${termo}"`);
      }
    } catch {
      setErroMsg('Erro ao consultar o produto no servidor.');
    } finally {
      setCarregando(false);
    }
  };

  const limpar = () => {
    setCodigoInput('');
    setProduto(null);
    setErroMsg(null);
  };

  const abrirScanner = () => {
    onAbrirCamera((scannedCode) => {
      setCodigoInput(scannedCode);
      consultar(scannedCode);
    });
  };

  const confirmarEnvioAuditoria = async () => {
    if (!produto) return;
    const qtd = parseFloat(qtdAuditoria.replace(',', '.'));
    if (isNaN(qtd) || qtd < 0) {
      Alert.alert('Atenção', 'Informe uma quantidade válida para a auditoria.');
      return;
    }

    setEnviandoAuditoria(true);
    const item = {
      id: Date.now().toString(),
      produtoCodigo: produto.codigo,
      descricao: produto.descricao,
      quantidadeInformada: qtd,
      dataHora: new Date().toISOString(),
      usuario: user.nome,
      status: 'ENVIADO' as const,
    };

    try {
      await ApiService.enviarAuditoria(item);
      await StorageService.adicionarAuditoria(item);
      Alert.alert('Sucesso', `Quantidade (${qtd}) enviada com sucesso para a auditoria!`);
      setModalAuditoria(false);
      setQtdAuditoria('');
    } catch {
      Alert.alert('Aviso', 'Erro de rede. A contagem foi salva localmente para envio posterior.');
      await StorageService.adicionarAuditoria({ ...item, status: 'PENDENTE' });
      setModalAuditoria(false);
    } finally {
      setEnviandoAuditoria(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onVoltar} style={styles.headerBtn}>
          <ArrowLeft size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Consulta Rápida</Text>
        <TouchableOpacity onPress={limpar} style={styles.headerBtn}>
          <RotateCcw size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Painel de Busca e Código */}
        <View style={styles.searchCard}>
          <Text style={styles.searchLabel}>Código / Código de Barras / EAN</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.inputCodigo}
              value={codigoInput}
              onChangeText={setCodigoInput}
              placeholder="Digite o código ou EAN..."
              placeholderTextColor="#888"
              keyboardType="default"
              onSubmitEditing={() => consultar()}
            />
            <TouchableOpacity style={styles.btnCamera} onPress={abrirScanner}>
              <Camera size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.btnLimpar} onPress={limpar}>
              <Text style={styles.btnLimparTexto}>Limpar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btnConsultar, carregando && styles.btnDesabilitado]}
              onPress={() => consultar()}
              disabled={carregando}
            >
              {carregando ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Search size={18} color="#FFFFFF" />
                  <Text style={styles.btnConsultarTexto}>Consultar</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {erroMsg && (
            <View style={styles.errorBox}>
              <AlertCircle size={18} color="#DE350B" />
              <Text style={styles.errorText}>{erroMsg}</Text>
            </View>
          )}
        </View>

        {/* Exibição dos Dados do Produto */}
        {produto && (
          <View style={styles.produtoCard}>
            <View style={styles.produtoHeader}>
              <Barcode size={24} color="#0052cc" />
              <Text style={styles.produtoCodigo}>CÓD: {produto.codigo}</Text>
            </View>

            <Text style={styles.campoTitulo}>Descrição do Produto</Text>
            <Text style={styles.produtoDescricao}>{produto.descricao}</Text>

            <View style={styles.divider} />

            {/* Códigos Auxiliares */}
            <View style={styles.grid2Col}>
              <View style={styles.col}>
                <Text style={styles.campoTitulo}>Código Auxiliar</Text>
                <Text style={styles.campoValor}>{produto.cdAuxiliar || '-'}</Text>
              </View>
              <View style={styles.col}>
                <Text style={styles.campoTitulo}>Código Referência</Text>
                <Text style={styles.campoValor}>{produto.referencia || '-'}</Text>
              </View>
            </View>

            <View style={styles.grid2Col}>
              <View style={styles.col}>
                <Text style={styles.campoTitulo}>Código EAN</Text>
                <Text style={styles.campoValor}>{produto.ean || '-'}</Text>
              </View>
              <View style={styles.col}>
                <Text style={styles.campoTitulo}>Quantidade Atual</Text>
                <Text style={styles.estoqueDestaque}>
                  {produto.quantidade} {produto.unidade || 'UN'}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Localização no Estoque */}
            <View style={styles.localizacaoCard}>
              <View style={styles.localizacaoHeader}>
                <MapPin size={18} color="#0052cc" />
                <Text style={styles.localizacaoTitulo}>Localização Física no Estoque</Text>
              </View>

              <View style={styles.localizacaoGrid}>
                <View style={styles.locItem}>
                  <Text style={styles.locLabel}>Rua</Text>
                  <Text style={styles.locValor}>{produto.localizacao.rua}</Text>
                </View>
                <View style={styles.locItem}>
                  <Text style={styles.locLabel}>Módulo</Text>
                  <Text style={styles.locValor}>{produto.localizacao.modulo}</Text>
                </View>
                <View style={styles.locItem}>
                  <Text style={styles.locLabel}>Nível</Text>
                  <Text style={styles.locValor}>{produto.localizacao.nivel}</Text>
                </View>
                <View style={styles.locItem}>
                  <Text style={styles.locLabel}>Vão</Text>
                  <Text style={styles.locValor}>{produto.localizacao.vao}</Text>
                </View>
              </View>
            </View>

            {/* Botão de Auditoria */}
            <TouchableOpacity
              style={styles.btnAuditoria}
              onPress={() => {
                setQtdAuditoria(produto.quantidade.toString());
                setModalAuditoria(true);
              }}
            >
              <ClipboardList size={20} color="#FFFFFF" />
              <Text style={styles.btnAuditoriaTexto}>Auditoria de Produto</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Modal de Auditoria */}
      <Modal
        visible={modalAuditoria}
        animationType="slide"
        transparent
        onRequestClose={() => setModalAuditoria(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitulo}>Auditoria de Produto</Text>
            <Text style={styles.modalDesc}>{produto?.descricao}</Text>

            <Text style={styles.modalLabel}>Quantidade contada fisicamente:</Text>
            <TextInput
              style={styles.modalInput}
              value={qtdAuditoria}
              onChangeText={setQtdAuditoria}
              keyboardType="numeric"
              autoFocus
              placeholder="0"
            />

            <View style={styles.modalBtns}>
              <TouchableOpacity
                style={styles.btnModalCancelar}
                onPress={() => setModalAuditoria(false)}
              >
                <Text style={styles.btnModalCancelarTexto}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.btnModalConfirmar, enviandoAuditoria && styles.btnDesabilitado]}
                onPress={confirmarEnvioAuditoria}
                disabled={enviandoAuditoria}
              >
                {enviandoAuditoria ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnModalConfirmarTexto}>Enviar Quantidade</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  searchCard: {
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
  searchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#172B4D',
    marginBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  inputCodigo: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#172B4D',
    backgroundColor: '#FAFBFC',
  },
  btnCamera: {
    backgroundColor: '#0747A6',
    borderRadius: 6,
    width: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  btnLimpar: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#FAFBFC',
  },
  btnLimparTexto: {
    color: '#5E6C84',
    fontWeight: '600',
    fontSize: 14,
  },
  btnConsultar: {
    flex: 2,
    backgroundColor: '#0052cc',
    borderRadius: 6,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  btnConsultarTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  btnDesabilitado: {
    opacity: 0.6,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFEBE6',
    padding: 12,
    borderRadius: 6,
    marginTop: 12,
  },
  errorText: {
    color: '#DE350B',
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  produtoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  produtoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  produtoCodigo: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0747A6',
  },
  campoTitulo: {
    fontSize: 12,
    color: '#6B778C',
    fontWeight: '600',
    marginBottom: 4,
  },
  produtoDescricao: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#172B4D',
    lineHeight: 22,
  },
  divider: {
    height: 1,
    backgroundColor: '#EBECF0',
    marginVertical: 14,
  },
  grid2Col: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  col: {
    flex: 1,
  },
  campoValor: {
    fontSize: 14,
    color: '#172B4D',
    fontWeight: '500',
  },
  estoqueDestaque: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#0052cc',
  },
  localizacaoCard: {
    backgroundColor: '#F4F5F7',
    borderRadius: 6,
    padding: 12,
    marginBottom: 16,
  },
  localizacaoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  localizacaoTitulo: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#172B4D',
  },
  localizacaoGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  locItem: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 8,
    borderRadius: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DFE1E6',
  },
  locLabel: {
    fontSize: 11,
    color: '#6B778C',
    fontWeight: '500',
  },
  locValor: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#0747A6',
    marginTop: 2,
  },
  btnAuditoria: {
    backgroundColor: '#00875A',
    borderRadius: 6,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  btnAuditoriaTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    elevation: 6,
  },
  modalTitulo: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 6,
  },
  modalDesc: {
    fontSize: 14,
    color: '#5E6C84',
    marginBottom: 16,
  },
  modalLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#172B4D',
    marginBottom: 8,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0747A6',
    textAlign: 'center',
    backgroundColor: '#FAFBFC',
    marginBottom: 20,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 12,
  },
  btnModalCancelar: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
  },
  btnModalCancelarTexto: {
    color: '#5E6C84',
    fontWeight: '600',
  },
  btnModalConfirmar: {
    flex: 2,
    backgroundColor: '#00875A',
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 6,
  },
  btnModalConfirmarTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});
