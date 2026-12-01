import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import {
  Camera,
  Search,
  Settings,
  Database,
  ClipboardList,
  CheckCircle2,
  X,
  Package,
  Layers,
} from 'lucide-react-native';
import { ProdutoEstoque, ConfiguracaoServidor } from '../types';
import { ApiService } from '../services/api';
import { StorageService } from '../services/storage';
import { UniversalBarcodeScanner } from '../components/UniversalBarcodeScanner';
import { playBeep, unlockAudio } from '../utils/sound';

interface Props {
  onAbrirConfig: () => void;
}

// Converte entrada decimal PT-BR ou EN sem perder casas decimais
function parseQuantidadeInput(val: number | string): number {
  if (val === undefined || val === null || val === '') return NaN;
  if (typeof val === 'number') return val;
  const trimmed = val.trim();
  if (!trimmed) return NaN;
  if (trimmed.includes(',')) {
    return parseFloat(trimmed.replace(/\./g, '').replace(',', '.'));
  }
  const dots = (trimmed.match(/\./g) || []).length;
  if (dots > 1) {
    return parseFloat(trimmed.replace(/\./g, ''));
  }
  return parseFloat(trimmed);
}

// Formatação idêntica ao domínio dm_qtde do ANSG (3 casas decimais)
function formatarQuantidadeAnsg(val: number | string): string {
  if (val === undefined || val === null || val === '') return '0,000';
  const num = parseQuantidadeInput(val);
  if (isNaN(num)) return '0,000';
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

export const ConsultaRapidaScreen: React.FC<Props> = ({ onAbrirConfig }) => {
  const [codigoInput, setCodigoInput] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [cameraAtiva, setCameraAtiva] = useState(false);
  const [config, setConfig] = useState<ConfiguracaoServidor>({
    servidorIp: '192.168.1.11',
    servidorPorta: '3000',
    empresaId: '1',
    nomeBanco: 'ansg',
  });

  const [produto, setProduto] = useState<ProdutoEstoque | null>(null);
  const [erroMsg, setErroMsg] = useState<string | null>(null);

  // Modal de Auditoria
  const [modalAuditoria, setModalAuditoria] = useState(false);
  const [qtdAuditoria, setQtdAuditoria] = useState('');
  const [enviandoAuditoria, setEnviandoAuditoria] = useState(false);

  // Modal de Feedback de Sucesso
  const [modalSucesso, setModalSucesso] = useState(false);
  const [msgSucesso, setMsgSucesso] = useState('');

  useEffect(() => {
    StorageService.obterConfig().then((cfg) => {
      setConfig({
        servidorIp: cfg.servidorIp || '192.168.1.11',
        servidorPorta: '3000',
        empresaId: cfg.empresaId || '1',
        nomeBanco: cfg.nomeBanco || 'ansg',
      });
    });
  }, []);

  const consultar = async (termoParaConsultar?: string) => {
    const termo = (termoParaConsultar ?? codigoInput).trim();
    if (!termo) {
      alert('Informe um código ou realize o escaneamento.');
      return;
    }

    setCarregando(true);
    setErroMsg(null);
    setProduto(null);

    try {
      const prod = await ApiService.consultarProduto(termo);
      if (prod) {
        playBeep('success');
        setProduto(prod);
      } else {
        playBeep('error');
        setErroMsg(`Produto com código/EAN "${termo}" não encontrado no banco ansg.`);
      }
    } catch (err: any) {
      playBeep('error');
      setErroMsg(`Erro ao consultar produto: ${err.message || 'Falha de conexão'}`);
    } finally {
      setCarregando(false);
    }
  };

  const abrirScanner = () => {
    unlockAudio(); // Libera áudio para o Safari do iOS durante o gesto do usuário
    setCameraAtiva(true);
  };

  const handleBarcodeScanned = (code: string) => {
    const clean = code.trim();
    setCameraAtiva(false);
    setCodigoInput(clean);
    // Dispara a consulta imediatamente ("Enter automático") ao capturar o EAN-13
    consultar(clean);
  };

  const handleQuantidadeChange = (text: string) => {
    setQtdAuditoria(text);
  };

  const handleQuantidadeBlur = () => {
    if (qtdAuditoria.trim() !== '') {
      setQtdAuditoria(formatarQuantidadeAnsg(qtdAuditoria));
    }
  };

  const abrirModalAuditoria = () => {
    setQtdAuditoria('');
    setModalAuditoria(true);
  };

  const limparTelaParaProximoProduto = () => {
    setProduto(null);
    setCodigoInput('');
    setErroMsg(null);
    setQtdAuditoria('');
    setModalAuditoria(false);
    setModalSucesso(false);
  };

  const confirmarEnvioAuditoria = async () => {
    if (!produto) return;
    const qtd = qtdAuditoria.trim() === '' ? NaN : parseQuantidadeInput(qtdAuditoria);
    if (isNaN(qtd) || qtd < 0) {
      alert('Informe uma quantidade válida para a auditoria.');
      return;
    }

    setEnviandoAuditoria(true);
    const item = {
      id: Date.now().toString(),
      produtoCodigo: produto.codigo, // id_prod
      descricao: produto.descricao,
      quantidadeInformada: qtd,
      dataHora: new Date().toISOString(),
      usuario: 'OPERADOR',
      status: 'SINCRONIZADO' as const,
    };

    try {
      const resposta = await ApiService.enviarAuditoria(item);
      await StorageService.adicionarAuditoria(item);

      const qtdConfirmada = resposta.qtde_nova ?? qtd;

      // Fecha modal de digitação e abre confirmação garantida com valor real confirmado no PostgreSQL
      setModalAuditoria(false);
      setMsgSucesso(
        `Quantidade (${formatarQuantidadeAnsg(qtdConfirmada)}) do produto "${produto.descricao}" gravada e confirmada no banco de dados ANSG!`
      );
      setModalSucesso(true);
    } catch (err: any) {
      alert(`Erro ao atualizar banco ANSG: ${err.message || 'Falha de comunicação'}`);
    } finally {
      setEnviandoAuditoria(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Topo / Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>WDTECH STOCK</Text>
          <Text style={styles.headerSubtitle}>Consulta Rápida de Estoque</Text>
        </View>
        <TouchableOpacity style={styles.btnConfig} onPress={onAbrirConfig}>
          <Settings size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Barra de Status do Banco */}
      <TouchableOpacity style={styles.bannerBanco} onPress={onAbrirConfig}>
        <Database size={16} color="#0052cc" />
        <Text style={styles.bannerBancoTexto}>
          Conectado ao PostgreSQL: <Text style={styles.bold}>{config.nomeBanco}</Text> | Empresa: {config.empresaId}
        </Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Painel de Busca com Teclado Numérico */}
        <View style={styles.searchCard}>
          <Text style={styles.searchLabel}>Código / Código de Barras / EAN</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={codigoInput}
              onChangeText={setCodigoInput}
              placeholder="Digite o código ou EAN..."
              placeholderTextColor="#888"
              keyboardType="numeric"
              inputMode="numeric"
              onSubmitEditing={() => consultar()}
            />
            <TouchableOpacity style={styles.btnCamera} onPress={abrirScanner}>
              <Camera size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.btnConsultar} onPress={() => consultar()}>
            {carregando ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Search size={18} color="#FFFFFF" />
                <Text style={styles.btnConsultarTexto}>CONSULTAR PRODUTO</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Mensagem de Erro */}
        {erroMsg && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{erroMsg}</Text>
          </View>
        )}

        {/* Card do Produto Localizado */}
        {produto && (
          <View style={styles.productCard}>
            <View style={styles.cardHeader}>
              <Package size={20} color="#0747A6" />
              <Text style={styles.cardHeaderTitle}>Dados do Produto</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Código (id_prod):</Text>
              <Text style={styles.detailValueBold}>{produto.codigo}</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Descrição:</Text>
              <Text style={styles.detailValueDesc}>{produto.descricao}</Text>
            </View>

            {produto.ean ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Cód. Barras (EAN):</Text>
                <Text style={styles.detailValue}>{produto.ean}</Text>
              </View>
            ) : null}

            {produto.cdAuxiliar ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Cód. Auxiliar:</Text>
                <Text style={styles.detailValue}>{produto.cdAuxiliar}</Text>
              </View>
            ) : null}

            {produto.referencia ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Referência:</Text>
                <Text style={styles.detailValue}>{produto.referencia}</Text>
              </View>
            ) : null}

            <View style={styles.divider} />

            {/* Saldo de Estoque ANSG formatado */}
            <View style={styles.estoqueCard}>
              <Layers size={18} color="#0052cc" />
              <View style={styles.estoqueInfo}>
                <Text style={styles.estoqueLabel}>Quantidade em Estoque (ANSG)</Text>
                <Text style={styles.estoqueValor}>
                  {formatarQuantidadeAnsg(produto.quantidade)} {produto.unidade || 'UN'}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Botão de Auditoria */}
            <TouchableOpacity style={styles.btnAuditoria} onPress={abrirModalAuditoria}>
              <ClipboardList size={20} color="#FFFFFF" />
              <Text style={styles.btnAuditoriaTexto}>Auditar Quantidade de Estoque</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Modal de Auditoria - Digitação da Quantidade */}
      <Modal
        visible={modalAuditoria}
        animationType="slide"
        transparent={true}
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
              onChangeText={handleQuantidadeChange}
              onBlur={handleQuantidadeBlur}
              keyboardType="decimal-pad"
              inputMode="decimal"
              autoFocus
              placeholder="0,000"
              placeholderTextColor="#999"
              selectTextOnFocus
            />

            <View style={styles.modalAcoes}>
              <TouchableOpacity
                style={styles.btnCancelar}
                onPress={() => setModalAuditoria(false)}
              >
                <Text style={styles.btnCancelarTexto}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.btnConfirmar}
                onPress={confirmarEnvioAuditoria}
                disabled={enviandoAuditoria}
              >
                {enviandoAuditoria ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.btnConfirmarTexto}>Gravar no Banco</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal de Sucesso - Limpeza para o Próximo Produto */}
      <Modal
        visible={modalSucesso}
        animationType="fade"
        transparent={true}
        onRequestClose={limparTelaParaProximoProduto}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSucessoContent}>
            <CheckCircle2 size={52} color="#00875A" style={{ marginBottom: 12 }} />
            <Text style={styles.modalSucessoTitulo}>Atualizado com Sucesso!</Text>
            <Text style={styles.modalSucessoTexto}>{msgSucesso}</Text>

            <TouchableOpacity
              style={styles.btnProximoProduto}
              onPress={limparTelaParaProximoProduto}
            >
              <Text style={styles.btnProximoProdutoTexto}>Próximo Produto</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal do Leitor de Câmera */}
      <Modal
        visible={cameraAtiva}
        animationType="fade"
        onRequestClose={() => setCameraAtiva(false)}
      >
        <UniversalBarcodeScanner
          onCodeScanned={handleBarcodeScanned}
          onFechar={() => setCameraAtiva(false)}
        />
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
    backgroundColor: '#0747A6',
    paddingTop: 45,
    paddingBottom: 15,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 4,
  },
  headerLeft: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#DEEBFF',
    marginTop: 2,
  },
  btnConfig: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  bannerBanco: {
    backgroundColor: '#DEEBFF',
    paddingVertical: 8,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#B3D4FF',
  },
  bannerBancoTexto: {
    fontSize: 12,
    color: '#0747A6',
  },
  bold: {
    fontWeight: 'bold',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  searchCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    elevation: 2,
    marginBottom: 16,
  },
  searchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#172B4D',
    marginBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    height: 48,
    borderWidth: 1.5,
    borderColor: '#DFE1E6',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    color: '#172B4D',
    backgroundColor: '#FAFBFC',
  },
  btnCamera: {
    width: 48,
    height: 48,
    backgroundColor: '#0052cc',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnConsultar: {
    backgroundColor: '#0052cc',
    height: 46,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  btnConsultarTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  errorBox: {
    backgroundColor: '#FFEBE6',
    borderColor: '#FFBDAD',
    borderWidth: 1,
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  errorText: {
    color: '#BF2600',
    fontSize: 13,
    textAlign: 'center',
  },
  productCard: {
    backgroundColor: '#FFFFFF',
    padding: 18,
    borderRadius: 12,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EBECF0',
    paddingBottom: 8,
  },
  cardHeaderTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#0747A6',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  detailLabel: {
    fontSize: 13,
    color: '#5E6C84',
  },
  detailValueBold: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#172B4D',
  },
  detailValue: {
    fontSize: 13,
    color: '#172B4D',
  },
  detailValueDesc: {
    fontSize: 14,
    fontWeight: '600',
    color: '#172B4D',
    flex: 1,
    textAlign: 'right',
    marginLeft: 12,
  },
  divider: {
    height: 1,
    backgroundColor: '#EBECF0',
    marginVertical: 12,
  },
  estoqueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAE6FF',
    padding: 14,
    borderRadius: 8,
    gap: 12,
  },
  estoqueInfo: {
    flex: 1,
  },
  estoqueLabel: {
    fontSize: 12,
    color: '#403294',
    fontWeight: '600',
  },
  estoqueValor: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#403294',
    marginTop: 2,
  },
  btnAuditoria: {
    backgroundColor: '#00875A',
    height: 48,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  btnAuditoriaTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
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
    elevation: 5,
  },
  modalTitulo: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 6,
  },
  modalDesc: {
    fontSize: 13,
    color: '#5E6C84',
    marginBottom: 16,
  },
  modalLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#172B4D',
    marginBottom: 6,
  },
  modalInput: {
    borderWidth: 1.5,
    borderColor: '#0052cc',
    borderRadius: 8,
    height: 48,
    paddingHorizontal: 12,
    fontSize: 18,
    fontWeight: 'bold',
    color: '#172B4D',
    backgroundColor: '#FAFBFC',
    marginBottom: 20,
  },
  modalAcoes: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  btnCancelar: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 6,
    backgroundColor: '#EBECF0',
  },
  btnCancelarTexto: {
    color: '#42526E',
    fontWeight: '600',
  },
  btnConfirmar: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 6,
    backgroundColor: '#00875A',
  },
  btnConfirmarTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  modalSucessoContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    elevation: 6,
    marginHorizontal: 10,
  },
  modalSucessoTitulo: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#00875A',
    marginBottom: 8,
  },
  modalSucessoTexto: {
    fontSize: 14,
    color: '#172B4D',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  btnProximoProduto: {
    backgroundColor: '#00875A',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
  },
  btnProximoProdutoTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
});
