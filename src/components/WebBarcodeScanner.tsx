import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { X, Flashlight, AlertCircle } from 'lucide-react-native';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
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

export const WebBarcodeScanner: React.FC<Props> = ({ onCodeScanned, onFechar }) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const containerId = 'barcode-scanner-region';

  useEffect(() => {
    let ativo = true;

    // Aguarda montagem do DOM
    const timer = setTimeout(() => {
      try {
        const html5QrCode = new Html5Qrcode(containerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        html5QrCode
          .start(
            { facingMode: 'environment' }, // Câmera traseira em iOS e Android
            {
              fps: 15,
              qrbox: { width: 280, height: 140 }, // Retângulo horizontal ideal para código de barras EAN
              aspectRatio: 1.777778,
            },
            (decodedText) => {
              if (lastScannedRef.current === decodedText) return;
              lastScannedRef.current = decodedText;

              // Som de bip agudo de PDV
              playBeep('success');

              // Vibração tátil (Android)
              if (typeof navigator !== 'undefined' && (navigator as any).vibrate) {
                (navigator as any).vibrate(100);
              }

              onCodeScanned(decodedText);
              html5QrCode.stop().catch(() => {});
              onFechar();
            },
            () => {
              // Frame sem código ignorado normalmente
            }
          )
          .then(() => {
            if (!ativo) return;
            try {
              const capabilities = html5QrCode.getRunningTrackCameraCapabilities();
              const torchFeature = capabilities.torchFeature();
              setTorchSupported(torchFeature.isSupported());
            } catch {
              setTorchSupported(false);
            }
          })
          .catch((err) => {
            if (!ativo) return;
            console.warn('Erro ao abrir câmera contínua:', err);
            const msg =
              err instanceof Error
                ? err.message
                : typeof err === 'string'
                ? err
                : 'Não foi possível acessar a câmera.';
            setCameraError(msg);
          });
      } catch (err: any) {
        if (ativo) {
          setCameraError(err.message || 'Erro ao inicializar scanner');
        }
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
  }, [onCodeScanned, onFechar]);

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

  return (
    <View style={styles.container}>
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

      {/* Visor da Câmera com Html5Qrcode */}
      <View style={styles.scannerWrapper}>
        {cameraError ? (
          <View style={styles.errorBox}>
            <AlertCircle size={40} color="#FF5630" style={{ marginBottom: 12 }} />
            <Text style={styles.errorTitulo}>Não foi possível abrir a câmera</Text>
            <Text style={styles.errorTexto}>{cameraError}</Text>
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

      {/* Instruções Inferiores */}
      <View style={styles.bottomBar}>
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
    padding: 24,
    borderRadius: 12,
    alignItems: 'center',
    maxWidth: 380,
    marginHorizontal: 16,
  },
  errorTitulo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#BF2600',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorTexto: {
    fontSize: 13,
    color: '#5E6C84',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  btnFecharErro: {
    backgroundColor: '#0052cc',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 6,
  },
  btnFecharErroTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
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
