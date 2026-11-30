import React from 'react';
import { Platform } from 'react-native';
import { WebBarcodeScanner } from './WebBarcodeScanner';
import { BarcodeScannerModal as NativeBarcodeScanner } from './BarcodeScannerModal';

interface Props {
  onCodeScanned: (code: string) => void;
  onFechar: () => void;
}

export const UniversalBarcodeScanner: React.FC<Props> = (props) => {
  // Se estiver rodando no Safari/Navegador (iOS Web / PWA), usa o scanner direto sem travar
  if (Platform.OS === 'web') {
    return <WebBarcodeScanner {...props} />;
  }

  // Se estiver no Expo Go nativo ou compilado como app nativo
  return <NativeBarcodeScanner {...props} />;
};
