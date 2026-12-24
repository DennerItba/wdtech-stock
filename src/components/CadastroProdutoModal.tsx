import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Modal,
  ActivityIndicator,
  Image,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  CheckCircle2,
  Search,
  Sparkles,
  PackagePlus,
  Tag,
  AlertCircle,
} from 'lucide-react-native';
import { EanLookupResult, NcmItem, ProdutoEstoque } from '../types';
import { ApiService } from '../services/api';
import { formatarQuantidadeAnsg, parseQuantidadeInput } from '../utils/numberFormat';
import { playBeep } from '../utils/sound';

interface Props {
  visible: boolean;
  dadosIniciais: EanLookupResult | null;
  onFechar: () => void;
  onProdutoCadastrado: (produto: ProdutoEstoque, mensagem: string) => void;
}

export const CadastroProdutoModal: React.FC<Props> = ({
  visible,
  dadosIniciais,
  onFechar,
  onProdutoCadastrado,
}) => {
  const insets = useSafeAreaInsets();
  const [ean, setEan] = useState('');
  const [descricao, setDescricao] = useState('');
  const [marcaNome, setMarcaNome] = useState('GERAL');
  const [idMarca, setIdMarca] = useState('1');
  const [idUnid, setIdUnid] = useState('1');
  const [idDpto, setIdDpto] = useState('1');
  const [idGradeTrib, setIdGradeTrib] = useState('230');
  const [idFatorCxEntrada, setIdFatorCxEntrada] = useState('1');
  const [idFatorCxSaida, setIdFatorCxSaida] = useState('1');

  const [ncmSelecionado, setNcmSelecionado] = useState<NcmItem | null>(null);
  const [buscaNcmAberta, setBuscaNcmAberta] = useState(false);
  const [termoNcm, setTermoNcm] = useState('');
  const [listaNcms, setListaNcms] = useState<NcmItem[]>([]);
  const [buscandoNcm, setBuscandoNcm] = useState(false);

  const [precoCusto, setPrecoCusto] = useState('');
  const [precoVenda, setPrecoVenda] = useState('');
  const [estoqueInicial, setEstoqueInicial] = useState('');
  const [peso, setPeso] = useState('');

  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);

  useEffect(() => {
    if (visible && dadosIniciais) {
      setEan(dadosIniciais.ean || '');
      setDescricao(dadosIniciais.descricao || '');
      setMarcaNome(dadosIniciais.marca || 'GERAL');
      setIdMarca(dadosIniciais.idMarca || '1');
      setIdUnid(dadosIniciais.idUnid || '1');
      setIdDpto(dadosIniciais.idDpto || '1');
      setIdGradeTrib(dadosIniciais.idGradeTrib || '230');
      setIdFatorCxEntrada(dadosIniciais.idFatorCxEntrada || '1');
      setIdFatorCxSaida(dadosIniciais.idFatorCxSaida || '1');
      setNcmSelecionado(dadosIniciais.ncm || null);
      setPrecoCusto('');
      setPrecoVenda('');
      setEstoqueInicial('');
      setPeso(dadosIniciais.peso ? formatarQuantidadeAnsg(dadosIniciais.peso) : '');
      setBuscaNcmAberta(false);
      setTermoNcm('');
      setListaNcms([]);
      setErroForm(null);
    }
  }, [visible, dadosIniciais]);

  const buscarListaNcms = async (texto: string) => {
    setTermoNcm(texto);
    setBuscandoNcm(true);
    try {
      const res = await ApiService.buscarNcms(texto);
      setListaNcms(res);
    } finally {
      setBuscandoNcm(false);
    }
  };

  const abrirSeletorNcm = () => {
    const proximo = !buscaNcmAberta;
    setBuscaNcmAberta(proximo);
    if (proximo && listaNcms.length === 0) {
      buscarListaNcms('');
    }
  };

  const custoFloat = parseQuantidadeInput(precoCusto);
  const vendaFloat = parseQuantidadeInput(precoVenda);
  const margemPreview =
    !isNaN(custoFloat) && custoFloat > 0 && !isNaN(vendaFloat) && vendaFloat > 0
      ? (((vendaFloat - custoFloat) / custoFloat) * 100).toFixed(1)
      : null;

  const handleSalvar = async () => {
    const descFinal = descricao.trim().toUpperCase();
    if (!descFinal) {
      setErroForm('Informe a descrição do produto para cadastrar no ANSG.');
      return;
    }

    const custoNum = isNaN(custoFloat) || custoFloat < 0 ? 0 : custoFloat;
    const vendaNum = isNaN(vendaFloat) || vendaFloat < 0 ? 0 : vendaFloat;
    const qtdeParsed = estoqueInicial.trim() === '' ? 0 : parseQuantidadeInput(estoqueInicial);
    const qtdeNum = isNaN(qtdeParsed) || qtdeParsed < 0 ? 0 : qtdeParsed;
    const pesoParsed = peso.trim() === '' ? 0 : parseQuantidadeInput(peso);
    const pesoNum = isNaN(pesoParsed) || pesoParsed < 0 ? 0 : pesoParsed;

    setSalvando(true);
    setErroForm(null);

    try {
      const resp = await ApiService.cadastrarProduto({
        ean: ean.trim(),
        descricao: descFinal,
        descricaor: descFinal,
        idUnid,
        idDpto,
        idMarca,
        marcaNome: marcaNome.trim().toUpperCase() || 'GERAL',
        idNcm: ncmSelecionado?.id || '19286',
        idGradeTrib,
        idFatorCxEntrada,
        idFatorCxSaida,
        precoCusto: custoNum,
        precoVenda: vendaNum,
        estoqueInicial: qtdeNum,
        peso: pesoNum,
      });

      playBeep('success');
      onProdutoCadastrado(resp.produto, resp.mensagem);
    } catch (err: any) {
      playBeep('error');
      setErroForm(err.message || 'Erro ao salvar produto no banco ANSG.');
    } finally {
      setSalvando(false);
    }
  };

  const unidades = dadosIniciais?.catalogos?.unidades || [
    { id: '1', sigla: 'UN', descricao: 'UNIDADE' },
    { id: '6', sigla: 'KG', descricao: 'KILO' },
    { id: '9', sigla: 'CX', descricao: 'CAIXA' },
  ];

  const departamentos = dadosIniciais?.catalogos?.departamentos || [
    { id: '1', descricao: 'GERAL' },
  ];

  const fatoresCx = dadosIniciais?.catalogos?.fatoresCx || [
    { id: '1', sigla: '01', fator: 1 },
    { id: '2', sigla: '06', fator: 6 },
    { id: '3', sigla: '10', fator: 10 },
    { id: '4', sigla: '12', fator: 12 },
    { id: '9', sigla: '24', fator: 24 },
    { id: '15', sigla: '50', fator: 50 },
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onFechar}>
      <View style={styles.container}>
        {/* Header */}
        <View
          style={[
            styles.header,
            { paddingTop: Platform.OS === 'web' ? 14 : Math.max(insets.top, 12) + 8 },
          ]}
        >
          <View style={styles.headerLeft}>
            <PackagePlus size={22} color="#FFFFFF" />
            <Text style={styles.headerTitle}>Cadastro Rápido de Produto</Text>
          </View>
          <TouchableOpacity onPress={onFechar} style={styles.btnClose}>
            <X size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Card de Origem / Foto Online */}
          {dadosIniciais && (
            <View
              style={[
                styles.origemCard,
                dadosIniciais.encontradoOnline ? styles.origemCardFound : styles.origemCardManual,
              ]}
            >
              {dadosIniciais.imagemUrl ? (
                <Image source={{ uri: dadosIniciais.imagemUrl }} style={styles.produtoImg} />
              ) : (
                <View style={styles.origemIconBox}>
                  <Sparkles
                    size={22}
                    color={dadosIniciais.encontradoOnline ? '#006644' : '#0747A6'}
                  />
                </View>
              )}
              <View style={styles.origemTextos}>
                <Text style={styles.origemTitulo}>
                  {dadosIniciais.encontradoOnline
                    ? `Dados localizados via ${dadosIniciais.fonte}`
                    : `Pré-preenchimento: ${dadosIniciais.fonte}`}
                </Text>
                <Text style={styles.origemSub}>
                  {dadosIniciais.encontradoOnline
                    ? 'Revise os dados abaixo, informe preço/quantidade e grave direto no ANSG.'
                    : dadosIniciais.produtoReferenciaMesmoFabricante
                    ? `Fabricante reconhecido por "${dadosIniciais.produtoReferenciaMesmoFabricante}". Complete a descrição.`
                    : 'EAN não encontrado nas bases públicas. Complete a descrição e salve no ANSG.'}
                </Text>
              </View>
            </View>
          )}

          {erroForm && (
            <View style={styles.errorBox}>
              <AlertCircle size={18} color="#BF2600" />
              <Text style={styles.errorText}>{erroForm}</Text>
            </View>
          )}

          {/* EAN */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Código de Barras (EAN)</Text>
            <TextInput
              style={styles.input}
              value={ean}
              onChangeText={setEan}
              keyboardType="numeric"
              inputMode="numeric"
              placeholder="789..."
              placeholderTextColor="#8993A4"
            />
          </View>

          {/* Descrição */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Descrição do Produto *</Text>
            <TextInput
              style={[styles.input, styles.inputMultiline]}
              value={descricao}
              onChangeText={(txt) => setDescricao(txt.toUpperCase())}
              placeholder="Ex.: BALAO LISO 7 SAO ROQUE C/50..."
              placeholderTextColor="#8993A4"
              maxLength={100}
              multiline
              autoCapitalize="characters"
            />
          </View>

          {/* Marca */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Marca / Fabricante</Text>
            <TextInput
              style={styles.input}
              value={marcaNome}
              onChangeText={(txt) => setMarcaNome(txt.toUpperCase())}
              placeholder="GERAL"
              placeholderTextColor="#8993A4"
              maxLength={50}
              autoCapitalize="characters"
            />
          </View>

          {/* Unidade */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Unidade de Medida</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {unidades.map((u) => {
                const ativo = idUnid === u.id;
                return (
                  <TouchableOpacity
                    key={u.id}
                    style={[styles.chip, ativo && styles.chipAtivo]}
                    onPress={() => setIdUnid(u.id)}
                  >
                    <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>{u.sigla}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Departamento */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Departamento</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {departamentos.map((d) => {
                const ativo = idDpto === d.id;
                return (
                  <TouchableOpacity
                    key={d.id}
                    style={[styles.chip, ativo && styles.chipAtivo]}
                    onPress={() => setIdDpto(d.id)}
                  >
                    <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>
                      {d.descricao}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Fator Cx Entrada e Fator Cx Saída (padrão 01) */}
          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>Fator Cx Entrada</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
                {fatoresCx.map((f) => {
                  const ativo = idFatorCxEntrada === f.id;
                  return (
                    <TouchableOpacity
                      key={`ent-${f.id}`}
                      style={[styles.chip, ativo && styles.chipAtivo]}
                      onPress={() => setIdFatorCxEntrada(f.id)}
                    >
                      <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>
                        {f.sigla}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>Fator Cx Saída</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
                {fatoresCx.map((f) => {
                  const ativo = idFatorCxSaida === f.id;
                  return (
                    <TouchableOpacity
                      key={`sai-${f.id}`}
                      style={[styles.chip, ativo && styles.chipAtivo]}
                      onPress={() => setIdFatorCxSaida(f.id)}
                    >
                      <Text style={[styles.chipText, ativo && styles.chipTextAtivo]}>
                        {f.sigla}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>

          {/* NCM Fiscal */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>NCM (Fiscal)</Text>
              <TouchableOpacity style={styles.linkBtn} onPress={abrirSeletorNcm}>
                <Search size={14} color="#0052cc" />
                <Text style={styles.linkBtnText}>
                  {buscaNcmAberta ? 'Fechar busca' : 'Alterar NCM'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.ncmBox}>
              <Tag size={16} color="#0747A6" />
              <Text style={styles.ncmText} numberOfLines={2}>
                {ncmSelecionado
                  ? `${ncmSelecionado.codigo} - ${ncmSelecionado.descricao}`
                  : '95030099 - Padrão ANSG'}
              </Text>
            </View>

            {buscaNcmAberta && (
              <View style={styles.ncmSearchContainer}>
                <TextInput
                  style={styles.input}
                  value={termoNcm}
                  onChangeText={buscarListaNcms}
                  placeholder="Buscar por código (ex: 9505) ou palavra..."
                  placeholderTextColor="#8993A4"
                />
                {buscandoNcm ? (
                  <ActivityIndicator color="#0052cc" style={{ marginVertical: 10 }} />
                ) : (
                  <View style={styles.ncmList}>
                    {listaNcms.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.ncmOption}
                        onPress={() => {
                          setNcmSelecionado(item);
                          setBuscaNcmAberta(false);
                        }}
                      >
                        <Text style={styles.ncmOptionCod}>{item.codigo}</Text>
                        <Text style={styles.ncmOptionDesc} numberOfLines={1}>
                          {item.descricao}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Preços Custo e Venda */}
          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>Preço Custo (R$)</Text>
              <TextInput
                style={styles.input}
                value={precoCusto}
                onChangeText={setPrecoCusto}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0,00"
                placeholderTextColor="#8993A4"
              />
            </View>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>Preço Venda (R$)</Text>
              <TextInput
                style={styles.input}
                value={precoVenda}
                onChangeText={setPrecoVenda}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0,00"
                placeholderTextColor="#8993A4"
              />
            </View>
          </View>

          {margemPreview && (
            <Text style={styles.margemInfo}>Margem estimada sobre custo: {margemPreview}%</Text>
          )}

          {/* Estoque Inicial e Peso */}
          <View style={styles.rowTwo}>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>Estoque Inicial</Text>
              <TextInput
                style={styles.input}
                value={estoqueInicial}
                onChangeText={setEstoqueInicial}
                onBlur={() => {
                  if (estoqueInicial.trim() !== '') {
                    setEstoqueInicial(formatarQuantidadeAnsg(estoqueInicial));
                  }
                }}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0,000"
                placeholderTextColor="#8993A4"
              />
            </View>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>Peso Bruto (kg)</Text>
              <TextInput
                style={styles.input}
                value={peso}
                onChangeText={setPeso}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0,000"
                placeholderTextColor="#8993A4"
              />
            </View>
          </View>
        </ScrollView>

        {/* Barra de Ações */}
        <View style={styles.footer}>
          <TouchableOpacity style={styles.btnCancelar} onPress={onFechar} disabled={salvando}>
            <Text style={styles.btnCancelarText}>Cancelar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btnSalvar}
            onPress={handleSalvar}
            disabled={salvando}
          >
            {salvando ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <CheckCircle2 size={18} color="#FFFFFF" />
                <Text style={styles.btnSalvarText}>Salvar no ANSG</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F5F7',
  },
  header: {
    backgroundColor: '#0747A6',
    paddingTop: 42,
    paddingBottom: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  btnClose: {
    padding: 4,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  origemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    marginBottom: 14,
    gap: 12,
    borderWidth: 1,
  },
  origemCardFound: {
    backgroundColor: '#E3FCEF',
    borderColor: '#ABF5D1',
  },
  origemCardManual: {
    backgroundColor: '#DEEBFF',
    borderColor: '#B3D4FF',
  },
  produtoImg: {
    width: 54,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  origemIconBox: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  origemTextos: {
    flex: 1,
  },
  origemTitulo: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#172B4D',
    marginBottom: 2,
  },
  origemSub: {
    fontSize: 12,
    color: '#42526E',
    lineHeight: 16,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFEBE6',
    borderColor: '#FFBDAD',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    color: '#BF2600',
    fontSize: 13,
    fontWeight: '600',
  },
  fieldGroup: {
    marginBottom: 14,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#42526E',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#172B4D',
  },
  inputMultiline: {
    minHeight: 54,
    textAlignVertical: 'top',
  },
  chipsRow: {
    flexDirection: 'row',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE1E6',
    marginRight: 8,
  },
  chipAtivo: {
    backgroundColor: '#0052cc',
    borderColor: '#0052cc',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#42526E',
  },
  chipTextAtivo: {
    color: '#FFFFFF',
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  linkBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0052cc',
  },
  ncmBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE1E6',
    borderRadius: 8,
    padding: 10,
  },
  ncmText: {
    flex: 1,
    fontSize: 13,
    color: '#172B4D',
  },
  ncmSearchContainer: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#B3D4FF',
  },
  ncmList: {
    marginTop: 6,
    maxHeight: 180,
  },
  ncmOption: {
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F5F7',
  },
  ncmOptionCod: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#0747A6',
  },
  ncmOptionDesc: {
    fontSize: 12,
    color: '#42526E',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 12,
  },
  margemInfo: {
    fontSize: 12,
    color: '#006644',
    fontWeight: '600',
    marginTop: -6,
    marginBottom: 12,
  },
  footer: {
    flexDirection: 'row',
    padding: 14,
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#DFE1E6',
  },
  btnCancelar: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DFE1E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCancelarText: {
    color: '#42526E',
    fontWeight: 'bold',
    fontSize: 15,
  },
  btnSalvar: {
    flex: 2,
    backgroundColor: '#00875A',
    paddingVertical: 13,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSalvarText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 15,
  },
});
