import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  BackHandler,
  Linking,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, BarcodeType } from 'expo-camera';
import { X, Flashlight, RotateCcw, ZoomIn, ScanLine, RefreshCw, Focus } from 'lucide-react-native';
import { playBeep } from '../utils/sound';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

const BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
  'qr',
  'datamatrix',
];

export const BarcodeScannerModal: React.FC<Props> = ({
  onCodeScanned,
  onFechar,
}) => {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(0); // 0 = 1x, 0.15 = ~1.5x, 0.30 = ~2x
  const [autofocus, setAutofocus] = useState<'on' | 'off'>('off'); // 'off' = contínuo no expo-camera Android
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraKey, setCameraKey] = useState(1);
  const [abrindoGoogleScanner, setAbrindoGoogleScanner] = useState(false);

  const scannedRef = useRef(false);
  const requestedOnceRef = useRef(false);
  const onCodeScannedRef = useRef(onCodeScanned);
  const onFecharRef = useRef(onFechar);
  onCodeScannedRef.current = onCodeScanned;
  onFecharRef.current = onFechar;

  const googleScannerDisponivel =
    Platform.OS !== 'web' && !!CameraView.isModernBarcodeScannerAvailable;

  // Intercepta botão Voltar físico do Android para fechar a câmera com segurança
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onFecharRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  // Solicita permissão da câmera apenas UMA vez ao abrir (evita loop infinito se negado)
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !requestedOnceRef.current) {
      requestedOnceRef.current = true;
      requestPermission().catch(() => {});
    }
  }, [permission, requestPermission]);

  // Guardião: se o preview da câmera não ficar pronto em 4.5s no Android, exibe aviso com botão de reinício/Google Scanner
  useEffect(() => {
    if (!permission?.granted || cameraReady || cameraError) return;
    const timer = setTimeout(() => {
      if (!cameraReady) {
        setCameraError(
          'A câmera demorou para iniciar. Toque em "Reiniciar Câmera" ou use o "Scanner Google".'
        );
      }
    }, 4500);
    return () => clearTimeout(timer);
  }, [permission?.granted, cameraReady, cameraError, cameraKey]);

  const concluirLeitura = useCallback((rawData: string) => {
    const clean = String(rawData || '').trim();
    if (!clean || scannedRef.current) return;
    scannedRef.current = true;
    setScanned(true);
    playBeep('success');
    onCodeScannedRef.current(clean);
    onFecharRef.current();
  }, []);

  const handleBarcodeScanned = useCallback(
    ({ data }: { type: string; data: string }) => {
      concluirLeitura(data);
    },
    [concluirLeitura]
  );

  // Fallback nativo Google ML Kit Code Scanner (Android Play Services — nunca dá tela preta!)
  const abrirGoogleScanner = useCallback(async () => {
    if (!googleScannerDisponivel || abrindoGoogleScanner) return;
    setAbrindoGoogleScanner(true);
    let sub: { remove?: () => void } | null = null;
    try {
      sub = CameraView.onModernBarcodeScanned((event) => {
        if (event?.data) {
          concluirLeitura(event.data);
        }
      });
      await CameraView.launchScanner({
        barcodeTypes: BARCODE_TYPES,
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (!msg.toLowerCase().includes('cancel')) {
        setCameraError('Não foi possível abrir o Scanner Google neste aparelho.');
      }
    } finally {
      try {
        sub?.remove?.();
      } catch {}
      setAbrindoGoogleScanner(false);
    }
  }, [googleScannerDisponivel, abrindoGoogleScanner, concluirLeitura]);

  const reiniciarCamera = () => {
    scannedRef.current = false;
    setScanned(false);
    setCameraError(null);
    setCameraReady(false);
    setCameraKey((k) => k + 1);
  };

  const alternarZoom = () => {
    setZoom((z) => (z < 0.08 ? 0.14 : z < 0.22 ? 0.28 : 0));
  };

  const refocarAgora = () => {
    setAutofocus('on');
    setTimeout(() => setAutofocus('off'), 350);
  };

  const zoomLabel = zoom < 0.08 ? '1.0x' : zoom < 0.22 ? '1.5x' : '2.0x';

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#38BDF8" />
        <Text style={styles.permissionText}>Preparando câmera...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Permissão da Câmera</Text>
        <Text style={styles.permissionText}>
          O WDTECH Stock precisa de permissão para utilizar a câmera como leitor de código de barras.
        </Text>
        {permission.canAskAgain ? (
          <TouchableOpacity style={styles.btnPermissao} onPress={requestPermission}>
            <Text style={styles.btnPermissaoTexto}>Permitir Acesso à Câmera</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.btnPermissao}
            onPress={() => Linking.openSettings().catch(() => {})}
          >
            <Text style={styles.btnPermissaoTexto}>Abrir Configurações do Android</Text>
          </TouchableOpacity>
        )}
        {googleScannerDisponivel && (
          <TouchableOpacity
            style={[styles.btnPermissao, { backgroundColor: '#00875A' }]}
            onPress={abrirGoogleScanner}
          >
            <Text style={styles.btnPermissaoTexto}>Usar Scanner Google</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.btnVoltar} onPress={onFechar}>
          <Text style={styles.btnVoltarTexto}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* CameraView montado direto na Activity principal (FORA de Modal/Dialog) para 100% compatibilidade Android CameraX */}
      <CameraView
        key={`cam-${cameraKey}`}
        style={StyleSheet.absoluteFill}
        facing="back"
        mode="picture"
        active={true}
        enableTorch={torch}
        zoom={zoom}
        autofocus={autofocus}
        onCameraReady={() => {
          setCameraReady(true);
          setCameraError(null);
        }}
        onMountError={(e) => {
          setCameraReady(false);
          setCameraError(
            e?.message || 'Não foi possível iniciar o preview da câmera neste dispositivo.'
          );
        }}
        barcodeScannerSettings={{
          barcodeTypes: BARCODE_TYPES,
        }}
        onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
      />

      {/* Toque na tela para refocar instantaneamente */}
      <Pressable style={StyleSheet.absoluteFill} onPress={refocarAgora} />

      {/* Overlay com controles e mira central */}
      <View
        style={[
          styles.overlay,
          {
            paddingTop: Math.max(insets.top, 16) + 12,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.topControls}>
          <TouchableOpacity style={styles.iconBtn} onPress={onFechar} activeOpacity={0.8}>
            <X size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.topRightRow}>
            <TouchableOpacity style={styles.pillBtn} onPress={alternarZoom} activeOpacity={0.8}>
              <ZoomIn size={17} color="#FFFFFF" />
              <Text style={styles.pillBtnText}>{zoomLabel}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.iconBtn} onPress={refocarAgora} activeOpacity={0.8}>
              <Focus size={21} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.iconBtn, torch && styles.iconBtnActive]}
              onPress={() => setTorch((t) => !t)}
              activeOpacity={0.8}
            >
              <Flashlight size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Mira de leitura ou aviso se houve falha de câmera */}
        {cameraError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorCardTitle}>Câmera não respondeu</Text>
            <Text style={styles.errorCardText}>{cameraError}</Text>
            <View style={styles.errorActions}>
              <TouchableOpacity style={styles.btnRetry} onPress={reiniciarCamera}>
                <RefreshCw size={16} color="#FFFFFF" />
                <Text style={styles.btnRetryText}>Reiniciar Câmera</Text>
              </TouchableOpacity>
              {googleScannerDisponivel && (
                <TouchableOpacity
                  style={[styles.btnRetry, { backgroundColor: '#00875A' }]}
                  onPress={abrirGoogleScanner}
                  disabled={abrindoGoogleScanner}
                >
                  <ScanLine size={16} color="#FFFFFF" />
                  <Text style={styles.btnRetryText}>
                    {abrindoGoogleScanner ? 'Abrindo...' : 'Scanner Google'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.scanTarget} pointerEvents="none">
            <View style={styles.targetCornerTL} />
            <View style={styles.targetCornerTR} />
            <View style={styles.targetCornerBL} />
            <View style={styles.targetCornerBR} />
            <View style={styles.laserLine} />
            {!cameraReady && (
              <View style={styles.startingBadge}>
                <ActivityIndicator size="small" color="#38BDF8" />
                <Text style={styles.startingBadgeText}>Iniciando câmera...</Text>
              </View>
            )}
          </View>
        )}

        <View style={styles.bottomArea}>
          <View style={styles.bottomInstruction}>
            <Text style={styles.instructionText}>
              Aponte para o código de barras • Toque na tela para focar
            </Text>
          </View>

          <View style={styles.bottomButtonsRow}>
            {googleScannerDisponivel && (
              <TouchableOpacity
                style={styles.btnGoogleMode}
                onPress={abrirGoogleScanner}
                disabled={abrindoGoogleScanner}
                activeOpacity={0.85}
              >
                <ScanLine size={17} color="#FFFFFF" />
                <Text style={styles.btnGoogleModeText}>
                  {abrindoGoogleScanner ? 'Abrindo...' : 'Leitor Google (Rápido)'}
                </Text>
              </TouchableOpacity>
            )}

            {scanned && (
              <TouchableOpacity style={styles.btnScanNovamente} onPress={reiniciarCamera}>
                <RotateCcw size={17} color="#FFFFFF" />
                <Text style={styles.btnScanNovamenteTexto}>Escanear Novamente</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#050914',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  permissionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  permissionText: {
    fontSize: 14,
    color: '#CBD5E1',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  btnPermissao: {
    backgroundColor: '#0052cc',
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 10,
    marginBottom: 12,
    minWidth: 240,
    alignItems: 'center',
  },
  btnPermissaoTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  btnVoltar: {
    paddingVertical: 10,
  },
  btnVoltarTexto: {
    color: '#93C5FD',
    fontSize: 14,
    fontWeight: '600',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  topControls: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(5, 9, 20, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBtnActive: {
    backgroundColor: '#0052cc',
    borderColor: '#38BDF8',
  },
  pillBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: 'rgba(5, 9, 20, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  scanTarget: {
    width: 290,
    height: 175,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 32,
    height: 32,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#00E5FF',
    borderTopLeftRadius: 6,
  },
  targetCornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 32,
    height: 32,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#00E5FF',
    borderTopRightRadius: 6,
  },
  targetCornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 32,
    height: 32,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#00E5FF',
    borderBottomLeftRadius: 6,
  },
  targetCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: '#00E5FF',
    borderBottomRightRadius: 6,
  },
  laserLine: {
    width: '90%',
    height: 2,
    backgroundColor: '#EF4444',
  },
  startingBadge: {
    position: 'absolute',
    bottom: -44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(5, 9, 20, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  startingBadgeText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  errorCard: {
    width: '86%',
    maxWidth: 360,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderWidth: 1.5,
    borderColor: '#38BDF8',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  errorCardTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
  },
  errorCardText: {
    color: '#CBD5E1',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  errorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  btnRetry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#0052cc',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnRetryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  bottomArea: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 18,
    gap: 10,
  },
  bottomInstruction: {
    backgroundColor: 'rgba(5, 9, 20, 0.76)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: 'center',
  },
  instructionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  bottomButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  btnGoogleMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 135, 90, 0.92)',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(167, 243, 208, 0.5)',
  },
  btnGoogleModeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  btnScanNovamente: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0052cc',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
  },
  btnScanNovamenteTexto: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
  },
});
