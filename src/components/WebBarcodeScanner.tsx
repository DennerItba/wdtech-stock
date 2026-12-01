import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import {
  X,
  Flashlight,
  AlertCircle,
  Camera,
  ShieldCheck,
  RefreshCw,
  ZoomIn,
  Focus,
} from 'lucide-react-native';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';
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
  Html5QrcodeSupportedFormats.ITF,
];

function createZxingReader(): MultiFormatReader {
  const hints = new Map<DecodeHintType, any>();
  // Foco exclusivo em códigos de barras 1D (EAN-13, EAN-8, CODE-128, UPC) sem interferência de QRCode
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.ITF,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

// Converte buffer RGBA (4 bytes/pixel) do canvas para luminância 1 byte/pixel esperada pelo RGBLuminanceSource
function rgbaToGrayscale1Byte(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const size = width * height;
  const gray = new Uint8ClampedArray(size);
  for (let i = 0, p = 0; i < size; i++, p += 4) {
    gray[i] = (rgba[p] + (rgba[p + 1] << 1) + rgba[p + 2]) >> 2;
  }
  return gray;
}

function boostContrastGray1Byte(gray: Uint8ClampedArray): Uint8ClampedArray {
  const boosted = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) {
    const val = (gray[i] - 128) * 1.7 + 128;
    boosted[i] = val < 0 ? 0 : val > 255 ? 255 : val;
  }
  return boosted;
}

function rotateGrayscale90(
  gray: Uint8ClampedArray,
  width: number,
  height: number
): { data: Uint8ClampedArray; width: number; height: number } {
  const rotated = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      rotated[x * height + (height - 1 - y)] = gray[rowOffset + x];
    }
  }
  return { data: rotated, width: height, height: width };
}

function tryDecodeGrayscale(
  reader: MultiFormatReader,
  gray: Uint8ClampedArray,
  width: number,
  height: number,
  tryRotate = true
): string | null {
  const lum = new RGBLuminanceSource(gray, width, height);

  // GlobalHistogramBinarizer é ideal e muito mais rápido/preciso para códigos 1D (EAN-13)
  try {
    const res = reader.decodeWithState(new BinaryBitmap(new GlobalHistogramBinarizer(lum)));
    if (res) return res.getText();
  } catch {}

  if (tryRotate) {
    try {
      const rot = rotateGrayscale90(gray, width, height);
      const rotLum = new RGBLuminanceSource(rot.data, rot.width, rot.height);
      const res = reader.decodeWithState(new BinaryBitmap(new GlobalHistogramBinarizer(rotLum)));
      if (res) return res.getText();
    } catch {}
  }

  return null;
}

function tryDecodeRgba(
  reader: MultiFormatReader,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tryRotate = true
): string | null {
  const gray = rgbaToGrayscale1Byte(rgba, width, height);
  return tryDecodeGrayscale(reader, gray, width, height, tryRotate);
}

async function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

async function decodeBarcodeFromFile(file: File, containerId: string): Promise<string | null> {
  const img = await loadImageFromFile(file);
  const reader = createZxingReader();
  const targetWidths = [1280, 800, 1600];

  for (const maxDim of targetWidths) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);

    const gray = rgbaToGrayscale1Byte(imageData.data, w, h);
    const zxingDirect = tryDecodeGrayscale(reader, gray, w, h, true);
    if (zxingDirect) return zxingDirect;

    const zxingBoost = tryDecodeGrayscale(
      reader,
      boostContrastGray1Byte(gray),
      w,
      h,
      true
    );
    if (zxingBoost) return zxingBoost;

    try {
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob((b) => res(b), 'image/jpeg', 0.92)
      );
      if (blob) {
        const resizedFile = new File([blob], 'scan.jpg', { type: 'image/jpeg' });
        const tempId = `${containerId}-file-temp`;
        let tempEl = document.getElementById(tempId);
        if (!tempEl) {
          tempEl = document.createElement('div');
          tempEl.id = tempId;
          tempEl.style.display = 'none';
          document.body.appendChild(tempEl);
        }
        try {
          const qr = new Html5Qrcode(tempId, {
            formatsToSupport: SUPPORTED_FORMATS,
            verbose: false,
          });
          const decoded = await qr.scanFile(resizedFile, false);
          try {
            qr.clear();
          } catch {}
          if (decoded) return decoded;
        } catch {
          // Próxima resolução
        } finally {
          tempEl.remove();
        }
      }
    } catch {
      // Continua
    }
  }

  return null;
}

export const WebBarcodeScanner: React.FC<Props> = ({ onCodeScanned, onFechar }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScannedRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const onCodeScannedRef = useRef(onCodeScanned);
  const onFecharRef = useRef(onFechar);
  onCodeScannedRef.current = onCodeScanned;
  onFecharRef.current = onFechar;

  const isHttpsOrLocalhost =
    typeof window !== 'undefined' &&
    (window.isSecureContext ||
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  const [modoHttpFallback, setModoHttpFallback] = useState(!hasMediaDevices || !isHttpsOrLocalhost);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [processandoFoto, setProcessandoFoto] = useState(false);
  const [erroFoto, setErroFoto] = useState<string | null>(null);

  // Controles avançados de lente, foco, zoom e lanterna
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoomNivel, setZoomNivel] = useState<number>(1);
  const [zoomLimits, setZoomLimits] = useState<{ min: number; max: number }>({ min: 1, max: 3 });
  const [backCameras, setBackCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraIdx, setCameraIdx] = useState<number>(0);
  const [resolucaoInfo, setResolucaoInfo] = useState<string>('');

  const containerId = 'barcode-scanner-region';

  const pararStreamAtual = () => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
  };

  const emitirLeituraSucesso = (decodedText: string) => {
    const cleanCode = decodedText.trim();
    if (!cleanCode || lastScannedRef.current === cleanCode) return;
    lastScannedRef.current = cleanCode;

    playBeep('success');
    if (typeof navigator !== 'undefined' && (navigator as any).vibrate) {
      (navigator as any).vibrate(100);
    }

    pararStreamAtual();
    onCodeScannedRef.current(cleanCode);
    onFecharRef.current();
  };

  const aplicarZoomNaTrack = async (track: MediaStreamTrack, targetZoom: number) => {
    try {
      const caps = (track.getCapabilities?.() || {}) as any;
      if (!caps.zoom) return false;
      const clamped = Math.min(caps.zoom.max, Math.max(caps.zoom.min, targetZoom));
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as any],
      });
      setZoomNivel(clamped);
      return true;
    } catch {
      return false;
    }
  };

  const aplicarFocoContinuo = async (track: MediaStreamTrack) => {
    try {
      const caps = (track.getCapabilities?.() || {}) as any;
      if (caps.focusMode && Array.isArray(caps.focusMode)) {
        if (caps.focusMode.includes('continuous')) {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as any],
          });
        }
      }
    } catch {
      // Alguns iOS Safari gerenciam foco automaticamente sem aceitar constraint manual
    }
  };

  const refocarAgora = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track) return;
    try {
      const caps = (track.getCapabilities?.() || {}) as any;
      if (caps.focusMode?.includes('single-shot')) {
        await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' } as any] });
        setTimeout(() => {
          aplicarFocoContinuo(track);
        }, 400);
      } else {
        await aplicarFocoContinuo(track);
      }
    } catch {}
  };

  useEffect(() => {
    if (!hasMediaDevices || !isHttpsOrLocalhost) {
      setModoHttpFallback(true);
      return;
    }

    let ativo = true;

    const iniciarCameraAltaDefinicao = async () => {
      pararStreamAtual();
      setCameraError(null);

      try {
        // Seleciona câmera específica se o usuário trocou a lente (ex: 1x vs Ultra Wide Macro)
        const selectedDeviceId = backCameras[cameraIdx]?.deviceId;

        const videoConstraints: MediaTrackConstraints = selectedDeviceId
          ? {
              deviceId: { exact: selectedDeviceId },
              width: { min: 640, ideal: 1920 },
              height: { min: 480, ideal: 1080 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { min: 640, ideal: 1920 },
              height: { min: 480, ideal: 1080 },
            };

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: videoConstraints,
          });
        } catch {
          // Fallback caso 1080p não seja aceito em algum aparelho antigo
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: 'environment' },
          });
        }

        if (!ativo) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];

        // Descobrir câmeras traseiras disponíveis após permissão concedida
        if (backCameras.length === 0 && navigator.mediaDevices.enumerateDevices) {
          try {
            const allDevices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
            const rearCams = videoInputs.filter(
              (d) => !/front|frontal|user|facetime/i.test(d.label)
            );
            const listToUse = rearCams.length > 0 ? rearCams : videoInputs;
            if (listToUse.length > 1 && ativo) {
              setBackCameras(listToUse);
            }
          } catch {}
        }

        // Configurar capacidades da lente (foco contínuo, zoom suave 1.5x se disponível, lanterna)
        const caps = (track.getCapabilities?.() || {}) as any;
        setTorchSupported(Boolean(caps.torch));

        await aplicarFocoContinuo(track);

        if (caps.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
          setZoomSupported(true);
          setZoomLimits({ min: caps.zoom.min, max: caps.zoom.max });
          // 1.5x evita que o usuário aproxime demais da lente 1x e perca o foco
          const initialZoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1.5));
          await aplicarZoomNaTrack(track, initialZoom);
        } else {
          setZoomSupported(false);
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', 'true');
        videoEl.muted = true;
        await videoEl.play().catch(() => {});

        const settings = track.getSettings?.() || {};
        if (settings.width && settings.height) {
          setResolucaoInfo(`${settings.width}x${settings.height}`);
        }

        // Inicializar decodificadores (BarcodeDetector nativo + ZXing em resolução total)
        const reader = createZxingReader();
        let barcodeDetector: any = null;
        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            const BD = (window as any).BarcodeDetector;
            barcodeDetector = new BD({
              formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf'],
            });
          } catch {
            barcodeDetector = null;
          }
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let frameCount = 0;

        const loopScan = async () => {
          if (!ativo || !videoRef.current) return;

          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0 && ctx) {
            frameCount += 1;

            // Recorta faixa horizontal ampla (92% largura x 38% altura) alinhada com a mira mantendo quiet zones!
            const srcW = Math.round(v.videoWidth * 0.92);
            const srcH = Math.round(v.videoHeight * 0.38);
            const srcX = Math.round((v.videoWidth - srcW) / 2);
            const srcY = Math.round((v.videoHeight - srcH) / 2);

            const targetW = Math.min(1280, srcW);
            const targetH = Math.max(120, Math.round((srcH * targetW) / srcW));

            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }

            ctx.drawImage(v, srcX, srcY, srcW, srcH, 0, 0, targetW, targetH);

            // 1. Detector nativo do navegador (se disponível)
            if (barcodeDetector) {
              try {
                const detected = await barcodeDetector.detect(canvas);
                if (detected && detected.length > 0 && detected[0].rawValue) {
                  emitirLeituraSucesso(detected[0].rawValue);
                  return;
                }
              } catch {}
            }

            // 2. ZXing em resolução alta (1 byte/pixel + GlobalHistogramBinarizer para EAN-13)
            const imgData = ctx.getImageData(0, 0, targetW, targetH);
            const gray = rgbaToGrayscale1Byte(imgData.data, targetW, targetH);
            const tryRotate = frameCount % 3 === 0;
            const code = tryDecodeGrayscale(reader, gray, targetW, targetH, tryRotate);
            if (code) {
              emitirLeituraSucesso(code);
              return;
            }

            // 3. Em frames alternados, aplica contraste reforçado (embalagens plásticas brilhosas)
            if (frameCount % 2 === 0) {
              const boosted = boostContrastGray1Byte(gray);
              const codeBoost = tryDecodeGrayscale(reader, boosted, targetW, targetH, false);
              if (codeBoost) {
                emitirLeituraSucesso(codeBoost);
                return;
              }
            }
          }

          if (ativo) {
            scanTimerRef.current = setTimeout(loopScan, 90);
          }
        };

        scanTimerRef.current = setTimeout(loopScan, 200);
      } catch (err: any) {
        if (!ativo) return;
        console.warn('Erro ao iniciar câmera:', err);
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === 'string'
            ? err
            : 'Não foi possível acessar a câmera.';
        setCameraError(msg);
      }
    };

    iniciarCameraAltaDefinicao();

    return () => {
      ativo = false;
      pararStreamAtual();
    };
  }, [hasMediaDevices, isHttpsOrLocalhost, cameraIdx]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    try {
      const nextState = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: nextState } as any],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  };

  const alternarZoom = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !zoomSupported) return;
    const steps = [1, 1.5, 2, 2.5].filter(
      (z) => z >= zoomLimits.min && z <= zoomLimits.max
    );
    if (steps.length === 0) return;
    const currentIdx = steps.findIndex((z) => Math.abs(z - zoomNivel) < 0.2);
    const nextZoom = steps[(currentIdx + 1) % steps.length];
    await aplicarZoomNaTrack(track, nextZoom);
  };

  const trocarLente = () => {
    if (backCameras.length <= 1) return;
    setTorchOn(false);
    setCameraIdx((prev) => (prev + 1) % backCameras.length);
  };

  const abrirCameraPorFoto = () => {
    setErroFoto(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setProcessandoFoto(true);
    setErroFoto(null);

    try {
      const code = await decodeBarcodeFromFile(file, containerId);
      if (code) {
        emitirLeituraSucesso(code);
      } else {
        playBeep('error');
        setErroFoto(
          'Não foi possível identificar o código de barras nesta foto. Tente fotografar com o código nítido e bem iluminado.'
        );
      }
    } catch {
      playBeep('error');
      setErroFoto('Falha ao processar a imagem da câmera. Tente novamente.');
    } finally {
      setProcessandoFoto(false);
    }
  };

  const abrirVersaoHttps = () => {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname || '192.168.1.11';
      window.location.href = `https://${host}:3443`;
    }
  };

  const abrirInstalacaoCertificado = () => {
    if (typeof window !== 'undefined') {
      window.location.href = '/certificado';
    }
  };

  return (
    <View style={styles.container}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Barra Superior */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.iconBtn} onPress={onFechar}>
          <X size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Leitor de Código de Barras</Text>
        <View style={styles.topActions}>
          {backCameras.length > 1 && !modoHttpFallback && !cameraError && (
            <TouchableOpacity style={styles.iconBtn} onPress={trocarLente}>
              <RefreshCw size={20} color="#FFFFFF" />
            </TouchableOpacity>
          )}
          {torchSupported && !modoHttpFallback && !cameraError ? (
            <TouchableOpacity
              style={[styles.iconBtn, torchOn && styles.iconBtnActive]}
              onPress={toggleTorch}
            >
              <Flashlight size={21} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>
      </View>

      {/* Visor Principal */}
      <View style={styles.scannerWrapper}>
        {modoHttpFallback || cameraError ? (
          <View style={styles.errorBox}>
            <AlertCircle
              size={40}
              color={cameraError ? '#FF5630' : '#0052cc'}
              style={{ marginBottom: 10 }}
            />
            <Text style={styles.errorTitulo}>
              {cameraError
                ? 'Não foi possível abrir o vídeo da câmera'
                : 'Leitor via Câmera (Modo HTTP)'}
            </Text>
            <Text style={styles.errorTexto}>
              {cameraError
                ? `${cameraError}\n\nVocê pode ler o código tirando uma foto ou tentar novamente.`
                : 'O navegador no celular exige HTTPS para vídeo contínuo. Use a câmera por foto agora ou abra em HTTPS para leitura contínua.'}
            </Text>

            {erroFoto && (
              <View style={styles.erroFotoBox}>
                <Text style={styles.erroFotoTexto}>{erroFoto}</Text>
              </View>
            )}

            <TouchableOpacity
              style={styles.btnFoto}
              onPress={abrirCameraPorFoto}
              disabled={processandoFoto}
            >
              {processandoFoto ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Camera size={18} color="#FFFFFF" />
                  <Text style={styles.btnFotoTexto}>Tirar Foto do Código de Barras</Text>
                </>
              )}
            </TouchableOpacity>

            {!isHttpsOrLocalhost && (
              <TouchableOpacity style={styles.btnHttps} onPress={abrirVersaoHttps}>
                <ShieldCheck size={18} color="#FFFFFF" />
                <Text style={styles.btnHttpsTexto}>Ativar Câmera Ao Vivo (HTTPS)</Text>
              </TouchableOpacity>
            )}

            {!isHttpsOrLocalhost && (
              <TouchableOpacity
                style={[styles.btnFecharErro, { marginBottom: 10 }]}
                onPress={abrirInstalacaoCertificado}
              >
                <Text style={styles.btnFecharErroTexto}>
                  Instalar Certificado no iPhone (Sem Aviso)
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.btnFecharErro} onPress={onFechar}>
              <Text style={styles.btnFecharErroTexto}>Digitar Código Manualmente</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.videoFrame}>
            <video
              ref={videoRef}
              onClick={refocarAgora}
              autoPlay
              playsInline
              muted
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: '12px',
                backgroundColor: '#000000',
              }}
            />

            {/* Mira visual sem cortar a zona de silêncio do código EAN-13 */}
            <View style={styles.overlayGuia} pointerEvents="none">
              <View style={styles.miraRetangulo}>
                <View style={styles.linhaLaser} />
              </View>
            </View>
          </View>
        )}
      </View>

      {/* Controles Inferiores (Zoom, Foco, Foto e Dica de Distância) */}
      <View style={styles.bottomBar}>
        {!modoHttpFallback && !cameraError && (
          <View style={styles.controlsRow}>
            {zoomSupported && (
              <TouchableOpacity style={styles.pillBtn} onPress={alternarZoom}>
                <ZoomIn size={16} color="#FFFFFF" />
                <Text style={styles.pillBtnTexto}>Zoom {zoomNivel.toFixed(1)}x</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.pillBtn} onPress={refocarAgora}>
              <Focus size={16} color="#FFFFFF" />
              <Text style={styles.pillBtnTexto}>Focar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.pillBtnGreen}
              onPress={abrirCameraPorFoto}
              disabled={processandoFoto}
            >
              {processandoFoto ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Camera size={16} color="#FFFFFF" />
                  <Text style={styles.pillBtnTexto}>Ler por Foto</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {erroFoto && !modoHttpFallback && !cameraError && (
          <Text style={styles.erroFotoInline}>{erroFoto}</Text>
        )}

        <Text style={styles.bottomInstruction}>
          Afaste ~20 cm para manter foco nítido {resolucaoInfo ? `(${resolucaoInfo})` : ''}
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
    paddingHorizontal: 12,
    zIndex: 10,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
    padding: 12,
    backgroundColor: '#000000',
  },
  videoFrame: {
    width: '100%',
    maxWidth: 520,
    flex: 1,
    maxHeight: 540,
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  overlayGuia: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  miraRetangulo: {
    width: '88%',
    height: '42%',
    borderWidth: 2,
    borderColor: 'rgba(0, 200, 83, 0.85)',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
  },
  linhaLaser: {
    width: '92%',
    height: 2,
    backgroundColor: 'rgba(255, 59, 48, 0.9)',
  },
  errorBox: {
    backgroundColor: '#FFFFFF',
    padding: 22,
    borderRadius: 12,
    alignItems: 'center',
    width: '100%',
    maxWidth: 380,
    marginHorizontal: 16,
  },
  errorTitulo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorTexto: {
    fontSize: 13,
    color: '#5E6C84',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
  },
  erroFotoBox: {
    backgroundColor: '#FFEBE6',
    borderRadius: 6,
    padding: 10,
    marginBottom: 12,
    width: '100%',
  },
  erroFotoTexto: {
    color: '#BF2600',
    fontSize: 12,
    textAlign: 'center',
  },
  erroFotoInline: {
    color: '#FF8F73',
    fontSize: 12,
    textAlign: 'center',
  },
  btnFoto: {
    backgroundColor: '#00875A',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  btnFotoTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  btnHttps: {
    backgroundColor: '#0052cc',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  btnHttpsTexto: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  btnFecharErro: {
    borderWidth: 1,
    borderColor: '#DFE1E6',
    backgroundColor: '#F4F5F7',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
  },
  btnFecharErroTexto: {
    color: '#42526E',
    fontWeight: '600',
    fontSize: 14,
  },
  bottomBar: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: '#000000',
    alignItems: 'center',
    gap: 10,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  pillBtnGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#00875A',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  pillBtnTexto: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  bottomInstruction: {
    color: '#D0D7DE',
    fontSize: 12,
    textAlign: 'center',
  },
});
