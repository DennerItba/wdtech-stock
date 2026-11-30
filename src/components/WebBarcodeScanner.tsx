import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { X, Camera, RefreshCw } from 'lucide-react-native';
import {
  BrowserMultiFormatReader,
  BarcodeFormat,
  DecodeHintType,
  RGBLuminanceSource,
  BinaryBitmap,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

export const WebBarcodeScanner: React.FC<Props> = ({ onCodeScanned, onFechar }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Posicione o código de barras no centro...');
  const [usaCapturaFoto, setUsaCapturaFoto] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Instância do leitor com hints otimizados para códigos de produtos (EAN13, EAN8, CODE128, etc)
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

  const zxingReader = new MultiFormatReader();
  zxingReader.setHints(hints);

  // Decodifica buffer RGBA aplicando rotações e binarização
  const decodificarRgba = (
    data: Uint8ClampedArray,
    width: number,
    height: number
  ): string | null => {
    try {
      const lumSource = new RGBLuminanceSource(data, width, height);
      const binarizer = new HybridBinarizer(lumSource);
      const bitmap = new BinaryBitmap(binarizer);
      const result = zxingReader.decodeWithState(bitmap);
      if (result) return result.getText();
    } catch {
      // Tentar rotacionar 90 graus caso o celular esteja segurado na vertical
      try {
        const lumSource = new RGBLuminanceSource(data, width, height);
        if (lumSource.isRotateSupported()) {
          const rotSource = lumSource.rotateCounterClockwise();
          const binarizer = new HybridBinarizer(rotSource);
          const bitmap = new BinaryBitmap(binarizer);
          const result = zxingReader.decodeWithState(bitmap);
          if (result) return result.getText();
        }
      } catch {
        // Não detectado nesta passagem
      }
    }
    return null;
  };

  useEffect(() => {
    let ativo = true;

    async function iniciarCamera() {
      const hasMediaDevices =
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function';

      if (!hasMediaDevices) {
        // Fallback para quando o navegador bloquear acesso direto à câmera (ex: iOS HTTP)
        setUsaCapturaFoto(true);
        setStatusMsg('Clique no botão para fotografar o código de barras');
        return;
      }

      try {
        setCarregando(true);
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!ativo) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          await videoRef.current.play();

          // Canvas auxiliar para captura de frames contínuos
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });

          let scanning = true;

          const scanLoop = () => {
            if (!scanning || !ativo || !videoRef.current) return;

            const video = videoRef.current;
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = decodificarRgba(imgData.data, canvas.width, canvas.height);

                if (code) {
                  scanning = false;
                  onCodeScanned(code);
                  onFechar();
                  return;
                }
              }
            }

            animationFrameRef.current = requestAnimationFrame(scanLoop);
          };

          scanLoop();
          setCarregando(false);
        }
      } catch (err: any) {
        console.warn('Câmera contínua não inicializou, ativando modo foto:', err);
        if (ativo) {
          setUsaCapturaFoto(true);
          setCarregando(false);
        }
      }
    }

    iniciarCamera();

    return () => {
      ativo = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Processar foto capturada pela câmera nativa
  const handleProcessarFoto = (event: any) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setCarregando(true);
    setStatusMsg('Lendo código de barras da imagem...');

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        try {
          // Criar canvas em escala otimizada para decodificação
          const canvas = document.createElement('canvas');
          // Limitar tamanho para evitar travamento em câmeras de 48MP
          const maxDim = 1600;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = w;
          canvas.height = h;

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) throw new Error('Não foi possível obter contexto 2D');

          ctx.drawImage(img, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);

          // 1ª Tentativa: Imagem inteira
          let code = decodificarRgba(imgData.data, w, h);

          // 2ª Tentativa: Recorte central (onde o usuário geralmente foca o código)
          if (!code) {
            const cropW = Math.round(w * 0.7);
            const cropH = Math.round(h * 0.5);
            const cropX = Math.round((w - cropW) / 2);
            const cropY = Math.round((h - cropH) / 2);

            const cropCanvas = document.createElement('canvas');
            cropCanvas.width = cropW;
            cropCanvas.height = cropH;
            const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
            if (cropCtx) {
              cropCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
              const cropData = cropCtx.getImageData(0, 0, cropW, cropH);
              code = decodificarRgba(cropData.data, cropW, cropH);
            }
          }

          if (code) {
            onCodeScanned(code);
            onFechar();
          } else {
            alert('Não foi possível identificar o código de barras. Tente aproximar mais e manter a iluminação boa.');
          }
        } catch (err: any) {
          alert('Erro na leitura: ' + err.message);
        } finally {
          setCarregando(false);
          setStatusMsg('Posicione o código de barras no centro...');
        }
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  return (
    <View style={styles.container}>
      {/* Topo / Barra de Ferramentas */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.closeBtn} onPress={onFechar}>
          <X size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Leitor de Código de Barras</Text>
        <View style={{ width: 32 }} />
      </View>

      {/* Área da Câmera */}
      <View style={styles.cameraWrapper}>
        {!usaCapturaFoto ? (
          <>
            <video
              ref={videoRef as any}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
              playsInline
              muted
            />

            {/* Mira com cantos azuis e linha vermelha */}
            <View style={styles.scanTarget}>
              <View style={styles.targetCornerTL} />
              <View style={styles.targetCornerTR} />
              <View style={styles.targetCornerBL} />
              <View style={styles.targetCornerBR} />
              <View style={styles.laserLine} />
            </View>
          </>
        ) : (
          <View style={styles.fallbackBox}>
            <Camera size={56} color="#0052cc" style={{ marginBottom: 16 }} />
            <Text style={styles.fallbackTitle}>Capturar Código de Barras</Text>
            <Text style={styles.fallbackTexto}>
              Toque no botão abaixo para abrir a câmera, fotografe o código de barras e o sistema fará a leitura instantaneamente.
            </Text>

            {/* Input nativo HTML5 que abre a câmera traseira do celular */}
            <input
              ref={fileInputRef as any}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={handleProcessarFoto}
            />

            <TouchableOpacity
              style={styles.btnTirarFoto}
              onPress={() => fileInputRef.current?.click()}
            >
              <Camera size={22} color="#FFFFFF" />
              <Text style={styles.btnTirarFotoTexto}>Fotografar Código com a Câmera</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.btnVoltar} onPress={onFechar}>
              <Text style={styles.btnVoltarTexto}>Digitar Código Manualmente</Text>
            </TouchableOpacity>
          </View>
        )}

        {carregando && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.loadingText}>{statusMsg}</Text>
          </View>
        )}
      </View>

      <View style={styles.bottomBar}>
        <Text style={styles.bottomInstruction}>{statusMsg}</Text>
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
  closeBtn: {
    padding: 6,
  },
  topTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cameraWrapper: {
    flex: 1,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  scanTarget: {
    width: 280,
    height: 180,
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'none',
  },
  targetCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 32,
    height: 32,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#0052cc',
  },
  targetCornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 32,
    height: 32,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#0052cc',
  },
  targetCornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 32,
    height: 32,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#0052cc',
  },
  targetCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: '#0052cc',
  },
  laserLine: {
    width: '90%',
    height: 2,
    backgroundColor: '#FF5630',
  },
  fallbackBox: {
    padding: 24,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginHorizontal: 20,
    elevation: 6,
  },
  fallbackTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 8,
  },
  fallbackTexto: {
    fontSize: 13,
    color: '#5E6C84',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  btnTirarFoto: {
    backgroundColor: '#0052cc',
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  btnTirarFotoTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
  btnVoltar: {
    paddingVertical: 10,
  },
  btnVoltarTexto: {
    color: '#0747A6',
    fontSize: 13,
    fontWeight: '600',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  bottomBar: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    backgroundColor: '#000000',
    alignItems: 'center',
  },
  bottomInstruction: {
    color: '#FFFFFF',
    fontSize: 13,
    textAlign: 'center',
  },
});
