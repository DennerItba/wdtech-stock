import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { StorageService } from '../services/storage';
import { UserSession } from '../types';
import { Settings, LogIn, CheckSquare, Square, Box } from 'lucide-react-native';

interface Props {
  onLoginSucesso: (user: UserSession) => void;
  onAbrirConfig: () => void;
}

export const LoginScreen: React.FC<Props> = ({ onLoginSucesso, onAbrirConfig }) => {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [lembrar, setLembrar] = useState(true);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    carregarUsuarioSalvo();
  }, []);

  const carregarUsuarioSalvo = async () => {
    const salvo = await StorageService.obterUsuario();
    if (salvo) {
      setUsuario(salvo.usuario);
      setLembrar(salvo.lembrar);
    }
  };

  const fazerLogin = async () => {
    if (!usuario.trim()) {
      Alert.alert('Atenção', 'Informe o usuário.');
      return;
    }
    if (!senha.trim()) {
      Alert.alert('Atenção', 'Informe a senha.');
      return;
    }

    setCarregando(true);
    // Simula validação de credencial (ou autenticação via backend DataSnap/REST)
    setTimeout(async () => {
      setCarregando(false);
      const user: UserSession = {
        usuario: usuario.trim().toUpperCase(),
        nome: usuario.trim().toUpperCase(),
        lembrar,
        token: 'token_sessao_ativa',
      };
      if (lembrar) {
        await StorageService.salvarUsuario(user);
      } else {
        await StorageService.limparUsuario();
      }
      onLoginSucesso(user);
    }, 700);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <View style={styles.topPattern}>
        <View style={styles.logoContainer}>
          <View style={styles.logoBadge}>
            <Box size={42} color="#FFFFFF" />
          </View>
          <Text style={styles.appName}>NEREUS ESTOQUE</Text>
          <Text style={styles.appSubtitle}>Controle & Auditoria de Materiais</Text>
        </View>
      </View>

      <View style={styles.formCard}>
        <Text style={styles.label}>Usuário</Text>
        <TextInput
          style={styles.input}
          value={usuario}
          onChangeText={setUsuario}
          placeholder="Digite seu usuário"
          placeholderTextColor="#999"
          autoCapitalize="characters"
        />

        <Text style={styles.label}>Senha</Text>
        <TextInput
          style={styles.input}
          value={senha}
          onChangeText={setSenha}
          placeholder="Digite sua senha"
          placeholderTextColor="#999"
          secureTextEntry
        />

        <TouchableOpacity
          style={styles.chkContainer}
          onPress={() => setLembrar(!lembrar)}
        >
          {lembrar ? (
            <CheckSquare size={20} color="#0052cc" />
          ) : (
            <Square size={20} color="#6B778C" />
          )}
          <Text style={styles.chkTexto}>Lembrar meu Usuário e Senha</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btnEntrar, carregando && styles.btnDesabilitado]}
          onPress={fazerLogin}
          disabled={carregando}
        >
          {carregando ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <LogIn size={20} color="#FFFFFF" />
              <Text style={styles.btnEntrarTexto}>Entrar</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.linkConfig} onPress={onAbrirConfig}>
          <Settings size={18} color="#0747A6" />
          <Text style={styles.linkConfigTexto}>Configurar informações de acesso</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.versionTexto}>Versão 2.0 Multiplataforma (iOS • Android • PWA)</Text>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0747A6',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  topPattern: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoContainer: {
    alignItems: 'center',
  },
  logoBadge: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: '#0052cc',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  appName: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: 'bold',
    letterSpacing: 1.2,
  },
  appSubtitle: {
    color: '#DEEBFF',
    fontSize: 13,
    marginTop: 4,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#172B4D',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#172B4D',
    backgroundColor: '#FAFBFC',
    marginBottom: 14,
  },
  chkContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 20,
  },
  chkTexto: {
    color: '#42526E',
    fontSize: 13,
  },
  btnEntrar: {
    backgroundColor: '#0052cc',
    borderRadius: 6,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  btnDesabilitado: {
    opacity: 0.6,
  },
  btnEntrarTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
  linkConfig: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
    paddingVertical: 6,
  },
  linkConfigTexto: {
    color: '#0747A6',
    fontSize: 13,
    fontWeight: '600',
  },
  versionTexto: {
    color: '#DEEBFF',
    textAlign: 'center',
    fontSize: 12,
    marginTop: 24,
  },
});
