# Nereus Estoque - App Multiplataforma (iOS, Android, PWA)

Projeto recriado a partir da engenharia reversa do APK original `NereusEstoque (1).apk`.

---

## 📱 Tecnologias Utilizadas
- **React Native / Expo SDK 58**: Padrão moderno da indústria para compilação unificada.
- **Suporte Multiplataforma**:
  - **Android**: APK / AAB instalável em smartphones e coletores de dados (Zebra, Honeywell, Datalogic, etc.).
  - **iOS**: Aplicativo nativo para iPhone / iPad.
  - **PWA (Web)**: Roda diretamente em navegadores desktop ou mobile com suporte a câmera e funcionamento offline.
- **Expo Camera / BarcodeScanner**: Leitura de códigos EAN-13, EAN-8, Code128, Code39, QR Code, etc.
- **AsyncStorage**: Persistência de configurações de IP/porta, usuário logado e fila offline de auditoria.

---

## 📂 Telas e Recursos Implementados

1. **Configuração de Servidor (`ConfigScreen`)**:
   - Configuração de IP do servidor, Porta (padrão 8888) e seleção da Empresa / Filial.
   - Teste de conexão dinâmico.
2. **Login (`LoginScreen`)**:
   - Campos de Usuário e Senha com opção "Lembrar meu Usuário e Senha".
   - Acesso direto às configurações de rede.
3. **Menu Principal (`MainMenuScreen`)**:
   - Identificação do operador logado e filial ativa.
   - Módulo de Consulta Rápida de Estoque.
   - Ação de logout seguro.
4. **Consulta Rápida & Auditoria de Estoque (`ConsultaRapidaScreen`)**:
   - Entrada manual ou bipagem via câmera integrada.
   - Apresentação completa dos dados do produto:
     - **Descrição**
     - **Código Auxiliar**
     - **Código de Referência**
     - **Código EAN**
     - **Quantidade Atual**
     - **Localização Física (Rua, Módulo, Nível, Vão)**
   - **Modal de Auditoria**: Envio de contagens físicas para conciliação de estoque.

---

## 🚀 Como Executar

Acesse a pasta do projeto:
```bash
cd nereus-estoque-app
```

### 1. Executar como PWA / Web no Navegador:
```bash
npx expo start --web
```

### 2. Executar no Android (Celular físico ou Emulador):
```bash
npx expo start --android
```

### 3. Executar no iOS:
```bash
npx expo start --ios
```

### 4. Gerar Build de Produção (APK ou PWA):
- **PWA (dist pronto para hospedar)**:
  ```bash
  npx expo export --platform web
  ```
  Os arquivos estáticos ficam em `nereus-estoque-app/dist`.
- **APK para Android (via EAS Build)**:
  ```bash
  npx eas-cli build -p android --profile preview
  ```
