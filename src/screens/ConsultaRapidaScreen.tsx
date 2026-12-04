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
  Platform,
  Image,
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
  AlertTriangle,
  PackagePlus,
  RotateCcw,
  Download,
  Smartphone,
} from 'lucide-react-native';
import { ProdutoEstoque, ServerConfig, EanLookupResult } from '../types';
import { ApiService } from '../services/api';
import { StorageService } from '../services/storage';
import { UniversalBarcodeScanner } from '../components/UniversalBarcodeScanner';
import { CadastroProdutoModal } from '../components/CadastroProdutoModal';
import { playBeep, unlockAudio } from '../utils/sound';
import { formatarQuantidadeAnsg, parseQuantidadeInput } from '../utils/numberFormat';

const wdtechLogo = require('../../assets/wdtech-logo.png');

interface Props {
  config?: ServerConfig;
  onAbrirConfig: () => void;
  onAbrirCamera?: (callback: (code: string) => void) => void;
}

export const ConsultaRapidaScreen: React.FC<Props> = ({ config: propConfig, onAbrirConfig }) => {
  const [codigoInput, setCodigoInput] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [cameraAtiva, setCameraAtiva] = useState(false);
  const [config, setConfig] = useState<ServerConfig>(
    propConfig || {
      servidorIp: '',
      porta: '',
      empresaId: '',
      empresaNome: '',
      nomeBanco: 'ansg',
    }
  );

  const [produto, setProduto] = useState<ProdutoEstoque | null>(null);
  const [erroMsg, setErroMsg] = useState<string | null>(null);

  // Modal de Auditoria
  const [modalAuditoria, setModalAuditoria] = useState(false);
  const [qtdAuditoria, setQtdAuditoria] = useState('');
  const [enviandoAuditoria, setEnviandoAuditoria] = useState(false);

  // Modal de Produto Não Cadastrado + Cadastro Automático por EAN
  const [modalNaoCadastrado, setModalNaoCadastrado] = useState(false);
  const [eanNaoEncontrado, setEanNaoEncontrado] = useState('');
  const [buscandoDadosEan, setBuscandoDadosEan] = useState(false);
  const [modalCadastro, setModalCadastro] = useState(false);
  const [dadosLookupEan, setDadosLookupEan] = useState<EanLookupResult | null>(null);

  // Modal de Produto Inativo (confirmar se deseja colocar ATIVO)
  const [modalProdutoInativo, setModalProdutoInativo] = useState(false);
  const [produtoInativoPendente, setProdutoInativoPendente] = useState<ProdutoEstoque | null>(null);
  const [ativandoProduto, setAtivandoProduto] = useState(false);
  const [lancarAposAtivar, setLancarAposAtivar] = useState(false);

  // Modal de Zerar Todo o Estoque Antes da Contagem
  const [modalZerarEstoque, setModalZerarEstoque] = useState(false);
  const [zerandoEstoque, setZerandoEstoque] = useState(false);
  const [progressoZerar, setProgressoZerar] = useState('');

  // Modal de Feedback de Sucesso
  const [modalSucesso, setModalSucesso] = useState(false);
  const [msgSucesso, setMsgSucesso] = useState('');

  // Instalação PWA / App (iOS e Android via GitHub)
  const GITHUB_APK_URL = 'https://github.com/DennerItba/wdtech-stock/releases/latest/download/WDTECH-Stock.apk';
  const [modalInstalar, setModalInstalar] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [jaInstalado, setJaInstalado] = useState(false);
  const [apkDisponivel, setApkDisponivel] = useState(true);
  const [apkDownloadUrl, setApkDownloadUrl] = useState(GITHUB_APK_URL);

  // Verificação automática de nova versão no servidor ("Nova versão Atualizar!" SIM ou NÃO)
  const [modalAtualizacao, setModalAtualizacao] = useState(false);
  const [novaVersaoInfo, setNovaVersaoInfo] = useState<{ version: string; buildId: string } | null>(null);
  const [versaoIgnorada, setVersaoIgnorada] = useState<string | null>(null);
  const [atualizandoApp, setAtualizandoApp] = useState(false);

  useEffect(() => {
    const APP_VERSION = '1.0.4';

    let clientBundleHash = '';
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const scriptEl = document.querySelector('script[src*="/_expo/static/js/web/index-"]');
      const src = scriptEl?.getAttribute('src') || '';
      const match = src.match(/index-([a-f0-9]+)\.js/i);
      if (match && match[1]) {
        clientBundleHash = match[1];
      }
    }

    const checarVersao = async () => {
      const srv = await ApiService.verificarVersaoServidor();
      if (!srv || !srv.buildId) return;

      const temAtualizacaoWeb =
        Platform.OS === 'web' &&
        ((clientBundleHash && srv.bundleHash && srv.bundleHash !== 'base' && srv.bundleHash !== clientBundleHash) ||
          srv.version !== APP_VERSION);

      const temAtualizacaoNativa = Platform.OS !== 'web' && srv.version !== APP_VERSION;

      if ((temAtualizacaoWeb || temAtualizacaoNativa) && versaoIgnorada !== srv.buildId) {
        setNovaVersaoInfo({ version: srv.version, buildId: srv.buildId });
        setModalAtualizacao(true);
      }
    };

    checarVersao();
    const timer = setInterval(checarVersao, 30000);

    const onVisChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checarVersao();
      }
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisChange);
    }

    return () => {
      clearInterval(timer);
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisChange);
      }
    };
  }, [versaoIgnorada]);

  const confirmarAtualizarVersao = async () => {
    setAtualizandoApp(true);
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update().catch(() => {})));
        }
        const cleanUrl = window.location.origin + window.location.pathname;
        window.location.replace(`${cleanUrl}?atualizado=${Date.now()}`);
      } else {
        setModalAtualizacao(false);
        setModalInstalar(true);
      }
    } catch {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    } finally {
      setAtualizandoApp(false);
    }
  };

  const ignorarAtualizacao = () => {
    if (novaVersaoInfo?.buildId) {
      setVersaoIgnorada(novaVersaoInfo.buildId);
    }
    setModalAtualizacao(false);
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    fetch('/api/app/install-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (info?.apkDisponivel) setApkDisponivel(true);
        if (info?.apkUrl && typeof info.apkUrl === 'string' && info.apkUrl.startsWith('http')) {
          setApkDownloadUrl(info.apkUrl);
        }
      })
      .catch(() => {});

    const standalone =
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as any).standalone === true;
    if (standalone) {
      setJaInstalado(true);
    }

    const onBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const instalarPwaAndroid = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') {
        setModalInstalar(false);
        setJaInstalado(true);
      }
      setDeferredPrompt(null);
    }
  };

  const baixarApkAndroid = () => {
    if (typeof window !== 'undefined') {
      window.location.href = apkDownloadUrl;
    }
  };

  useEffect(() => {
    if (propConfig) {
      setConfig(propConfig);
      return;
    }
    StorageService.obterConfig().then((cfg) => {
      setConfig({
        servidorIp: cfg.servidorIp || '',
        porta: cfg.porta || '',
        empresaId: cfg.empresaId || '',
        empresaNome: cfg.empresaNome || '',
        nomeBanco: cfg.nomeBanco || 'ansg',
      });
    });
  }, [propConfig]);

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
        const sit = (prod.situacao || 'ATIVO').trim().toUpperCase();
        if (prod.ativo === false || sit !== 'ATIVO') {
          playBeep('error');
          setProdutoInativoPendente(prod);
          setLancarAposAtivar(false);
          setModalProdutoInativo(true);
        } else {
          playBeep('success');
          setProduto(prod);
        }
      } else {
        playBeep('error');
        setEanNaoEncontrado(termo);
        setModalNaoCadastrado(true);
      }
    } catch (err: any) {
      playBeep('error');
      setErroMsg(`Erro ao consultar produto: ${err.message || 'Falha de conexão'}`);
    } finally {
      setCarregando(false);
    }
  };

  const iniciarCadastroPorEan = async () => {
    const targetEan = eanNaoEncontrado.trim();
    setBuscandoDadosEan(true);
    try {
      const lookup = await ApiService.buscarDadosOnlinePorEan(targetEan);
      setModalNaoCadastrado(false);
      setDadosLookupEan(lookup);
      setModalCadastro(true);
    } catch (err: any) {
      setModalNaoCadastrado(false);
      setDadosLookupEan({
        sucesso: true,
        encontradoOnline: false,
        fonte: 'Cadastro Manual ANSG',
        ean: targetEan,
        descricao: '',
        marca: 'GERAL',
        idMarca: '1',
        peso: 0,
        idUnid: '1',
        idDpto: '1',
        idGradeTrib: '230',
        idFatorCxEntrada: '1',
        idFatorCxSaida: '1',
        ncm: null,
        catalogos: {
          unidades: [{ id: '1', sigla: 'UN', descricao: 'UNIDADE' }],
          departamentos: [{ id: '1', descricao: 'GERAL' }],
          fatoresCx: [{ id: '1', sigla: '01', fator: 1 }],
        },
      });
      setModalCadastro(true);
    } finally {
      setBuscandoDadosEan(false);
    }
  };

  const handleProdutoCadastrado = (novoProd: ProdutoEstoque, mensagem: string) => {
    setModalCadastro(false);
    setProduto(novoProd);
    setCodigoInput(novoProd.ean || novoProd.codigo);
    setErroMsg(null);
    setMsgSucesso(mensagem);
    setModalSucesso(true);
  };

  const confirmarZerarEstoque = async () => {
    setZerandoEstoque(true);
    setProgressoZerar('Gerando backup automático...');
    try {
      const resp = await ApiService.zerarEstoque();
      let mensagemFinal = resp.mensagem || '';

      if (!resp.jaConcluido && resp.jobId) {
        setProgressoZerar(`Zerando 0 / ${resp.totalZerados} produtos (0%)...`);
        while (true) {
          await new Promise((r) => setTimeout(r, 700));
          const st = await ApiService.consultarStatusZeragem(resp.jobId);
          setProgressoZerar(
            `Zerando ${st.processados} / ${st.total} produtos (${st.percentual}%)...`
          );
          if (st.status === 'CONCLUIDO') {
            mensagemFinal =
              st.mensagem ||
              `Estoque zerado com sucesso! ${st.total} produto(s) atualizados para 0,000.`;
            break;
          }
          if (st.status === 'ERRO') {
            throw new Error(st.erro || 'Erro ao processar lote de zeragem.');
          }
        }
      }

      playBeep('success');
      setModalZerarEstoque(false);
      setProduto(null);
      setCodigoInput('');
      setErroMsg(null);
      setMsgSucesso(mensagemFinal);
      setModalSucesso(true);
    } catch (err: any) {
      playBeep('error');
      alert(`Erro ao zerar estoque no banco ANSG: ${err.message || 'Falha de comunicação'}`);
    } finally {
      setZerandoEstoque(false);
      setProgressoZerar('');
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

  const executarEnvioAuditoria = async (prodAlvo: ProdutoEstoque, ativarNoEnvio = false) => {
    const qtd = qtdAuditoria.trim() === '' ? NaN : parseQuantidadeInput(qtdAuditoria);
    if (isNaN(qtd) || qtd < 0) {
      alert('Informe uma quantidade válida para a auditoria.');
      return;
    }

    setEnviandoAuditoria(true);
    const item = {
      id: Date.now().toString(),
      produtoCodigo: prodAlvo.codigo,
      descricao: prodAlvo.descricao,
      quantidadeInformada: qtd,
      dataHora: new Date().toISOString(),
      usuario: 'OPERADOR',
      status: 'ENVIADO' as const,
    };

    try {
      const resposta = await ApiService.enviarAuditoria(item, ativarNoEnvio);
      await StorageService.adicionarAuditoria(item);

      const qtdConfirmada = resposta.qtde_nova ?? qtd;
      setProduto({ ...prodAlvo, quantidade: qtdConfirmada, situacao: 'ATIVO', ativo: true });
      setModalAuditoria(false);
      setMsgSucesso(
        `Quantidade (${formatarQuantidadeAnsg(qtdConfirmada)}) do produto "${prodAlvo.descricao}" gravada e confirmada no banco de dados ANSG!`
      );
      setModalSucesso(true);
    } catch (err: any) {
      if (err?.codigoErro === 'PRODUTO_INATIVO') {
        setModalAuditoria(false);
        setProdutoInativoPendente({
          ...prodAlvo,
          situacao: err.situacao || 'INATIVO',
          ativo: false,
        });
        setLancarAposAtivar(true);
        setModalProdutoInativo(true);
        return;
      }
      alert(`Erro ao atualizar banco ANSG: ${err.message || 'Falha de comunicação'}`);
    } finally {
      setEnviandoAuditoria(false);
    }
  };

  const confirmarEnvioAuditoria = async () => {
    if (!produto) return;
    await executarEnvioAuditoria(produto, false);
  };

  const confirmarAtivacaoProduto = async () => {
    if (!produtoInativoPendente) return;
    setAtivandoProduto(true);
    try {
      const res = await ApiService.ativarProduto(produtoInativoPendente.codigo);
      const prodAtivado = res.produto || {
        ...produtoInativoPendente,
        situacao: 'ATIVO',
        ativo: true,
      };
      playBeep('success');
      setModalProdutoInativo(false);
      setProdutoInativoPendente(null);
      setProduto(prodAtivado);

      if (lancarAposAtivar && qtdAuditoria.trim() !== '') {
        setLancarAposAtivar(false);
        await executarEnvioAuditoria(prodAtivado, true);
      }
    } catch (err: any) {
      playBeep('error');
      alert(`Erro ao ativar produto no banco ANSG: ${err.message || 'Falha de comunicação'}`);
    } finally {
      setAtivandoProduto(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Topo / Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image source={wdtechLogo} style={styles.headerLogo} resizeMode="cover" />
          <View style={styles.headerBrandText}>
            <Text style={styles.headerTitle}>WDTECH STOCK</Text>
            <Text style={styles.headerSubtitle}>Consulta Rápida de Estoque</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          {!!config.empresaNome && (
            <Text style={styles.headerEmpresaTexto} numberOfLines={1}>
              Empresa: {config.empresaNome}
            </Text>
          )}
          {Platform.OS === 'web' && !jaInstalado && (
            <TouchableOpacity style={styles.btnInstalarHeader} onPress={() => setModalInstalar(true)}>
              <Download size={16} color="#FFFFFF" />
              <Text style={styles.btnInstalarHeaderText}>Instalar</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.btnConfig} onPress={onAbrirConfig}>
            <Settings size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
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

        {/* Ação de Pré-Contagem: Zerar todo o estoque antes de começar */}
        <TouchableOpacity
          style={styles.btnZerarEstoque}
          onPress={() => setModalZerarEstoque(true)}
        >
          <RotateCcw size={18} color="#BF2600" />
          <Text style={styles.btnZerarEstoqueTexto}>
            Zerar Todo o Estoque Antes da Contagem
          </Text>
        </TouchableOpacity>

        {/* Mensagem de Erro */}
        {erroMsg && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{erroMsg}</Text>
          </View>
        )}

        {/* Destaque com a Logo Principal da WDTECH quando nenhum produto está aberto */}
        {!produto && !erroMsg && !carregando && (
          <View style={styles.brandCard}>
            <Image source={wdtechLogo} style={styles.brandLogo} resizeMode="cover" />
            <Text style={styles.brandTitle}>WDTECH</Text>
            <Text style={styles.brandTagline}>A tecnologia em suas mãos.</Text>
            <Text style={styles.brandHint}>
              Bipe com a câmera ou digite o código EAN para consultar e auditar o estoque
            </Text>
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
              <Text style={styles.detailLabel}>Situação:</Text>
              <View style={styles.situacaoAtivoBadge}>
                <Text style={styles.situacaoAtivoTexto}>{produto.situacao || 'ATIVO'}</Text>
              </View>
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

      {/* Modal de Produto Não Cadastrado -> SIM ou NÃO */}
      <Modal
        visible={modalNaoCadastrado}
        animationType="fade"
        transparent={true}
        onRequestClose={() => !buscandoDadosEan && setModalNaoCadastrado(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalNaoCadContent}>
            <View style={styles.warnBadge}>
              <AlertTriangle size={38} color="#FF8B00" />
            </View>
            <Text style={styles.modalNaoCadTitulo}>Produto não cadastrado!!</Text>
            <Text style={styles.modalNaoCadCodigo}>Código / EAN: {eanNaoEncontrado}</Text>
            <Text style={styles.modalNaoCadPergunta}>
              Deseja fazer o cadastro deste produto?
            </Text>

            {buscandoDadosEan ? (
              <View style={styles.buscandoOnlineBox}>
                <ActivityIndicator color="#0052cc" size="small" />
                <Text style={styles.buscandoOnlineText}>
                  Buscando todas as informações pelo EAN...
                </Text>
              </View>
            ) : (
              <View style={styles.modalNaoCadAcoes}>
                <TouchableOpacity
                  style={styles.btnNao}
                  onPress={() => setModalNaoCadastrado(false)}
                >
                  <Text style={styles.btnNaoTexto}>NÃO</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.btnSim}
                  onPress={iniciarCadastroPorEan}
                >
                  <PackagePlus size={18} color="#FFFFFF" />
                  <Text style={styles.btnSimTexto}>SIM</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Modal Completo de Cadastro por EAN */}
      <CadastroProdutoModal
        visible={modalCadastro}
        dadosIniciais={dadosLookupEan}
        onFechar={() => setModalCadastro(false)}
        onProdutoCadastrado={handleProdutoCadastrado}
      />

      {/* Modal de Produto Inativo (Pergunta se deseja colocar ATIVO) */}
      <Modal
        visible={modalProdutoInativo}
        animationType="fade"
        transparent={true}
        onRequestClose={() => !ativandoProduto && setModalProdutoInativo(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalNaoCadContent}>
            <View style={[styles.warnBadge, { backgroundColor: '#FFF0B3' }]}>
              <AlertTriangle size={38} color="#FF8B00" />
            </View>
            <Text style={styles.modalNaoCadTitulo}>Produto Inativo</Text>
            {produtoInativoPendente && (
              <>
                <Text style={styles.modalNaoCadCodigo}>
                  {produtoInativoPendente.codigo} - {produtoInativoPendente.descricao}
                </Text>
                <Text style={[styles.zerarAvisoDetalhe, { marginBottom: 8 }]}>
                  Situação atual: {produtoInativoPendente.situacao || 'INATIVO'}
                  {produtoInativoPendente.ean ? ` | EAN: ${produtoInativoPendente.ean}` : ''}
                </Text>
              </>
            )}
            <Text style={styles.modalNaoCadPergunta}>
              Este produto está INATIVO. Deseja colocá-lo como ATIVO?
            </Text>

            {ativandoProduto ? (
              <View style={styles.buscandoOnlineBox}>
                <ActivityIndicator color="#0052cc" size="small" />
                <Text style={styles.buscandoOnlineText}>Ativando produto no banco ANSG...</Text>
              </View>
            ) : (
              <View style={styles.modalNaoCadAcoes}>
                <TouchableOpacity
                  style={styles.btnNao}
                  onPress={() => {
                    setModalProdutoInativo(false);
                    setProdutoInativoPendente(null);
                    setLancarAposAtivar(false);
                  }}
                >
                  <Text style={styles.btnNaoTexto}>NÃO</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btnSim, { backgroundColor: '#00875A' }]}
                  onPress={confirmarAtivacaoProduto}
                >
                  <Text style={styles.btnSimTexto}>SIM, ATIVAR</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Modal de Confirmação: Zerar Todo o Estoque Antes da Contagem (SIM ou NÃO) */}
      <Modal
        visible={modalZerarEstoque}
        animationType="fade"
        transparent={true}
        onRequestClose={() => !zerandoEstoque && setModalZerarEstoque(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalNaoCadContent}>
            <View style={[styles.warnBadge, { backgroundColor: '#FFEBE6' }]}>
              <AlertTriangle size={38} color="#BF2600" />
            </View>
            <Text style={styles.modalNaoCadTitulo}>Zerar Todo o Estoque?</Text>
            <Text style={styles.modalNaoCadCodigo}>
              Empresa: {config.empresaId} | Banco: {config.nomeBanco}
            </Text>
            <Text style={styles.modalNaoCadPergunta}>
              Deseja zerar todo o estoque antes de começar a contagem?
            </Text>
            <Text style={styles.zerarAvisoDetalhe}>
              Todos os produtos do Estoque Geral ficarão com 0,000 (com backup automático salvo no servidor antes da zeragem).
            </Text>

            {zerandoEstoque ? (
              <View style={styles.buscandoOnlineBox}>
                <ActivityIndicator color="#BF2600" size="small" />
                <Text style={[styles.buscandoOnlineText, { color: '#BF2600' }]}>
                  {progressoZerar || 'Gerando backup e zerando estoque no ANSG...'}
                </Text>
              </View>
            ) : (
              <View style={styles.modalNaoCadAcoes}>
                <TouchableOpacity
                  style={styles.btnNao}
                  onPress={() => setModalZerarEstoque(false)}
                >
                  <Text style={styles.btnNaoTexto}>NÃO</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btnSim, { backgroundColor: '#BF2600' }]}
                  onPress={confirmarZerarEstoque}
                >
                  <RotateCcw size={18} color="#FFFFFF" />
                  <Text style={styles.btnSimTexto}>SIM</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Modal de Instalação iOS e Android */}
      <Modal
        visible={modalInstalar}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setModalInstalar(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalNaoCadContent}>
            <Image source={wdtechLogo} style={styles.modalLogo} resizeMode="cover" />
            <Text style={[styles.modalNaoCadTitulo, { color: '#0747A6' }]}>
              Instalar WDTECH Stock
            </Text>
            <Text style={styles.instalarSub}>
              Instale na tela inicial do celular como aplicativo completo:
            </Text>

            {deferredPrompt && (
              <TouchableOpacity
                style={[styles.btnSim, { width: '100%', flex: undefined, marginBottom: 10 }]}
                onPress={instalarPwaAndroid}
              >
                <Download size={18} color="#FFFFFF" />
                <Text style={styles.btnSimTexto}>Instalar App Agora (Android)</Text>
              </TouchableOpacity>
            )}

            {apkDisponivel && (
              <TouchableOpacity
                style={[styles.btnSim, { width: '100%', flex: undefined, backgroundColor: '#0052cc', marginBottom: 12 }]}
                onPress={baixarApkAndroid}
              >
                <Download size={18} color="#FFFFFF" />
                <Text style={styles.btnSimTexto}>Baixar APK pelo GitHub (Android)</Text>
              </TouchableOpacity>
            )}

            <View style={styles.iosGuideBox}>
              <Text style={styles.iosGuideTitle}>No Android (Chrome):</Text>
              <Text style={styles.iosGuideStep}>
                1. Toque no menu <Text style={styles.bold}>⋮</Text> no canto superior do Chrome.
              </Text>
              <Text style={styles.iosGuideStep}>
                2. Toque em <Text style={styles.bold}>"Instalar aplicativo"</Text> ou <Text style={styles.bold}>"Adicionar à tela inicial"</Text>.
              </Text>
            </View>

            <View style={styles.iosGuideBox}>
              <Text style={styles.iosGuideTitle}>No iPhone / iPad (iOS Safari):</Text>
              <Text style={styles.iosGuideStep}>
                1. Toque no ícone <Text style={styles.bold}>Compartilhar (↑)</Text> no Safari.
              </Text>
              <Text style={styles.iosGuideStep}>
                2. Toque em <Text style={styles.bold}>"Adicionar à Tela de Início"</Text> → <Text style={styles.bold}>Adicionar</Text>.
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.btnNao, { width: '100%', flex: undefined }]}
              onPress={() => setModalInstalar(false)}
            >
              <Text style={styles.btnNaoTexto}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal de Aviso de Nova Versão ("Nova versão Atualizar!" SIM ou NÃO) */}
      <Modal
        visible={modalAtualizacao}
        animationType="fade"
        transparent={true}
        onRequestClose={ignorarAtualizacao}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalNaoCadContent}>
            <View style={[styles.warnBadge, { backgroundColor: '#DEEBFF' }]}>
              <Download size={36} color="#0052cc" />
            </View>
            <Text style={[styles.modalNaoCadTitulo, { color: '#0747A6' }]}>
              Nova versão Atualizar!
            </Text>
            {novaVersaoInfo?.version ? (
              <Text style={styles.modalNaoCadCodigo}>
                Versão disponível: {novaVersaoInfo.version}
              </Text>
            ) : null}
            <Text style={styles.modalNaoCadPergunta}>
              Deseja atualizar o aplicativo agora?
            </Text>

            {atualizandoApp ? (
              <View style={styles.buscandoOnlineBox}>
                <ActivityIndicator color="#0052cc" size="small" />
                <Text style={styles.buscandoOnlineText}>Atualizando versão...</Text>
              </View>
            ) : (
              <View style={styles.modalNaoCadAcoes}>
                <TouchableOpacity style={styles.btnNao} onPress={ignorarAtualizacao}>
                  <Text style={styles.btnNaoTexto}>NÃO</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btnSim, { backgroundColor: '#0052cc' }]}
                  onPress={confirmarAtualizarVersao}
                >
                  <Download size={18} color="#FFFFFF" />
                  <Text style={styles.btnSimTexto}>SIM</Text>
                </TouchableOpacity>
              </View>
            )}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerLogo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(120, 210, 255, 0.75)',
    backgroundColor: '#050914',
  },
  headerBrandText: {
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
  modalNaoCadContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    elevation: 6,
    marginHorizontal: 10,
  },
  warnBadge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFFAE6',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalNaoCadTitulo: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#BF2600',
    marginBottom: 6,
    textAlign: 'center',
  },
  modalNaoCadCodigo: {
    fontSize: 13,
    fontWeight: '600',
    color: '#5E6C84',
    backgroundColor: '#F4F5F7',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
    marginBottom: 12,
  },
  modalNaoCadPergunta: {
    fontSize: 15,
    fontWeight: '600',
    color: '#172B4D',
    textAlign: 'center',
    marginBottom: 20,
  },
  buscandoOnlineBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  buscandoOnlineText: {
    fontSize: 14,
    color: '#0052cc',
    fontWeight: '600',
  },
  modalNaoCadAcoes: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  btnNao: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 8,
    backgroundColor: '#EBECF0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnNaoTexto: {
    color: '#42526E',
    fontWeight: 'bold',
    fontSize: 15,
  },
  btnSim: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 8,
    backgroundColor: '#00875A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSimTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  btnZerarEstoque: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFEBE6',
    borderWidth: 1,
    borderColor: '#FFBDAD',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  btnZerarEstoqueTexto: {
    color: '#BF2600',
    fontWeight: 'bold',
    fontSize: 14,
  },
  zerarAvisoDetalhe: {
    fontSize: 12,
    color: '#5E6C84',
    textAlign: 'center',
    lineHeight: 17,
    marginTop: -10,
    marginBottom: 18,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerEmpresaTexto: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 220,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  situacaoAtivoBadge: {
    backgroundColor: '#E3FCEF',
    borderWidth: 1,
    borderColor: '#57D9A3',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  situacaoAtivoTexto: {
    color: '#006644',
    fontSize: 12,
    fontWeight: 'bold',
  },
  btnInstalarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 18,
  },
  btnInstalarHeaderText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  instalarSub: {
    fontSize: 13,
    color: '#5E6C84',
    textAlign: 'center',
    marginBottom: 14,
  },
  iosGuideBox: {
    backgroundColor: '#F4F5F7',
    borderRadius: 10,
    padding: 12,
    width: '100%',
    marginBottom: 14,
  },
  iosGuideTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 6,
  },
  iosGuideStep: {
    fontSize: 12,
    color: '#42526E',
    lineHeight: 18,
  },
  brandCard: {
    backgroundColor: '#050914',
    borderRadius: 16,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginTop: 8,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#1E3A8A',
  },
  brandLogo: {
    width: 148,
    height: 148,
    borderRadius: 74,
    marginBottom: 12,
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  brandTagline: {
    fontSize: 12,
    color: '#93C5FD',
    marginTop: 4,
    letterSpacing: 0.8,
  },
  brandHint: {
    fontSize: 12,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 18,
  },
  modalLogo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: '#0052cc',
    backgroundColor: '#050914',
  },
});
