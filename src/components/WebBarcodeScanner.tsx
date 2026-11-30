import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { X, Camera, Image as ImageIcon, AlertCircle } from 'lucide-react-native';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

export const WebBarcodeScanner: React.FC<Props> = ({ onCodeScanned, onFechar }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [usaCapturaFoto, setUsaCapturaFoto] = useState(false);
  const codeReaderRef = useRef<any>(null);

  useEffect(() => {
    let ativo = true;

    async function verificarEIniciarCamera() {
      // No Safari do iOS e no Chrome, navigator.mediaDevices é desabilitado por segurança se não for HTTPS ou localhost
      const hasMediaDevices =
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function';

      if (!hasMediaDevices) {
        // Fallback inteligente para iOS Safari via HTTP: captura de imagem instantânea pela câmera do iPhone
        setUsaCapturaFoto(true);
        setErro(
          'O Safari no iOS bloqueia o streaming contínuo de vídeo quando acessado por IP (HTTP sem SSL). Use o botão abaixo para fotografar o código ou execute via HTTPS / Expo Go.'
        );
        return;
      }

      try {
        setCarregando(true);
        setErro(null);

        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const codeReader = new BrowserMultiFormatReader();
        codeReaderRef.current = codeReader;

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

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          videoRef.current.play();

          codeReader.decodeFromVideoElement(videoRef.current, (result: any) => {
            if (result && ativo) {
              const text = result.getText();
              if (text) {
                onCodeScanned(text);
                onFechar();
              }
            }
          });
          setCarregando(false);
        }
      } catch (err: any) {
        console.error('Erro ao acessar getUserMedia:', err);
        if (ativo) {
          setUsaCapturaFoto(true);
          setErro(
            'Não foi possível abrir a câmera em modo contínuo. Você pode capturar uma foto do código de barras diretamente pela câmera do aparelho:'
          );
          setCarregando(false);
        }
      }
    }

    verificarEIniciarCamera();

    return () => {
      ativo = false;
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Processar foto capturada (funciona 100% no iOS Safari via HTTP!)
  const handleProcessarFoto = async (event: any) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setCarregando(true);
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      const codeReader = new BrowserMultiFormatReader();

      const imageUrl = URL.createObjectURL(file);
      const img = new Image();
      img.src = imageUrl;
      img.onload = async () => {
        try {
          const result = await codeReader.decodeFromImageElement(img);
          if (result) {
            onCodeScanned(result.getText());
            onFechar();
          }
        } catch {
          alert('Não foi possível identificar o código de barras na foto. Tente aproximar mais e focar.');
        } finally {
          URL.revokeObjectURL(imageUrl);
          setCarregando(false);
        }
      };
    } catch (e: any) {
      alert('Erro ao processar imagem: ' + e.message);
      setCarregando(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Topo */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.closeBtn} onPress={onFechar}>
          <X size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Leitor de Código de Barras</Text>
        <View style={{ width: 40 }} />
      </View>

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
              autoPlay
              muted
              playsInline
            />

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
            <Text style={styles.fallbackTitle}>Captura Rápida de Código</Text>
            <Text style={styles.fallbackTexto}>
              O Safari do iPhone exige HTTPS para streaming contínuo. Você pode acionar a câmera do iPhone diretamente com o botão abaixo para ler o código:
            </Text>

            {/* Input nativo HTML5 com capture="environment" - Abre a câmera do iPhone nativamente */}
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
              <Text style={styles.btnTirarFotoTexto}>Abrir Câmera do iPhone</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.btnVoltar} onPress={onFechar}>
              <Text style={styles.btnVoltarTexto}>Digitar Código Manualmente</Text>
            </TouchableOpacity>
          </View>
        )}

        {carregando && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.loadingText}>Processando código de barras...</Text>
          </View>
        )}
      </View>

      <View style={styles.bottomBar}>
        <Text style={styles.bottomInstruction}>
          {usaCapturaFoto
            ? 'Toque no botão para abrir a câmera e capturar o código'
            : 'Aponte para o código de barras ou EAN do produto'}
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
