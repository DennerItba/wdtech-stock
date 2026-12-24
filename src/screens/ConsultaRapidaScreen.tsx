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
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  QrCode,
  Copy,
  Check,
  ArrowLeft,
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
  const insets = useSafeAreaInsets();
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

  // Instalação PWA / App / QR Code (iOS e Android)
  const GITHUB_APK_URL = 'https://github.com/DennerItba/wdtech-stock/releases/latest/download/WDTECH-Stock.apk';
  const [modalInstalar, setModalInstalar] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [jaInstalado, setJaInstalado] = useState(false);
  const [apkDisponivel, setApkDisponivel] = useState(true);
  const [apkDownloadUrl, setApkDownloadUrl] = useState(GITHUB_APK_URL);
  const [installInfo, setInstallInfo] = useState<{
    version?: string;
    apkDisponivel?: boolean;
    apkUrl?: string;
    localApkDisponivel?: boolean;
    localApkUrl?: string;
    portalUrl?: string;
    appUrl?: string;
    selectedIp?: string;
    ips?: { interface: string; ip: string; isVpnOrVirtual?: boolean }[];
    qrCodes?: {
      apkLocal?: string;
      apkGithub?: string;
      portal?: string;
      app?: string;
    };
  } | null>(null);
  const [qrMode, setQrMode] = useState<'apkLocal' | 'apkGithub' | 'portal'>('apkLocal');
  const [carregandoQr, setCarregandoQr] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);

  // Verificação automática de nova versão no servidor ("Nova versão Atualizar!" SIM ou NÃO)
  const [modalAtualizacao, setModalAtualizacao] = useState(false);
  const [novaVersaoInfo, setNovaVersaoInfo] = useState<{ version: string; buildId: string } | null>(null);
  const [versaoIgnorada, setVersaoIgnorada] = useState<string | null>(null);
  const [atualizandoApp, setAtualizandoApp] = useState(false);

  const mostrarAlerta = (titulo: string, msg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${titulo}: ${msg}`);
    } else {
      Alert.alert(titulo, msg);
    }
  };

  useEffect(() => {
    const APP_VERSION = '1.0.5';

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

  const getInstallApiBaseUrl = () => {
    if (Platform.OS === 'web') return '';
    const host = (config.servidorIp || '').trim();
    const porta = (config.porta || '').trim();
    if (!host) return '';
    if (host.startsWith('http://') || host.startsWith('https://')) {
      return host.replace(/\/+$/, '');
    }
    if (host.includes(':')) return `http://${host}`;
    return `http://${host}:${porta === '5432' ? '3000' : porta || '3000'}`;
  };

  const carregarInstallInfo = async (ipOverride?: string) => {
    const baseUrl = getInstallApiBaseUrl();
    if (Platform.OS !== 'web' && !baseUrl) return;
    setCarregandoQr(true);
    try {
      const query = ipOverride ? `?ip=${encodeURIComponent(ipOverride)}` : '';
      const resp = await fetch(`${baseUrl}/api/app/install-info${query}`);
      if (!resp.ok) return;
      const info = await resp.json();
      setInstallInfo(info);
      if (info?.apkDisponivel) setApkDisponivel(true);
      if (info?.apkUrl && typeof info.apkUrl === 'string' && info.apkUrl.startsWith('http')) {
        setApkDownloadUrl(info.apkUrl);
      }
      if (!ipOverride) {
        setQrMode(info?.localApkDisponivel ? 'apkLocal' : 'apkGithub');
      }
    } catch {
      // mantém fallback padrão
    } finally {
      setCarregandoQr(false);
    }
  };

  useEffect(() => {
    carregarInstallInfo();

    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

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
  }, [config.servidorIp, config.porta]);

  const abrirModalInstalar = () => {
    setLinkCopiado(false);
    setModalInstalar(true);
    carregarInstallInfo();
  };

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

  const abrirUrlDownload = (url: string) => {
    if (!url) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = url;
    } else {
      Linking.openURL(url).catch(() => {});
    }
  };

  const baixarApkAndroid = () => {
    abrirUrlDownload(apkDownloadUrl);
  };

  const baixarApkLocal = () => {
    if (installInfo?.localApkUrl) {
      abrirUrlDownload(installInfo.localApkUrl);
    }
  };

  const copiarLinkQr = async (url: string) => {
    if (!url) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setLinkCopiado(true);
        setTimeout(() => setLinkCopiado(false), 2500);
      }
    } catch {
      // ignora se clipboard bloqueado
    }
  };

  const qrAtivoUrl =
    qrMode === 'apkLocal' && installInfo?.localApkDisponivel
      ? installInfo.localApkUrl || apkDownloadUrl
      : qrMode === 'portal'
        ? installInfo?.portalUrl || apkDownloadUrl
        : installInfo?.apkUrl || apkDownloadUrl;

  const qrAtivoImg =
    qrMode === 'apkLocal' && installInfo?.localApkDisponivel
      ? installInfo?.qrCodes?.apkLocal || ''
      : qrMode === 'portal'
        ? installInfo?.qrCodes?.portal || ''
        : installInfo?.qrCodes?.apkGithub || '';

  const qrAtivoDescricao =
    qrMode === 'apkLocal' && installInfo?.localApkDisponivel
      ? 'Download instantâneo do APK Android pelo Wi-Fi local.'
      : qrMode === 'portal'
        ? 'Abre a página de instalação para iPhone (Safari) e Android.'
        : 'Baixa o APK Android pelo GitHub (funciona em qualquer internet).';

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
      mostrarAlerta('Atenção', 'Informe um código ou realize o escaneamento.');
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
      mostrarAlerta('Erro', `Erro ao zerar estoque no banco ANSG: ${err.message || 'Falha de comunicação'}`);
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
      mostrarAlerta('Atenção', 'Informe uma quantidade válida para a auditoria.');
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
      mostrarAlerta('Erro', `Erro ao atualizar banco ANSG: ${err.message || 'Falha de comunicação'}`);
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
      mostrarAlerta('Erro', `Erro ao ativar produto no banco ANSG: ${err.message || 'Falha de comunicação'}`);
    } finally {
      setAtivandoProduto(false);
    }
  };

  // No Android/iOS nativo: renderiza o scanner diretamente na Activity principal (SEM <Modal> e SEM overlay com elevation!)
  // Elimina 100% o bug de SurfaceView / CameraX com tela preta no React Native Fabric!
  if (cameraAtiva && Platform.OS !== 'web') {
    return (
      <UniversalBarcodeScanner
        onCodeScanned={handleBarcodeScanned}
        onFechar={() => setCameraAtiva(false)}
      />
    );
  }

  return (
    <View style={styles.container}>
      {/* Topo / Header */}
      <View
        style={[
          styles.header,
          { paddingTop: Platform.OS === 'web' ? 14 : Math.max(insets.top, 12) + 8 },
        ]}
      >
        <View style={styles.headerInner}>
          <View style={styles.headerLeft}>
            <Image source={wdtechLogo} style={styles.headerLogo} resizeMode="cover" />
            <View style={styles.headerBrandText}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                WDTECH STOCK
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                Consulta e Auditoria de Estoque
              </Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity style={styles.btnInstalarHeader} onPress={abrirModalInstalar}>
              <QrCode size={15} color="#FFFFFF" />
              <Text style={styles.btnInstalarHeaderText}>Instalar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnConfig} onPress={onAbrirConfig}>
              <Settings size={19} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Barra de Status do Banco e Empresa */}
      <TouchableOpacity style={styles.bannerBanco} onPress={onAbrirConfig} activeOpacity={0.75}>
        <View style={styles.bannerBancoInner}>
          <View style={styles.bannerStatusLeft}>
            <View style={styles.statusOnlineDot} />
            <Database size={14} color="#0747A6" />
            <Text style={styles.bannerBancoTexto} numberOfLines={1}>
              Banco: <Text style={styles.bold}>{config.nomeBanco || 'ansg'}</Text>
            </Text>
          </View>
          <View style={styles.empresaPill}>
            <Text style={styles.empresaPillText} numberOfLines={1}>
              {config.empresaNome ? config.empresaNome : `Empresa ${config.empresaId || '1'}`}
            </Text>
          </View>
        </View>
      </TouchableOpacity>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentInner}>
          {/* Painel de Busca com Teclado Numérico */}
          <View style={styles.searchCard}>
            <View style={styles.searchCardHeader}>
              <Text style={styles.searchLabel}>Código / Código de Barras / EAN</Text>
              <View style={styles.searchTag}>
                <Text style={styles.searchTagText}>Busca Rápida</Text>
              </View>
            </View>

            <View style={styles.inputRow}>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.input}
                  value={codigoInput}
                  onChangeText={setCodigoInput}
                  placeholder="Digite o código ou bipe o EAN..."
                  placeholderTextColor="#94A3B8"
                  keyboardType="numeric"
                  inputMode="numeric"
                  onSubmitEditing={() => consultar()}
                />
                {codigoInput.length > 0 && (
                  <TouchableOpacity
                    style={styles.btnClearInput}
                    onPress={() => setCodigoInput('')}
                  >
                    <X size={16} color="#64748B" />
                  </TouchableOpacity>
                )}
              </View>
              <TouchableOpacity
                style={styles.btnCamera}
                onPress={abrirScanner}
                activeOpacity={0.85}
              >
                <Camera size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.btnConsultar}
              onPress={() => consultar()}
              activeOpacity={0.85}
            >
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

          {/* Destaque com a Logo Principal da WDTECH quando nenhum produto está aberto */}
          {!produto && !erroMsg && !carregando && (
            <View style={styles.brandCard}>
              <Image source={wdtechLogo} style={styles.brandLogo} resizeMode="cover" />
              <Text style={styles.brandTitle}>WDTECH</Text>
              <Text style={styles.brandTagline}>A tecnologia em suas mãos.</Text>
              <View style={styles.brandHintPill}>
                <Text style={styles.brandHint}>
                  Bipe com a câmera ou digite o código EAN para consultar e auditar o estoque
                </Text>
              </View>
            </View>
          )}

          {/* Card do Produto Localizado */}
          {produto && (
            <View style={styles.productCard}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLeft}>
                  <Package size={20} color="#0747A6" />
                  <Text style={styles.cardHeaderTitle}>Dados do Produto</Text>
                </View>
                <TouchableOpacity
                  style={styles.btnVoltarCard}
                  onPress={limparTelaParaProximoProduto}
                  activeOpacity={0.75}
                >
                  <ArrowLeft size={15} color="#0747A6" />
                  <Text style={styles.btnVoltarCardTexto}>Voltar</Text>
                </TouchableOpacity>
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

              {/* Botão Voltar à Tela Anterior */}
              <TouchableOpacity
                style={styles.btnVoltarProduto}
                onPress={limparTelaParaProximoProduto}
                activeOpacity={0.8}
              >
                <ArrowLeft size={18} color="#334155" />
                <Text style={styles.btnVoltarProdutoTexto}>Voltar à Tela Anterior</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Ferramenta de Pré-Contagem: separada das ações principais para evitar toques acidentais */}
          <View style={styles.preContagemSection}>
            <Text style={styles.preContagemLabel}>FERRAMENTAS DE PRÉ-CONTAGEM</Text>
            <TouchableOpacity
              style={styles.btnZerarEstoque}
              onPress={() => setModalZerarEstoque(true)}
              activeOpacity={0.8}
            >
              <RotateCcw size={16} color="#B91C1C" />
              <Text style={styles.btnZerarEstoqueTexto}>
                Zerar Todo o Estoque Antes da Contagem
              </Text>
            </TouchableOpacity>
          </View>
        </View>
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

      {/* Modal de Instalação iOS e Android com QR Code */}
      <Modal
        visible={modalInstalar}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setModalInstalar(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalNaoCadContent, styles.modalInstalarCard]}>
            <TouchableOpacity
              style={styles.modalCloseCorner}
              onPress={() => setModalInstalar(false)}
              hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
            >
              <X size={20} color="#64748B" />
            </TouchableOpacity>
            <ScrollView
              style={{ width: '100%' }}
              contentContainerStyle={{ alignItems: 'center', paddingBottom: 4 }}
              showsVerticalScrollIndicator={false}
            >
              <Image source={wdtechLogo} style={styles.modalLogo} resizeMode="cover" />
              <Text style={[styles.modalNaoCadTitulo, { color: '#0747A6' }]}>
                Instalar WDTECH Stock
              </Text>
              <Text style={styles.instalarSub}>
                Aponte a câmera de outro celular para o QR Code abaixo para instalar rapidamente:
              </Text>

              {/* Seletor do destino do QR Code */}
              <View style={styles.qrTabsRow}>
                {installInfo?.localApkDisponivel && (
                  <TouchableOpacity
                    style={[styles.qrTabBtn, qrMode === 'apkLocal' && styles.qrTabBtnActive]}
                    onPress={() => setQrMode('apkLocal')}
                  >
                    <Text style={[styles.qrTabText, qrMode === 'apkLocal' && styles.qrTabTextActive]}>
                      APK Wi-Fi
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.qrTabBtn, qrMode === 'apkGithub' && styles.qrTabBtnActive]}
                  onPress={() => setQrMode('apkGithub')}
                >
                  <Text style={[styles.qrTabText, qrMode === 'apkGithub' && styles.qrTabTextActive]}>
                    APK GitHub
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.qrTabBtn, qrMode === 'portal' && styles.qrTabBtnActive]}
                  onPress={() => setQrMode('portal')}
                >
                  <Text style={[styles.qrTabText, qrMode === 'portal' && styles.qrTabTextActive]}>
                    iPhone / Web
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Caixa do QR Code */}
              <View style={styles.qrContainer}>
                {carregandoQr ? (
                  <View style={styles.qrLoadingBox}>
                    <ActivityIndicator size="large" color="#0747A6" />
                    <Text style={styles.qrLoadingText}>Gerando QR Code...</Text>
                  </View>
                ) : qrAtivoImg ? (
                  <Image source={{ uri: qrAtivoImg }} style={styles.qrImage} resizeMode="contain" />
                ) : (
                  <View style={styles.qrLoadingBox}>
                    <QrCode size={48} color="#94A3B8" />
                    <Text style={styles.qrLoadingText}>QR Code indisponível sem conexão ao servidor</Text>
                  </View>
                )}

                <Text style={styles.qrDescText}>{qrAtivoDescricao}</Text>
                <Text style={styles.qrUrlText} selectable>
                  {qrAtivoUrl}
                </Text>

                {Platform.OS === 'web' && (
                  <TouchableOpacity
                    style={styles.btnCopiarLink}
                    onPress={() => copiarLinkQr(qrAtivoUrl)}
                  >
                    {linkCopiado ? (
                      <Check size={14} color="#006644" />
                    ) : (
                      <Copy size={14} color="#0747A6" />
                    )}
                    <Text style={[styles.btnCopiarLinkText, linkCopiado && { color: '#006644' }]}>
                      {linkCopiado ? 'Link copiado!' : 'Copiar link'}
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Seletor de IP quando houver mais de uma interface de rede */}
                {qrMode !== 'apkGithub' && installInfo?.ips && installInfo.ips.length > 1 && (
                  <View style={styles.ipSelectorBox}>
                    <Text style={styles.ipSelectorLabel}>Rede do servidor:</Text>
                    <View style={styles.ipChipsRow}>
                      {installInfo.ips.map((item) => {
                        const ativo = item.ip === installInfo.selectedIp;
                        return (
                          <TouchableOpacity
                            key={`${item.interface}-${item.ip}`}
                            style={[styles.ipChip, ativo && styles.ipChipActive]}
                            onPress={() => carregarInstallInfo(item.ip)}
                          >
                            <Text style={[styles.ipChipText, ativo && styles.ipChipTextActive]}>
                              {item.ip}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
              </View>

              {/* Ações diretas neste dispositivo */}
              {deferredPrompt && !jaInstalado && (
                <TouchableOpacity
                  style={[styles.btnSim, { width: '100%', flex: undefined, marginBottom: 8 }]}
                  onPress={instalarPwaAndroid}
                >
                  <Download size={18} color="#FFFFFF" />
                  <Text style={styles.btnSimTexto}>Instalar App Agora (Android)</Text>
                </TouchableOpacity>
              )}

              {installInfo?.localApkDisponivel && (
                <TouchableOpacity
                  style={[styles.btnSim, { width: '100%', flex: undefined, backgroundColor: '#00875A', marginBottom: 8 }]}
                  onPress={baixarApkLocal}
                >
                  <Download size={18} color="#FFFFFF" />
                  <Text style={styles.btnSimTexto}>Baixar APK pelo Wi-Fi Local</Text>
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
                  1. Escaneie o QR Code ou toque em <Text style={styles.bold}>Baixar APK</Text>.
                </Text>
                <Text style={styles.iosGuideStep}>
                  2. Abra o arquivo baixado e permita <Text style={styles.bold}>Instalar apps desconhecidos</Text>, se solicitado.
                </Text>
              </View>

              <View style={styles.iosGuideBox}>
                <Text style={styles.iosGuideTitle}>No iPhone / iPad (iOS Safari):</Text>
                <Text style={styles.iosGuideStep}>
                  1. Escaneie o QR Code na aba <Text style={styles.bold}>iPhone / Web</Text>.
                </Text>
                <Text style={styles.iosGuideStep}>
                  2. Toque em <Text style={styles.bold}>Compartilhar (↑)</Text> → <Text style={styles.bold}>"Adicionar à Tela de Início"</Text>.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.btnNao, { width: '100%', flex: undefined }]}
                onPress={() => setModalInstalar(false)}
              >
                <Text style={styles.btnNaoTexto}>Fechar</Text>
              </TouchableOpacity>
            </ScrollView>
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

      {/* Leitor de Câmera Web/PWA (iOS Safari / Chrome) */}
      {cameraAtiva && Platform.OS === 'web' && (
        <Modal
          visible={true}
          animationType="fade"
          onRequestClose={() => setCameraAtiva(false)}
        >
          <UniversalBarcodeScanner
            onCodeScanned={handleBarcodeScanned}
            onFechar={() => setCameraAtiva(false)}
          />
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    backgroundColor: '#0747A6',
    paddingBottom: 14,
    paddingHorizontal: 16,
    elevation: 4,
    shadowColor: '#0B132B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
  },
  headerInner: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  headerLogo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.85)',
    backgroundColor: '#050914',
  },
  headerBrandText: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#BFDBFE',
    marginTop: 1,
  },
  btnConfig: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerBanco: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  bannerBancoInner: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  bannerStatusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  statusOnlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  bannerBancoTexto: {
    fontSize: 12,
    color: '#334155',
  },
  empresaPill: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    flexShrink: 1,
    maxWidth: '62%',
  },
  empresaPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E40AF',
  },
  bold: {
    fontWeight: 'bold',
  },
  scrollArea: {
    flex: 1,
  },
  content: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  contentInner: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  searchCard: {
    backgroundColor: '#FFFFFF',
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    marginBottom: 16,
  },
  searchCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  searchLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  searchTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  searchTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  inputWrapper: {
    flex: 1,
    position: 'relative',
    justifyContent: 'center',
  },
  input: {
    height: 50,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingLeft: 14,
    paddingRight: 38,
    fontSize: 16,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  btnClearInput: {
    position: 'absolute',
    right: 10,
    padding: 4,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  btnCamera: {
    width: 50,
    height: 50,
    backgroundColor: '#0F172A',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnConsultar: {
    backgroundColor: '#0052CC',
    height: 48,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#0052CC',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 2,
  },
  btnConsultarTexto: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.6,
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
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EBECF0',
    paddingBottom: 10,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  btnVoltarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  btnVoltarCardTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0747A6',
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
  btnVoltarProduto: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    height: 44,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  btnVoltarProdutoTexto: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 22,
    elevation: 6,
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
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    elevation: 6,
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
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    elevation: 8,
    position: 'relative',
  },
  modalCloseCorner: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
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
  preContagemSection: {
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  preContagemLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  btnZerarEstoque: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  btnZerarEstoqueTexto: {
    color: '#B91C1C',
    fontWeight: '700',
    fontSize: 13,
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
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  btnInstalarHeaderText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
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
    backgroundColor: '#0B132B',
    borderRadius: 16,
    paddingVertical: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
    elevation: 2,
    borderWidth: 1,
    borderColor: '#1E3A8A',
  },
  brandLogo: {
    width: 82,
    height: 82,
    borderRadius: 41,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(96, 165, 250, 0.5)',
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 2.4,
  },
  brandTagline: {
    fontSize: 12,
    color: '#93C5FD',
    marginTop: 3,
    letterSpacing: 0.6,
  },
  brandHintPill: {
    marginTop: 12,
    backgroundColor: 'rgba(30, 58, 138, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.25)',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  brandHint: {
    fontSize: 12,
    color: '#CBD5E1',
    textAlign: 'center',
    lineHeight: 17,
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
  modalInstalarCard: {
    maxHeight: '90%',
    paddingVertical: 18,
  },
  qrTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 12,
    width: '100%',
  },
  qrTabBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  qrTabBtnActive: {
    backgroundColor: '#0747A6',
    borderColor: '#0747A6',
  },
  qrTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  qrTabTextActive: {
    color: '#FFFFFF',
  },
  qrContainer: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  qrImage: {
    width: 210,
    height: 210,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  qrLoadingBox: {
    width: 210,
    height: 210,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 8,
  },
  qrLoadingText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
  qrDescText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0747A6',
    textAlign: 'center',
    marginTop: 10,
  },
  qrUrlText: {
    fontSize: 11,
    color: '#5E6C84',
    textAlign: 'center',
    marginTop: 4,
  },
  btnCopiarLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#E6F0FF',
  },
  btnCopiarLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0747A6',
  },
  ipSelectorBox: {
    marginTop: 10,
    alignItems: 'center',
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
  },
  ipSelectorLabel: {
    fontSize: 11,
    color: '#5E6C84',
    marginBottom: 6,
  },
  ipChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  ipChip: {
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  ipChipActive: {
    backgroundColor: '#0052cc',
    borderColor: '#0052cc',
  },
  ipChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
  },
  ipChipTextActive: {
    color: '#FFFFFF',
  },
});
