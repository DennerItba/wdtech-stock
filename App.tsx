import React, { useState, useEffect } from 'react';
import { StyleSheet, View, StatusBar, Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ServerConfig } from './src/types';
import { StorageService } from './src/services/storage';
import { ApiService } from './src/services/api';
import { ConfigScreen } from './src/screens/ConfigScreen';
import { ConsultaRapidaScreen } from './src/screens/ConsultaRapidaScreen';
import { UniversalBarcodeScanner } from './src/components/UniversalBarcodeScanner';

type TelaAtual = 'CONSULTA' | 'CONFIG';

export default function App() {
  const [tela, setTela] = useState<TelaAtual>('CONFIG');
  const [config, setConfig] = useState<ServerConfig>({
    servidorIp: '',
    nomeBanco: 'ansg',
    porta: '',
    empresaId: '',
    empresaNome: '',
  });

  // Scanner de Câmera
  const [scannerAberto, setScannerAberto] = useState(false);
  const [onScanCallback, setOnScanCallback] = useState<((code: string) => void) | null>(null);

  useEffect(() => {
    carregarInicial();
  }, []);

  const carregarInicial = async () => {
    const cfg = await StorageService.obterConfig();
    setConfig(cfg);
    if (!cfg.servidorIp || !cfg.empresaId) {
      setTela('CONFIG');
      return;
    }
    setTela('CONSULTA');
    try {
      const status = await ApiService.testarConexao(cfg.servidorIp, cfg.nomeBanco);
      if (status.sucesso && status.empresas && status.empresas.length > 0) {
        const empresaAtual =
          status.empresas.find((e) => e.id === cfg.empresaId) || status.empresas[0];
        const cfgAtualizada: ServerConfig = {
          ...cfg,
          empresaId: empresaAtual.id,
          empresaNome: empresaAtual.nome,
        };
        setConfig(cfgAtualizada);
        await StorageService.salvarConfig(cfgAtualizada);
      }
    } catch (err) {
      console.warn('Não foi possível atualizar empresa automaticamente:', err);
    }
  };

  const abrirScannerCamera = (callback: (code: string) => void) => {
    setOnScanCallback(() => callback);
    setScannerAberto(true);
  };

  return (
    <SafeAreaProvider>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#0747A6" />

        {tela === 'CONSULTA' && (
          <ConsultaRapidaScreen
            config={config}
            onAbrirConfig={() => setTela('CONFIG')}
            onAbrirCamera={abrirScannerCamera}
          />
        )}

        {tela === 'CONFIG' && (
          <ConfigScreen
            onVoltar={() => setTela('CONSULTA')}
            onSalvo={async () => {
              const cfg = await StorageService.obterConfig();
              setConfig(cfg);
              setTela('CONSULTA');
            }}
          />
        )}

        {/* Modal de Scanner de Código de Barras Universal (iOS Safari, Android e Nativo) */}
        <Modal
          visible={scannerAberto}
          animationType="fade"
          onRequestClose={() => setScannerAberto(false)}
        >
          <UniversalBarcodeScanner
            onCodeScanned={(code) => {
              if (onScanCallback) onScanCallback(code);
            }}
            onFechar={() => setScannerAberto(false)}
          />
        </Modal>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0747A6',
  },
});
