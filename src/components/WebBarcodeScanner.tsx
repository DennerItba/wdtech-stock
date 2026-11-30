import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { X, RotateCcw } from 'lucide-react-native';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

export const WebBarcodeScanner: React.FC<Props> = ({ onCodeScanned, onFechar }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const codeReaderRef = useRef<any>(null);

  useEffect(() => {
    let ativo = true;

    async function iniciarCamera() {
      try {
        setCarregando(true);
        setErro(null);

        // Import dinâmico do ZXing Browser
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const codeReader = new BrowserMultiFormatReader();
        codeReaderRef.current = codeReader;

        if (!videoRef.current) return;

        // Constraints específicos para Safari iOS (playsInline, facingMode environment)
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
          videoRef.current.setAttribute('playsinline', 'true'); // OBRIGATÓRIO PARA O SAFARI NO IOS
          videoRef.current.play();

          codeReader.decodeFromVideoElement(videoRef.current, (result, err) => {
            if (result && ativo) {
              const text = result.getText();
              if (text) {
                // Notifica e encerra
                onCodeScanned(text);
                onFechar();
              }
            }
          });
          setCarregando(false);
        }
      } catch (err: any) {
        console.error('Erro ao acessar câmera no Safari/iOS:', err);
        if (ativo) {
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            setErro('Permissão de acesso à câmera negada. No iOS, autorize o Safari em Ajustes > Safari > Câmera.');
          } else {
            setErro(`Não foi possível inicializar a câmera: ${err.message || 'Verifique as permissões do navegador.'}`);
          }
          setCarregando(false);
        }
      }
    }

    iniciarCamera();

    return () => {
      ativo = false;
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <View style={styles.container}>
      {/* Botão de Fechar no Topo */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.closeBtn} onPress={onFechar}>
          <X size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Leitor de Código de Barras</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.cameraWrapper}>
        {/* Elemento de Vídeo HTML Nativo compatível com iOS Safari */}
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

        {/* Mira Central */}
        <View style={styles.scanTarget}>
          <View style={styles.targetCornerTL} />
          <View style={styles.targetCornerTR} />
          <View style={styles.targetCornerBL} />
          <View style={styles.targetCornerBR} />
          <View style={styles.laserLine} />
        </View>

        {carregando && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#FFFFFF" />
            <Text style={styles.loadingText}>Iniciando câmera do iPhone...</Text>
          </View>
        )}

        {erro && (
          <View style={styles.errorOverlay}>
            <Text style={styles.errorTitle}>Acesso à Câmera</Text>
            <Text style={styles.errorText}>{erro}</Text>
            <TouchableOpacity style={styles.btnFecharErro} onPress={onFechar}>
              <Text style={styles.btnFecharErroTexto}>Voltar</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.bottomBar}>
        <Text style={styles.bottomInstruction}>
          Aponte para o código de barras ou EAN do produto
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
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  errorText: {
    color: '#FFAB00',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  btnFecharErro: {
    backgroundColor: '#0052cc',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 6,
  },
  btnFecharErroTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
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
