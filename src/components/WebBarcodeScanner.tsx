import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { X, Flashlight, AlertCircle, Camera, ShieldCheck } from 'lucide-react-native';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
import { playBeep } from '../utils/sound';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.ITF,
];

function createZxingReader(): MultiFormatReader {
  const hints = new Map<DecodeHintType, any>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.ITF,
    BarcodeFormat.QR_CODE,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

function tryDecodeImageData(
  reader: MultiFormatReader,
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  try {
    const lum = new RGBLuminanceSource(rgba, width, height);
    const res = reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(lum)));
    if (res) return res.getText();
  } catch {
    try {
      const lum = new RGBLuminanceSource(rgba, width, height);
      if (lum.isRotateSupported()) {
        const rot = lum.rotateCounterClockwise();
        const res = reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(rot)));
        if (res) return res.getText();
      }
    } catch {
      // Sem código nesta passagem
    }
  }
  return null;
}

async function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

async function decodeBarcodeFromFile(file: File, containerId: string): Promise<string | null> {
  // 1. Redimensionar foto de câmera (iPhone/Android geram 12MP) para resoluções ideais e tentar html5-qrcode + ZXing
  const img = await loadImageFromFile(file);
  const reader = createZxingReader();
  const targetWidths = [1280, 800, 1600];

  for (const maxDim of targetWidths) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);

    // Tentativa ZXing direta
    const zxingDirect = tryDecodeImageData(reader, imageData.data, w, h);
    if (zxingDirect) return zxingDirect;

    // Tentativa com aumento de contraste em escala de cinza
    const boosted = new Uint8ClampedArray(imageData.data);
    for (let i = 0; i < boosted.length; i += 4) {
      const gray = 0.299 * boosted[i] + 0.587 * boosted[i + 1] + 0.114 * boosted[i + 2];
      const enhanced = Math.max(0, Math.min(255, (gray - 128) * 1.6 + 128));
      boosted[i] = enhanced;
      boosted[i + 1] = enhanced;
      boosted[i + 2] = enhanced;
    }
    const zxingBoost = tryDecodeImageData(reader, boosted, w, h);
    if (zxingBoost) return zxingBoost;

    // Tentativa com Html5Qrcode.scanFile na imagem redimensionada
    try {
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob((b) => res(b), 'image/jpeg', 0.92)
      );
      if (blob) {
        const resizedFile = new File([blob], 'scan.jpg', { type: 'image/jpeg' });
        const tempId = `${containerId}-file-temp`;
        let tempEl = document.getElementById(tempId);
        if (!tempEl) {
          tempEl = document.createElement('div');
          tempEl.id = tempId;
          tempEl.style.display = 'none';
          document.body.appendChild(tempEl);
        }
        try {
          const qr = new Html5Qrcode(tempId, {
            formatsToSupport: SUPPORTED_FORMATS,
            verbose: false,
          });
          const decoded = await qr.scanFile(resizedFile, false);
          try {
            qr.clear();
          } catch {}
          if (decoded) return decoded;
        } catch {
          // Segue para próxima resolução
        } finally {
          tempEl.remove();
        }
      }
    } catch {
      // Continua
    }
  }

  return null;
}

export const WebBarcodeScanner: React.FC<Props> = ({ onCodeScanned, onFechar }) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const onCodeScannedRef = useRef(onCodeScanned);
  const onFecharRef = useRef(onFechar);
  onCodeScannedRef.current = onCodeScanned;
  onFecharRef.current = onFechar;

  const isHttpsOrLocalhost =
    typeof window !== 'undefined' &&
    (window.isSecureContext ||
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  const [modoHttpFallback, setModoHttpFallback] = useState(!hasMediaDevices || !isHttpsOrLocalhost);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [processandoFoto, setProcessandoFoto] = useState(false);
  const [erroFoto, setErroFoto] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const containerId = 'barcode-scanner-region';

  const emitirLeituraSucesso = (decodedText: string) => {
    if (lastScannedRef.current === decodedText) return;
    lastScannedRef.current = decodedText;

    playBeep('success');
    if (typeof navigator !== 'undefined' && (navigator as any).vibrate) {
      (navigator as any).vibrate(100);
    }

    onCodeScannedRef.current(decodedText);
    if (scannerRef.current?.isScanning) {
      scannerRef.current.stop().catch(() => {});
    }
    onFecharRef.current();
  };

  useEffect(() => {
    if (!hasMediaDevices || !isHttpsOrLocalhost) {
      setModoHttpFallback(true);
      return;
    }

    let ativo = true;

    const timer = setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode(containerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
        });
        scannerRef.current = html5QrCode;

        const scanConfig = {
          fps: 15,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
            width: Math.min(300, Math.max(180, Math.floor(viewfinderWidth * 0.85))),
            height: Math.min(150, Math.max(90, Math.floor(viewfinderHeight * 0.42))),
          }),
        };

        try {
          await html5QrCode.start(
            { facingMode: 'environment' },
            scanConfig,
            emitirLeituraSucesso,
            () => {}
          );
        } catch (primaryErr) {
          // Fallback para lista explícita de câmeras (caso facingMode falhe no dispositivo)
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw primaryErr;
          }
          const backCam =
            cameras.find((c) => /back|traseira|rear|environment/i.test(c.label)) ||
            cameras[cameras.length - 1];
          await html5QrCode.start(backCam.id, scanConfig, emitirLeituraSucesso, () => {});
        }

        if (!ativo) return;
        try {
          const capabilities = html5QrCode.getRunningTrackCameraCapabilities();
          const torchFeature = capabilities.torchFeature();
          setTorchSupported(torchFeature.isSupported());
        } catch {
          setTorchSupported(false);
        }
      } catch (err: any) {
        if (!ativo) return;
        console.warn('Erro ao abrir câmera contínua:', err);
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === 'string'
            ? err
            : 'Não foi possível acessar a câmera.';
        setCameraError(msg);
      }
    }, 150);

    return () => {
      ativo = false;
      clearTimeout(timer);
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
      try {
        scannerRef.current?.clear();
      } catch {}
    };
  }, [hasMediaDevices, isHttpsOrLocalhost]);

  const toggleTorch = async () => {
    if (!scannerRef.current || !torchSupported) return;
    try {
      const nextState = !torchOn;
      const torchFeature = scannerRef.current
        .getRunningTrackCameraCapabilities()
        .torchFeature();
      await torchFeature.apply(nextState);
      setTorchOn(nextState);
    } catch {
      try {
        const nextState = !torchOn;
        await scannerRef.current.applyVideoConstraints({
          advanced: [{ torch: nextState } as MediaTrackConstraintSet],
        });
        setTorchOn(nextState);
      } catch {
        setTorchSupported(false);
      }
    }
  };

  const abrirCameraPorFoto = () => {
    setErroFoto(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setProcessandoFoto(true);
    setErroFoto(null);

    try {
      const code = await decodeBarcodeFromFile(file, containerId);
      if (code) {
        emitirLeituraSucesso(code);
      } else {
        playBeep('error');
        setErroFoto(
          'Não foi possível identificar o código de barras nesta foto. Tente fotografar mais de perto com boa iluminação.'
        );
      }
    } catch {
      playBeep('error');
      setErroFoto('Falha ao processar a imagem da câmera. Tente novamente.');
    } finally {
      setProcessandoFoto(false);
    }
  };

  const abrirVersaoHttps = () => {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname || '192.168.1.11';
      window.location.href = `https://${host}:3443`;
    }
  };

  const abrirInstalacaoCertificado = () => {
    if (typeof window !== 'undefined') {
      window.location.href = '/certificado';
    }
  };

  return (
    <View style={styles.container}>
      {/* Input nativo oculto para captura direta da câmera (funciona em HTTP e HTTPS no iOS/Android) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Barra Superior */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.iconBtn} onPress={onFechar}>
          <X size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Leitor de Código de Barras</Text>
        {torchSupported ? (
          <TouchableOpacity
            style={[styles.iconBtn, torchOn && styles.iconBtnActive]}
            onPress={toggleTorch}
          >
            <Flashlight size={22} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      {/* Corpo Principal */}
      <View style={styles.scannerWrapper}>
        {modoHttpFallback || cameraError ? (
          <View style={styles.errorBox}>
            <AlertCircle
              size={40}
              color={cameraError ? '#FF5630' : '#0052cc'}
              style={{ marginBottom: 10 }}
            />
            <Text style={styles.errorTitulo}>
              {cameraError
                ? 'Não foi possível abrir o vídeo da câmera'
                : 'Leitor via Câmera (Modo HTTP)'}
            </Text>
            <Text style={styles.errorTexto}>
              {cameraError
                ? `${cameraError}\n\nVocê pode ler o código tirando uma foto ou ativar o modo HTTPS.`
                : 'O navegador no celular exige HTTPS para vídeo contínuo. Use a câmera por foto agora ou abra em HTTPS para leitura contínua.'}
            </Text>

            {erroFoto && (
              <View style={styles.erroFotoBox}>
                <Text style={styles.erroFotoTexto}>{erroFoto}</Text>
              </View>
            )}

            <TouchableOpacity
              style={styles.btnFoto}
              onPress={abrirCameraPorFoto}
              disabled={processandoFoto}
            >
              {processandoFoto ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Camera size={18} color="#FFFFFF" />
                  <Text style={styles.btnFotoTexto}>Tirar Foto do Código de Barras</Text>
                </>
              )}
            </TouchableOpacity>

            {!isHttpsOrLocalhost && (
              <TouchableOpacity style={styles.btnHttps} onPress={abrirVersaoHttps}>
                <ShieldCheck size={18} color="#FFFFFF" />
                <Text style={styles.btnHttpsTexto}>Ativar Câmera Ao Vivo (HTTPS)</Text>
              </TouchableOpacity>
            )}

            {!isHttpsOrLocalhost && (
              <TouchableOpacity
                style={[styles.btnFecharErro, { marginBottom: 10 }]}
                onPress={abrirInstalacaoCertificado}
              >
                <Text style={styles.btnFecharErroTexto}>
                  Instalar Certificado no iPhone (Sem Aviso)
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.btnFecharErro} onPress={onFechar}>
              <Text style={styles.btnFecharErroTexto}>Digitar Código Manualmente</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <div
            id={containerId}
            style={{
              width: '100%',
              maxWidth: '480px',
              borderRadius: '12px',
              overflow: 'hidden',
              backgroundColor: '#000000',
            }}
          />
        )}
      </View>

      {/* Instruções Inferiores + Botão rápido de foto */}
      <View style={styles.bottomBar}>
        {!modoHttpFallback && !cameraError && (
          <TouchableOpacity
            style={styles.btnFotoInline}
            onPress={abrirCameraPorFoto}
            disabled={processandoFoto}
          >
            {processandoFoto ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Camera size={16} color="#FFFFFF" />
                <Text style={styles.btnFotoInlineTexto}>Ler por Foto</Text>
              </>
            )}
          </TouchableOpacity>
        )}
        <Text style={styles.bottomInstruction}>
          Posicione a linha do código de barras dentro da área do visor
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  topBar: {
    height: 60,
    backgroundColor: '#0747A6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    zIndex: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  topTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  scannerWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#000000',
  },
  errorBox: {
    backgroundColor: '#FFFFFF',
    padding: 22,
    borderRadius: 12,
    alignItems: 'center',
    width: '100%',
    maxWidth: 380,
    marginHorizontal: 16,
  },
  errorTitulo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorTexto: {
    fontSize: 13,
    color: '#5E6C84',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
  },
  erroFotoBox: {
    backgroundColor: '#FFEBE6',
    borderRadius: 6,
    padding: 10,
    marginBottom: 12,
    width: '100%',
  },
  erroFotoTexto: {
    color: '#BF2600',
    fontSize: 12,
    textAlign: 'center',
  },
  btnFoto: {
    backgroundColor: '#00875A',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  btnFotoTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  btnHttps: {
    backgroundColor: '#0052cc',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  btnHttpsTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  dicaHttps: {
    fontSize: 11,
    color: '#6B778C',
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 15,
  },
  btnFecharErro: {
    borderWidth: 1,
    borderColor: '#DFE1E6',
    backgroundColor: '#F4F5F7',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
  },
  btnFecharErroTexto: {
    color: '#42526E',
    fontWeight: '600',
    fontSize: 14,
  },
  bottomBar: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    backgroundColor: '#000000',
    alignItems: 'center',
    gap: 10,
  },
  btnFotoInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  btnFotoInlineTexto: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  bottomInstruction: {
    color: '#FFFFFF',
    fontSize: 13,
    textAlign: 'center',
  },
});
