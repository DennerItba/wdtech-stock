import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { X, Flashlight, RotateCcw } from 'lucide-react-native';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

export const BarcodeScannerModal: React.FC<Props> = ({
  onCodeScanned,
  onFechar,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [torch, setTorch] = useState(false);

  useEffect(() => {
    if (!permission?.granted) {
      requestPermission();
    }
  }, [permission]);

  const handleBarcodeScanned = ({ data }: { type: string; data: string }) => {
    if (scanned) return;
    setScanned(true);
    onCodeScanned(data);
    onFechar();
  };

  if (!permission) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.permissionText}>Carregando câmera...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Permissão da Câmera</Text>
        <Text style={styles.permissionText}>
          O aplicativo precisa de permissão para utilizar a câmera como leitor de código de barras.
        </Text>
        <TouchableOpacity style={styles.btnPermissao} onPress={requestPermission}>
          <Text style={styles.btnPermissaoTexto}>Permitir Acesso à Câmera</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnVoltar} onPress={onFechar}>
          <Text style={styles.btnVoltarTexto}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFillObject}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{
          barcodeTypes: [
            'ean13',
            'ean8',
            'upc_a',
            'upc_e',
            'code128',
            'code39',
            'qr',
            'itf14',
            'codabar',
          ],
        }}
        onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
      />

      {/* Overlay com visor central */}
      <View style={styles.overlay}>
        <View style={styles.topControls}>
          <TouchableOpacity style={styles.iconBtn} onPress={onFechar}>
            <X size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconBtn, torch && styles.iconBtnActive]}
            onPress={() => setTorch(!torch)}
          >
            <Flashlight size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.scanTarget}>
          <View style={styles.targetCornerTL} />
          <View style={styles.targetCornerTR} />
          <View style={styles.targetCornerBL} />
          <View style={styles.targetCornerBR} />
          <View style={styles.laserLine} />
        </View>

        <View style={styles.bottomInstruction}>
          <Text style={styles.instructionText}>
            Aponte para o código de barras ou QR Code do produto
          </Text>
          {scanned && (
            <TouchableOpacity
              style={styles.btnScanNovamente}
              onPress={() => setScanned(false)}
            >
              <RotateCcw size={18} color="#FFFFFF" />
              <Text style={styles.btnScanNovamenteTexto}>Escanear Novamente</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: '#172B4D',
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
    color: '#DEEBFF',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  btnPermissao: {
    backgroundColor: '#0052cc',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    marginBottom: 12,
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
    color: '#DEEBFF',
    fontSize: 14,
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 40,
  },
  topControls: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBtnActive: {
    backgroundColor: '#0052cc',
  },
  scanTarget: {
    width: 280,
    height: 180,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  targetCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 30,
    height: 30,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#0052cc',
  },
  targetCornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 30,
    height: 30,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#0052cc',
  },
  targetCornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 30,
    height: 30,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderColor: '#0052cc',
  },
  targetCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderColor: '#0052cc',
  },
  laserLine: {
    width: '90%',
    height: 2,
    backgroundColor: '#FF5630',
  },
  bottomInstruction: {
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
    alignItems: 'center',
  },
  instructionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  btnScanNovamente: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    backgroundColor: '#0052cc',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  btnScanNovamenteTexto: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
  },
});
