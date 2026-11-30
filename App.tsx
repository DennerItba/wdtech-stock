import React, { useState, useEffect } from 'react';
import { StyleSheet, View, StatusBar, Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UserSession, ServerConfig } from './src/types';
import { StorageService } from './src/services/storage';
import { LoginScreen } from './src/screens/LoginScreen';
import { ConfigScreen } from './src/screens/ConfigScreen';
import { MainMenuScreen } from './src/screens/MainMenuScreen';
import { ConsultaRapidaScreen } from './src/screens/ConsultaRapidaScreen';
import { BarcodeScannerModal } from './src/components/BarcodeScannerModal';

type TelaAtual = 'LOGIN' | 'CONFIG' | 'MENU' | 'CONSULTA';

export default function App() {
  const [tela, setTela] = useState<TelaAtual>('LOGIN');
  const [user, setUser] = useState<UserSession | null>(null);
  const [config, setConfig] = useState<ServerConfig>({
    servidorIp: 'localhost',
    nomeBanco: 'ansg',
    porta: '5432',
    empresaId: '1',
    empresaNome: '01 - MATRIZ WDTECH',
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

    const savedUser = await StorageService.obterUsuario();
    if (savedUser && savedUser.token) {
      setUser(savedUser);
      setTela('MENU');
    }
  };

  const handleLoginSucesso = (usuarioLogado: UserSession) => {
    setUser(usuarioLogado);
    setTela('MENU');
  };

  const handleLogout = async () => {
    await StorageService.limparUsuario();
    setUser(null);
    setTela('LOGIN');
  };

  const abrirScannerCamera = (callback: (code: string) => void) => {
    setOnScanCallback(() => callback);
    setScannerAberto(true);
  };

  return (
    <SafeAreaProvider>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#0747A6" />

        {tela === 'LOGIN' && (
          <LoginScreen
            onLoginSucesso={handleLoginSucesso}
            onAbrirConfig={() => setTela('CONFIG')}
          />
        )}

        {tela === 'CONFIG' && (
          <ConfigScreen
            onVoltar={() => setTela(user ? 'MENU' : 'LOGIN')}
            onSalvo={async () => {
              const cfg = await StorageService.obterConfig();
              setConfig(cfg);
            }}
          />
        )}

        {tela === 'MENU' && user && (
          <MainMenuScreen
            user={user}
            config={config}
            onAbrirConsulta={() => setTela('CONSULTA')}
            onLogout={handleLogout}
          />
        )}

        {tela === 'CONSULTA' && user && (
          <ConsultaRapidaScreen
            user={user}
            onVoltar={() => setTela('MENU')}
            onAbrirCamera={abrirScannerCamera}
          />
        )}

        {/* Modal de Scanner de Código de Barras */}
        <Modal
          visible={scannerAberto}
          animationType="fade"
          onRequestClose={() => setScannerAberto(false)}
        >
          <BarcodeScannerModal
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
