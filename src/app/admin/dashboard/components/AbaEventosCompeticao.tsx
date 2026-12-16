'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Tv,
  Newspaper,
  CalendarClock,
  Trophy,
  Target,
  Medal,
  Megaphone,
  Plus,
  Trash2,
  Play,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Upload,
  Sparkles,
  Users,
  Clock,
  MapPin,
  GitBranch,
  Search,
} from 'lucide-react';
import { Atleta, Escola, InscricaoEquipe, ModalidadeConfig } from '@/types/jegd';
import { JegdsRulesService } from '@/services/jegds-rules';
import { PainelChaveamentoOficial } from './PainelChaveamentoOficial';
import { LancadorPodioJornalistico } from './LancadorPodioJornalistico';
import { CerimoniaPremiacaoPainel } from './CerimoniaPremiacaoPainel';
import { compararMedalhasOficial } from '@/lib/premiacao-cerimonia';
import {
  EventosBundle,
  PartidaEventoItem,
  StatusCronograma,
} from '@/types/eventos';
import {
  EventosApi,
  MODALIDADES_EVENTOS_OPCOES,
  CATEGORIAS_EVENTOS,
  FASES_LABEL,
  CRONOGRAMA_PADRAO_JEGDS,
  calcularQuadroMedalhas,
  agruparArtilhariaFutsalPorCategoria,
  formatarDataBR,
} from '@/lib/eventos-service';
import {
  calcularAtualizacoesAvancoMataMata,
  normalizarCodigoModalidade,
} from '@/lib/chaveamento-service';

interface AbaEventosCompeticaoProps {
  municipioId?: string;
  escolas: Escola[];
  atletas: Atleta[];
  inscricoes?: InscricaoEquipe[];
  modalidades?: ModalidadeConfig[];
}

type SubAba = 'CHAVEAMENTO' | 'JOGOS' | 'NOTICIAS' | 'CRONOGRAMA' | 'ARTILHARIA' | 'MEDALHAS';

export function AbaEventosCompeticao({
  municipioId,
  escolas,
  atletas,
  inscricoes = [],
  modalidades = [],
}: AbaEventosCompeticaoProps) {
  const [subAba, setSubAba] = useState<SubAba>('CHAVEAMENTO');
  const [bundle, setBundle] = useState<EventosBundle>({
    noticias: [],
    cronograma: [],
    partidas: [],
    artilharia: [],
    medalhas: [],
    avisos: [],
    chaveamentos: [],
    updatedAt: '',
  });
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [placarDrafts, setPlacarDrafts] = useState<Record<string, { a: string; b: string }>>({});
  const placarTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const hojeIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // ---- Estado Form: Notícia ----
  const [notTitulo, setNotTitulo] = useState('');
  const [notResumo, setNotResumo] = useState('');
  const [notModalidade, setNotModalidade] = useState('Atletismo');
  const [notCategoria, setNotCategoria] = useState('INFANTIL');
  const [notHorario, setNotHorario] = useState('08:30 • Manhã');
  const [notLocal, setNotLocal] = useState('');
  const [notImagem, setNotImagem] = useState('');
  const [notDestaqueTelao, setNotDestaqueTelao] = useState(true);

  // ---- Estado Form: Cronograma ----
  const [cronTitulo, setCronTitulo] = useState('');
  const [cronDescricao, setCronDescricao] = useState('');
  const [cronEtapa, setCronEtapa] = useState('1ª Etapa');
  const [cronModalidade, setCronModalidade] = useState('Queimada');
  const [cronCategoria, setCronCategoria] = useState('MIRIM');
  const [cronLocal, setCronLocal] = useState('Quadra 01');
  const [cronData, setCronData] = useState(hojeIso);
  const [cronHoraIni, setCronHoraIni] = useState('08:30');
  const [cronHoraFim, setCronHoraFim] = useState('10:00');
  const [cronStatus, setCronStatus] = useState<StatusCronograma>('PREVISTO');
  const [cronResumoRes, setCronResumoRes] = useState('');

  // ---- Estado Form: Partida ----
  const [jogoModCodigo, setJogoModCodigo] = useState('futsal');
  const [jogoCat, setJogoCat] = useState('INFANTIL');
  const [jogoSexo, setJogoSexo] = useState('MASCULINO');
  const [jogoFase, setJogoFase] = useState('GRUPOS');
  const [jogoGrupo, setJogoGrupo] = useState('Grupo A');
  const [jogoData, setJogoData] = useState(hojeIso);
  const [jogoHora, setJogoHora] = useState('09:00');
  const [jogoLocal, setJogoLocal] = useState('Quadra Principal');
  const [jogoEscolaAId, setJogoEscolaAId] = useState('');
  const [jogoEscolaBId, setJogoEscolaBId] = useState('');

  // ---- Estado Form & Tabela Rápida: Artilharia (Foco Futsal) ----
  const [artCat, setArtCat] = useState('INFANTIL');
  const [artSexo, setArtSexo] = useState('MASCULINO');
  const [artCatFiltro, setArtCatFiltro] = useState<string>('TODAS');
  const [artSexoFiltro, setArtSexoFiltro] = useState<string>('TODOS');
  const [artBuscaRapida, setArtBuscaRapida] = useState('');
  const [artEscolaId, setArtEscolaId] = useState('');
  const [artAtletaNomeLivre, setArtAtletaNomeLivre] = useState('');
  const [artGols, setArtGols] = useState(1);
  const [artMostrarAvulso, setArtMostrarAvulso] = useState(false);
  const [artGolsDrafts, setArtGolsDrafts] = useState<Record<string, string>>({});
  const [salvandoArtId, setSalvandoArtId] = useState<string | null>(null);
  const artTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // ---- Estado Form: Medalha & Aviso ----
  const [medEscolaId, setMedEscolaId] = useState('');
  const [medModCodigo, setMedModCodigo] = useState('atletismo');
  const [medCat, setMedCat] = useState('INFANTIL');
  const [medSexo, setMedSexo] = useState('MASCULINO');
  const [medProva, setMedProva] = useState('');
  const [medTipo, setMedTipo] = useState<'OURO' | 'PRATA' | 'BRONZE'>('OURO');
  const [medAtletaNome, setMedAtletaNome] = useState('');
  const [buscaMedAdmin, setBuscaMedAdmin] = useState('');
  const [editMedId, setEditMedId] = useState<string | null>(null);
  const [editMedAtleta, setEditMedAtleta] = useState('');
  const [editMedProva, setEditMedProva] = useState('');
  const [editMedTipo, setEditMedTipo] = useState<'OURO' | 'PRATA' | 'BRONZE'>('OURO');
  const [editMedEscolaId, setEditMedEscolaId] = useState('');
  const [editMedCat, setEditMedCat] = useState('INFANTIL');
  const [editMedSexo, setEditMedSexo] = useState('MASCULINO');

  const [avisoTitulo, setAvisoTitulo] = useState('');
  const [avisoMensagem, setAvisoMensagem] = useState('');
  const [avisoTipo, setAvisoTipo] = useState<'CHAMADA' | 'INFORMATIVO' | 'URGENTE' | 'VIDEO'>('CHAMADA');

  const carregarDados = useCallback(async (silencioso?: boolean | unknown) => {
    const isSilencioso = silencioso === true;
    try {
      if (!isSilencioso) setCarregando(true);
      const data = await EventosApi.carregar(municipioId, {
        incluirAtletas: false,
        incluirAuditoria: true,
        nocache: !isSilencioso,
      });
      setBundle(data);
    } catch (err) {
      console.error('Erro ao carregar eventos:', err);
    } finally {
      if (!isSilencioso) setCarregando(false);
    }
  }, [municipioId]);

  useEffect(() => {
    carregarDados(false);
  }, [carregarDados]);

  useEffect(() => {
    const timers = placarTimersRef.current;
    const artTimers = artTimersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      Object.values(artTimers).forEach(clearTimeout);
    };
  }, []);

  const escolasOrdenadas = useMemo(
    () => [...escolas].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [escolas]
  );

  const escolaPorIdMap = useMemo(() => new Map(escolas.map((e) => [e.id, e])), [escolas]);

  const inscritosFutsalIds = useMemo(() => {
    const set = new Set<string>();
    inscricoes.forEach((i) => {
      if (normalizarCodigoModalidade(i.modalidadeCodigo) !== 'futsal') return;
      (i.atletaIds || []).forEach((id) => set.add(id));
    });
    atletas.forEach((a) => {
      if (a.modalidadesInscritas?.some((m) => normalizarCodigoModalidade(m.modalidadeCodigo) === 'futsal')) {
        set.add(a.id);
      }
    });
    return set;
  }, [inscricoes, atletas]);

  const candidatosFutsalRapido = useMemo(() => {
    const termo = artBuscaRapida.trim().toLowerCase();
    const temFiltroAtivo = Boolean(termo || artEscolaId || artCatFiltro !== 'TODAS' || artSexoFiltro !== 'TODOS');
    if (!temFiltroAtivo) return [];

    const filtrar = (apenasFutsal: boolean) =>
      atletas
        .filter((a) => {
          if (apenasFutsal && inscritosFutsalIds.size > 0 && !inscritosFutsalIds.has(a.id)) return false;
          if (artEscolaId && a.escolaId !== artEscolaId) return false;
          const catAtl = JegdsRulesService.obterCategoriaAtleta(a) || a.categoriaCalculada || '';
          if (artCatFiltro !== 'TODAS' && catAtl !== artCatFiltro) return false;
          if (artSexoFiltro !== 'TODOS' && a.sexo !== artSexoFiltro) return false;
          if (termo) {
            const esc = escolaPorIdMap.get(a.escolaId);
            const alvo = `${a.nomeCompleto} ${esc?.nome || ''} ${esc?.sigla || ''}`.toLowerCase();
            if (!alvo.includes(termo)) return false;
          }
          return true;
        })
        .sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR'))
        .slice(0, 12);

    const futsalMatch = filtrar(true);
    return futsalMatch.length > 0 ? futsalMatch : filtrar(false);
  }, [atletas, inscritosFutsalIds, artEscolaId, artCatFiltro, artSexoFiltro, artBuscaRapida, escolaPorIdMap]);

  const quadroMedalhas = useMemo(() => calcularQuadroMedalhas(bundle.medalhas), [bundle.medalhas]);
  const artilhariaFutsalAgrupada = useMemo(() => {
    const grupos = agruparArtilhariaFutsalPorCategoria(bundle.artilharia);
    const termo = artBuscaRapida.trim().toLowerCase();
    return grupos
      .filter((g) => {
        if (artCatFiltro !== 'TODAS' && g.categoria !== artCatFiltro) return false;
        if (artSexoFiltro !== 'TODOS' && g.sexo !== artSexoFiltro) return false;
        return true;
      })
      .map((g) => ({
        ...g,
        ranking: g.ranking.filter((art) => {
          if (artEscolaId && art.escolaId !== artEscolaId) return false;
          if (termo) {
            const texto = `${art.atletaNome} ${art.escolaNome} ${art.escolaSigla || ''}`.toLowerCase();
            if (!texto.includes(termo)) return false;
          }
          return true;
        }),
      }))
      .filter((g) => g.ranking.length > 0);
  }, [bundle.artilharia, artCatFiltro, artSexoFiltro, artEscolaId, artBuscaRapida]);

  const artilhariaFutsalTotalAtletas = useMemo(
    () => artilhariaFutsalAgrupada.reduce((acc, g) => acc + g.ranking.length, 0),
    [artilhariaFutsalAgrupada]
  );

  const artilhariaFutsalPorAtletaKey = useMemo(() => {
    const mapa = new Map<string, number>();
    artilhariaFutsalAgrupada.forEach((g) => {
      g.ranking.forEach((r) => {
        if (r.atletaId) mapa.set(r.atletaId, r.gols);
      });
    });
    return mapa;
  }, [artilhariaFutsalAgrupada]);

  // Upload e compressão rápida de foto de notícia para base64 leve
  const handleUploadFotoNoticia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 960;
        const scale = img.width > maxW ? maxW / img.width : 1;
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setNotImagem(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  };

  // ---- Handlers: Notícias ----
  const handleCriarNoticia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notTitulo.trim() || !notResumo.trim()) return;
    try {
      setSalvando(true);
      await EventosApi.criar('noticia', {
        municipioId,
        titulo: notTitulo.trim(),
        resumo: notResumo.trim(),
        modalidadeNome: notModalidade,
        categoria: notCategoria,
        horarioOcorrencia: notHorario.trim() || null,
        local: notLocal.trim() || null,
        imagemUrl: notImagem || null,
        destaqueTelao: notDestaqueTelao,
        publicado: true,
      });
      setNotTitulo('');
      setNotResumo('');
      setNotLocal('');
      setNotImagem('');
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao publicar destaque');
    } finally {
      setSalvando(false);
    }
  };

  // ---- Handlers: Cronograma ----
  const handleCarregarCronogramaPadrao = async () => {
    try {
      setSalvando(true);
      await EventosApi.criar('cronograma_lote', {
        municipioId,
        itens: CRONOGRAMA_PADRAO_JEGDS,
      });
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao carregar cronograma padrão');
    } finally {
      setSalvando(false);
    }
  };

  const handleCriarCronograma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cronTitulo.trim()) return;
    try {
      setSalvando(true);
      await EventosApi.criar('cronograma', {
        municipioId,
        titulo: cronTitulo.trim(),
        descricao: cronDescricao.trim() || null,
        etapa: cronEtapa,
        modalidadeNome: cronModalidade,
        categoria: cronCategoria,
        local: cronLocal.trim() || null,
        dataEvento: cronData,
        horarioInicio: cronHoraIni,
        horarioFim: cronHoraFim || null,
        status: cronStatus,
        resumoResultado: cronResumoRes.trim() || null,
        ordem: bundle.cronograma.length + 1,
      });
      setCronTitulo('');
      setCronDescricao('');
      setCronResumoRes('');
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao salvar item do cronograma');
    } finally {
      setSalvando(false);
    }
  };

  const handleMudarStatusCronograma = async (id: string, novoStatus: StatusCronograma) => {
    try {
      let resumoResultado: string | undefined;
      if (novoStatus === 'CONCLUIDO') {
        const resp = prompt('Resumo rápido do que ocorreu (opcional — aparece no portal e no telão):');
        if (resp !== null && resp.trim()) resumoResultado = resp.trim();
      }
      await EventosApi.atualizar('cronograma', id, {
        status: novoStatus,
        ...(resumoResultado ? { resumoResultado } : {}),
      });
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao atualizar status');
    }
  };

  // ---- Handlers: Partidas ----
  const handleCriarPartida = async (e: React.FormEvent) => {
    e.preventDefault();
    const escA = escolas.find((x) => x.id === jogoEscolaAId);
    const escB = escolas.find((x) => x.id === jogoEscolaBId);
    if (!escA || !escB) {
      alert('Selecione as duas escolas do confronto.');
      return;
    }
    if (escA.id === escB.id) {
      alert('Selecione duas escolas diferentes.');
      return;
    }
    const modObj = MODALIDADES_EVENTOS_OPCOES.find((m) => m.codigo === jogoModCodigo) || {
      codigo: jogoModCodigo,
      nome: jogoModCodigo,
    };

    try {
      setSalvando(true);
      await EventosApi.criar('partida', {
        municipioId,
        numeroJogo: bundle.partidas.length + 1,
        modalidadeCodigo: normalizarCodigoModalidade(modObj.codigo),
        modalidadeNome: modObj.nome,
        categoria: jogoCat,
        sexo: jogoSexo,
        fase: jogoFase,
        grupo: jogoFase === 'GRUPOS' ? jogoGrupo : null,
        dataEvento: jogoData,
        horario: jogoHora,
        local: jogoLocal.trim() || null,
        escolaAId: escA.id,
        escolaANome: escA.nome,
        escolaASigla: escA.sigla || escA.nome,
        escolaBId: escB.id,
        escolaBNome: escB.nome,
        escolaBSigla: escB.sigla || escB.nome,
      });
      setJogoEscolaAId('');
      setJogoEscolaBId('');
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao criar partida');
    } finally {
      setSalvando(false);
    }
  };

  const parseScoreInput = (raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) return 0;
    return Math.max(0, Math.min(999, parseInt(clean, 10)));
  };

  const getPlacarDraft = (p: PartidaEventoItem) => {
    const d = placarDrafts[p.id];
    const aStr = d ? d.a : String(p.placarA);
    const bStr = d ? d.b : String(p.placarB);
    const a = parseScoreInput(aStr);
    const b = parseScoreInput(bStr);
    return { aStr, bStr, a, b, alterado: a !== p.placarA || b !== p.placarB };
  };

  const cancelarTimerPlacar = (partidaId: string) => {
    if (placarTimersRef.current[partidaId]) {
      clearTimeout(placarTimersRef.current[partidaId]);
      delete placarTimersRef.current[partidaId];
    }
  };

  const handleEditarPlacarInput = (p: PartidaEventoItem, lado: 'A' | 'B', rawValor: string) => {
    cancelarTimerPlacar(p.id);
    const clean = rawValor.replace(/\D/g, '').slice(0, 3);
    setPlacarDrafts((prev) => {
      const atual = prev[p.id] ?? { a: String(p.placarA), b: String(p.placarB) };
      return {
        ...prev,
        [p.id]: lado === 'A' ? { ...atual, a: clean } : { ...atual, b: clean },
      };
    });
  };

  const handleAtualizarPlacar = (partida: PartidaEventoItem, deltaA: number, deltaB: number) => {
    const draft = getPlacarDraft(partida);
    const novoA = Math.max(0, draft.a + deltaA);
    const novoB = Math.max(0, draft.b + deltaB);
    const novoStatus = partida.status === 'AGENDADO' ? 'AO_VIVO' : partida.status;

    setPlacarDrafts((prev) => ({
      ...prev,
      [partida.id]: { a: String(novoA), b: String(novoB) },
    }));
    setBundle((prev) => ({
      ...prev,
      partidas: prev.partidas.map((item) =>
        item.id === partida.id ? { ...item, placarA: novoA, placarB: novoB, status: novoStatus } : item
      ),
    }));

    cancelarTimerPlacar(partida.id);
    placarTimersRef.current[partida.id] = setTimeout(async () => {
      delete placarTimersRef.current[partida.id];
      try {
        await EventosApi.atualizar('partida', partida.id, {
          placarA: novoA,
          placarB: novoB,
          status: novoStatus,
        });
        setPlacarDrafts((prev) => {
          const next = { ...prev };
          delete next[partida.id];
          return next;
        });
        await carregarDados(true);
      } catch (err: any) {
        alert(err.message || 'Erro ao atualizar placar');
      }
    }, 650);
  };

  const handleSalvarPlacarRapido = async (partida: PartidaEventoItem) => {
    cancelarTimerPlacar(partida.id);
    const draft = getPlacarDraft(partida);
    const novoStatus = partida.status === 'AGENDADO' ? 'AO_VIVO' : partida.status;
    try {
      setBundle((prev) => ({
        ...prev,
        partidas: prev.partidas.map((item) =>
          item.id === partida.id ? { ...item, placarA: draft.a, placarB: draft.b, status: novoStatus } : item
        ),
      }));
      await EventosApi.atualizar('partida', partida.id, {
        placarA: draft.a,
        placarB: draft.b,
        status: novoStatus,
      });
      setPlacarDrafts((prev) => {
        const next = { ...prev };
        delete next[partida.id];
        return next;
      });
      await carregarDados(true);
    } catch (err: any) {
      alert(err.message || 'Erro ao salvar placar');
    }
  };

  const handleMudarStatusPartida = async (partida: PartidaEventoItem, status: string, woLado?: 'A' | 'B') => {
    cancelarTimerPlacar(partida.id);
    const draft = getPlacarDraft(partida);
    try {
      let dados: Record<string, any> = { status };
      if (status === 'ENCERRADO') {
        dados.placarA = draft.a;
        dados.placarB = draft.b;
        dados.vencedorEscolaId =
          draft.a > draft.b
            ? partida.escolaAId
            : draft.b > draft.a
            ? partida.escolaBId
            : null;
      } else if (status === 'WO' && woLado) {
        dados = {
          status: 'WO',
          placarA: woLado === 'A' ? 0 : 1,
          placarB: woLado === 'B' ? 0 : 1,
          woEscolaId: woLado === 'A' ? partida.escolaAId : partida.escolaBId,
          vencedorEscolaId: woLado === 'A' ? partida.escolaBId : partida.escolaAId,
        };
      }
      setBundle((prev) => ({
        ...prev,
        partidas: prev.partidas.map((item) => (item.id === partida.id ? { ...item, ...dados } : item)),
      }));
      setPlacarDrafts((prev) => {
        const next = { ...prev };
        delete next[partida.id];
        return next;
      });
      await EventosApi.atualizar('partida', partida.id, dados);

      // Avança automaticamente classificados/vencedores no mata-mata desta categoria
      if (status === 'ENCERRADO' || status === 'WO') {
        const modNorm = normalizarCodigoModalidade(partida.modalidadeCodigo);
        const partidasCat = bundle.partidas
          .filter(
            (p) =>
              normalizarCodigoModalidade(p.modalidadeCodigo) === modNorm &&
              p.categoria === partida.categoria &&
              p.sexo === partida.sexo
          )
          .map((p) => (p.id === partida.id ? { ...p, ...dados } : p));
        const updates = calcularAtualizacoesAvancoMataMata(partidasCat);
        if (updates.length > 0) {
          await EventosApi.atualizar('partidas_atualizar_lote', partida.id, { itens: updates });
        }
      }

      await carregarDados(true);
    } catch (err: any) {
      alert(err.message || 'Erro ao atualizar status da partida');
    }
  };

  // ---- Handlers: Artilharia (Foco Futsal) ----
  const handleSomarGolsAtletaRapido = async (atl: Atleta, golsSomar = 1) => {
    const esc = escolaPorIdMap.get(atl.escolaId);
    if (!esc) {
      alert('Escola do atleta não localizada.');
      return;
    }
    const catFinal = JegdsRulesService.obterCategoriaAtleta(atl) || atl.categoriaCalculada || 'INFANTIL';
    try {
      setSalvandoArtId(atl.id);
      setBundle((prev) => {
        const idx = prev.artilharia.findIndex(
          (item) =>
            normalizarCodigoModalidade(item.modalidadeCodigo) === 'futsal' &&
            item.categoria === catFinal &&
            item.sexo === atl.sexo &&
            (item.atletaId === atl.id ||
              (item.escolaId === esc.id &&
                item.atletaNome.trim().toLowerCase() === atl.nomeCompleto.trim().toLowerCase()))
        );
        if (idx >= 0) {
          const updated = [...prev.artilharia];
          updated[idx] = { ...updated[idx], gols: updated[idx].gols + golsSomar };
          return { ...prev, artilharia: updated };
        }
        return {
          ...prev,
          artilharia: [
            ...prev.artilharia,
            {
              id: `temp-${atl.id}-${Date.now()}`,
              municipioId: municipioId || null,
              atletaId: atl.id,
              atletaNome: atl.nomeCompleto,
              fotoUrl: atl.documentos?.foto3x4 || atl.fotoUrl || null,
              escolaId: esc.id,
              escolaNome: esc.nome,
              escolaSigla: esc.sigla || esc.nome,
              modalidadeCodigo: 'futsal',
              modalidadeNome: 'Futsal',
              categoria: catFinal,
              sexo: atl.sexo,
              gols: golsSomar,
            },
          ],
        };
      });

      await EventosApi.criar('artilharia', {
        municipioId,
        atletaId: atl.id,
        atletaNome: atl.nomeCompleto,
        fotoUrl: atl.documentos?.foto3x4 || atl.fotoUrl || null,
        escolaId: esc.id,
        escolaNome: esc.nome,
        escolaSigla: esc.sigla || esc.nome,
        modalidadeCodigo: 'futsal',
        modalidadeNome: 'Futsal',
        categoria: catFinal,
        sexo: atl.sexo,
        gols: golsSomar,
        modo: 'SOMA',
      });
      await carregarDados(true);
    } catch (err: any) {
      alert(err.message || 'Erro ao somar gol na artilharia');
      await carregarDados(true);
    } finally {
      setSalvandoArtId(null);
    }
  };

  const handleAdicionarArtilheiro = async (e: React.FormEvent) => {
    e.preventDefault();
    const esc = escolas.find((x) => x.id === artEscolaId);
    const nomeFinal = artAtletaNomeLivre.trim().toUpperCase();
    if (!esc || !nomeFinal) {
      alert('Selecione a escola e digite o nome do atleta.');
      return;
    }
    try {
      setSalvando(true);
      await EventosApi.criar('artilharia', {
        municipioId,
        atletaId: null,
        atletaNome: nomeFinal,
        fotoUrl: null,
        escolaId: esc.id,
        escolaNome: esc.nome,
        escolaSigla: esc.sigla || esc.nome,
        modalidadeCodigo: 'futsal',
        modalidadeNome: 'Futsal',
        categoria: artCat,
        sexo: artSexo,
        gols: Math.max(1, Number(artGols || 1)),
        modo: 'SOMA',
      });
      setArtAtletaNomeLivre('');
      setArtGols(1);
      await carregarDados(true);
    } catch (err: any) {
      alert(err.message || 'Erro ao registrar artilheiro');
    } finally {
      setSalvando(false);
    }
  };

  const cancelarTimerArtilharia = (id: string) => {
    if (artTimersRef.current[id]) {
      clearTimeout(artTimersRef.current[id]);
      delete artTimersRef.current[id];
    }
  };

  const getArtGolDraft = (art: { id: string; gols: number }) => {
    const raw = artGolsDrafts[art.id];
    const str = raw !== undefined ? raw : String(art.gols);
    const num = parseScoreInput(str);
    return { str, num, alterado: num !== art.gols };
  };

  const handleEditarArtGolInput = (artId: string, rawVal: string) => {
    cancelarTimerArtilharia(artId);
    const clean = rawVal.replace(/\D/g, '').slice(0, 3);
    setArtGolsDrafts((prev) => ({ ...prev, [artId]: clean }));
  };

  const handleAjustarGolTabela = (art: { id: string; gols: number }, delta: number) => {
    const atual = getArtGolDraft(art).num;
    const novo = Math.max(0, Math.min(999, atual + delta));
    setArtGolsDrafts((prev) => ({ ...prev, [art.id]: String(novo) }));
    setBundle((prev) => ({
      ...prev,
      artilharia: prev.artilharia.map((item) => (item.id === art.id ? { ...item, gols: novo } : item)),
    }));
    cancelarTimerArtilharia(art.id);
    artTimersRef.current[art.id] = setTimeout(async () => {
      delete artTimersRef.current[art.id];
      try {
        await EventosApi.atualizar('artilharia', art.id, { gols: novo });
        setArtGolsDrafts((prev) => {
          const next = { ...prev };
          delete next[art.id];
          return next;
        });
        await carregarDados(true);
      } catch (err: any) {
        alert(err.message || 'Erro ao atualizar gols');
      }
    }, 650);
  };

  const handleSalvarGolIndividual = async (art: { id: string; gols: number }) => {
    cancelarTimerArtilharia(art.id);
    const novo = getArtGolDraft(art).num;
    try {
      setSalvandoArtId(art.id);
      setBundle((prev) => ({
        ...prev,
        artilharia: prev.artilharia.map((item) => (item.id === art.id ? { ...item, gols: novo } : item)),
      }));
      await EventosApi.atualizar('artilharia', art.id, { gols: novo });
      setArtGolsDrafts((prev) => {
        const next = { ...prev };
        delete next[art.id];
        return next;
      });
      await carregarDados(true);
    } catch (err: any) {
      alert(err.message || 'Erro ao atualizar gols');
    } finally {
      setSalvandoArtId(null);
    }
  };

  const artilheirosComDraftAlterado = useMemo(() => {
    return bundle.artilharia.filter((a) => {
      if (!(a.id in artGolsDrafts)) return false;
      return parseScoreInput(artGolsDrafts[a.id]) !== a.gols;
    });
  }, [bundle.artilharia, artGolsDrafts]);

  const handleSalvarArtGolsLote = async () => {
    if (artilheirosComDraftAlterado.length === 0) return;
    const itens = artilheirosComDraftAlterado.map((a) => {
      cancelarTimerArtilharia(a.id);
      return { id: a.id, gols: parseScoreInput(artGolsDrafts[a.id]) };
    });
    try {
      setSalvandoArtId('LOTE');
      const mapNovos = new Map(itens.map((i) => [i.id, i.gols]));
      setBundle((prev) => ({
        ...prev,
        artilharia: prev.artilharia.map((item) =>
          mapNovos.has(item.id) ? { ...item, gols: mapNovos.get(item.id)! } : item
        ),
      }));
      await EventosApi.atualizar('artilharia_atualizar_lote', 'lote', { itens });
      setArtGolsDrafts({});
      await carregarDados(true);
    } catch (err: any) {
      alert(err.message || 'Erro ao salvar gols em lote');
    } finally {
      setSalvandoArtId(null);
    }
  };

  // ---- Handlers: Medalhas & Avisos ----
  const handleLancarMedalha = async (e: React.FormEvent) => {
    e.preventDefault();
    const esc = escolas.find((x) => x.id === medEscolaId);
    if (!esc) {
      alert('Selecione a escola premiada.');
      return;
    }
    const modObj = MODALIDADES_EVENTOS_OPCOES.find((m) => m.codigo === medModCodigo) || {
      codigo: medModCodigo,
      nome: medModCodigo,
    };
    try {
      setSalvando(true);
      await EventosApi.criar('medalha', {
        municipioId,
        escolaId: esc.id,
        escolaNome: esc.nome,
        escolaSigla: esc.sigla || esc.nome,
        modalidadeCodigo: modObj.codigo,
        modalidadeNome: modObj.nome,
        categoria: medCat,
        sexo: medSexo,
        prova: medProva.trim() || null,
        tipo: medTipo,
        atletaNome: medAtletaNome.trim() || null,
      });
      setMedProva('');
      setMedAtletaNome('');
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao lançar medalha');
    } finally {
      setSalvando(false);
    }
  };

  const handleCriarAvisoTelao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!avisoTitulo.trim() || !avisoMensagem.trim()) return;
    try {
      setSalvando(true);
      await EventosApi.criar('aviso', {
        municipioId,
        titulo: avisoTitulo.trim(),
        mensagem: avisoMensagem.trim(),
        tipo: avisoTipo,
        ativo: true,
      });
      setAvisoTitulo('');
      setAvisoMensagem('');
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao criar chamada de telão');
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarEdicaoMedalha = async (id: string) => {
    try {
      setSalvando(true);
      const esc = escolas.find((e) => e.id === editMedEscolaId);
      await EventosApi.atualizar('medalha', id, {
        atletaNome: editMedAtleta.trim() || null,
        prova: editMedProva.trim() || null,
        tipo: editMedTipo,
        ...(esc
          ? {
              escolaId: esc.id,
              escolaNome: esc.nome,
              escolaSigla: esc.sigla || esc.nome,
            }
          : {}),
        categoria: editMedCat,
        sexo: editMedSexo,
      });
      setEditMedId(null);
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao atualizar medalhista');
    } finally {
      setSalvando(false);
    }
  };

  const handleExcluir = async (entidade: string, id: string) => {
    if (!confirm('Deseja realmente remover este item?')) return;
    try {
      await EventosApi.excluir(entidade, id);
      await carregarDados();
    } catch (err: any) {
      alert(err.message || 'Erro ao excluir');
    }
  };

  return (
    <div className="space-y-4">
      {/* BARRA ÚNICA: SUB-ABAS + ATALHOS PORTAL & TELÃO */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-2xl px-3 py-2 shadow-2xs">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'CHAVEAMENTO', label: 'Chaveamento', count: bundle.chaveamentos?.length || 0, icon: GitBranch },
              { id: 'JOGOS', label: 'Jogos', count: bundle.partidas.length, icon: Trophy },
              { id: 'NOTICIAS', label: 'Notícias', count: bundle.noticias.length, icon: Newspaper },
              { id: 'CRONOGRAMA', label: 'Cronograma', count: bundle.cronograma.length, icon: CalendarClock },
              { id: 'ARTILHARIA', label: 'Artilharia', count: bundle.artilharia.length, icon: Target },
              { id: 'MEDALHAS', label: 'Medalhas', count: bundle.medalhas.length, icon: Medal },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const ativo = subAba === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubAba(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  ativo
                    ? 'bg-[#0F2540] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F2540]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className={`text-[10px] px-1.5 rounded-full ${ativo ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={carregarDados}
            disabled={carregando}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          </button>

          <a
            href="/eventos?aba=MEDALHAS"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1"
            title="Abrir Medalhistas (Geral e Nominal)"
          >
            <Medal className="w-3 h-3 text-amber-600" />
            <span>Medalhistas</span>
          </a>

          <a
            href="/eventos"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#0F2540] text-xs font-semibold flex items-center gap-1"
          >
            <ExternalLink className="w-3 h-3 text-[#00A878]" />
            <span>Portal</span>
          </a>

          <a
            href="/eventos/telao"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <Tv className="w-3.5 h-3.5" />
            <span>Telão</span>
          </a>
        </div>
      </div>

      {/* ============================================================ */}
      {/* SUB-ABA 0: AUDITORIA & CHAVEAMENTO OFICIAL (CBDE/JEBs/CBAt/FIDE) */}
      {/* ============================================================ */}
      {subAba === 'CHAVEAMENTO' && (
        <PainelChaveamentoOficial
          municipioId={municipioId}
          escolas={escolas}
          atletas={atletas}
          inscricoes={inscricoes}
          modalidades={modalidades}
          partidas={bundle.partidas}
          chaveamentos={bundle.chaveamentos || []}
          artilharia={bundle.artilharia}
          onAtualizado={carregarDados}
        />
      )}

      {/* ============================================================ */}
      {/* SUB-ABA 1: JOGOS, PLACARES AO VIVO & CHAVEAMENTO */}
      {/* ============================================================ */}
      {subAba === 'JOGOS' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2EAE5] rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-[#17221D]">
                Cadastrar Jogo Avulso / Confronto Manual
              </h3>
              <button
                type="button"
                onClick={() => setSubAba('CHAVEAMENTO')}
                className="px-3 py-1.5 rounded-lg bg-[#E8F7F1] hover:bg-[#00A878] text-[#087A5B] hover:text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Montar Grupos / Chaveamento →</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Modalidade</label>
                <select
                  value={jogoModCodigo}
                  onChange={(e) => setJogoModCodigo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {MODALIDADES_EVENTOS_OPCOES.map((m) => (
                    <option key={m.codigo} value={m.codigo}>{m.nome}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Categoria</label>
                <select
                  value={jogoCat}
                  onChange={(e) => setJogoCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {CATEGORIAS_EVENTOS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Naipe</label>
                <select
                  value={jogoSexo}
                  onChange={(e) => setJogoSexo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="MASCULINO">Masculino</option>
                  <option value="FEMININO">Feminino</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Fase</label>
                <select
                  value={jogoFase}
                  onChange={(e) => setJogoFase(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  {Object.entries(FASES_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Grupo</label>
                <input
                  type="text"
                  value={jogoGrupo}
                  onChange={(e) => setJogoGrupo(e.target.value)}
                  placeholder="Grupo A"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Data</label>
                <input
                  type="date"
                  value={jogoData}
                  onChange={(e) => setJogoData(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Horário</label>
                <input
                  type="time"
                  value={jogoHora}
                  onChange={(e) => setJogoHora(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Quadra / Local</label>
                <input
                  type="text"
                  value={jogoLocal}
                  onChange={(e) => setJogoLocal(e.target.value)}
                  placeholder="Quadra 01"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
            </div>

            <form onSubmit={handleCriarPartida} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 items-end">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Equipe A (Escola)</label>
                <select
                  value={jogoEscolaAId}
                  onChange={(e) => setJogoEscolaAId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="">Selecione a Escola A...</option>
                  {escolasOrdenadas.map((e) => (
                    <option key={e.id} value={e.id}>{e.nome} ({e.sigla})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Equipe B (Escola)</label>
                <select
                  value={jogoEscolaBId}
                  onChange={(e) => setJogoEscolaBId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="">Selecione a Escola B...</option>
                  {escolasOrdenadas.map((e) => (
                    <option key={e.id} value={e.id}>{e.nome} ({e.sigla})</option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={salvando}
                className="px-4 py-2.5 rounded-xl bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{salvando ? 'Salvando...' : 'Adicionar Partida'}</span>
              </button>
            </form>
          </div>

          {/* LISTA DE PARTIDAS COM CONTROLE DE PLACAR AO VIVO */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {bundle.partidas.length === 0 ? (
              <div className="col-span-full bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-xs text-slate-500">
                Nenhuma partida cadastrada ainda. Crie a primeira acima ou use o gerador de grupos!
              </div>
            ) : (
              bundle.partidas.map((p) => {
                const draft = getPlacarDraft(p);
                return (
                <div
                  key={p.id}
                  className={`bg-white rounded-2xl p-4 border shadow-2xs space-y-3 ${
                    p.status === 'AO_VIVO' ? 'border-rose-400 ring-2 ring-rose-500/15' : 'border-[#E2EAE5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-black uppercase">
                        {p.modalidadeNome}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#E8F7F1] text-[#087A5B] font-bold">
                        {p.categoria} • {p.sexo === 'FEMININO' ? 'FEM' : 'MASC'}
                      </span>
                      <span className="text-slate-500 font-semibold">
                        {p.grupo || FASES_LABEL[p.fase] || p.fase}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        p.status === 'AO_VIVO'
                          ? 'bg-rose-600 text-white animate-pulse'
                          : p.status === 'ENCERRADO'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.status === 'WO'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {p.status === 'AO_VIVO' ? '● AO VIVO' : p.status}
                    </span>
                  </div>

                  {/* Placar com digitação direta + botões rápidos +1 / -1 */}
                  <div className="grid grid-cols-12 items-center gap-2 bg-[#F7F9F8] rounded-xl p-3 border border-[#E2EAE5]">
                    <div className="col-span-4 text-right">
                      <p className="text-xs font-black text-[#17221D] truncate">{p.escolaASigla || p.escolaANome}</p>
                      <div className="flex items-center justify-end gap-1 mt-1.5">
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleAtualizarPlacar(p, -1, 0)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 font-black text-xs hover:bg-slate-100 cursor-pointer"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleAtualizarPlacar(p, 1, 0)}
                          className="w-7 h-7 rounded-lg bg-[#00A878] text-white font-black text-xs hover:bg-[#087A5B] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="col-span-4 flex items-center justify-center gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={`Placar ${p.escolaASigla || p.escolaANome}`}
                        value={draft.aStr}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => handleEditarPlacarInput(p, 'A', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleMudarStatusPartida(p, 'ENCERRADO');
                          }
                        }}
                        className={`w-12 h-10 text-center text-lg font-black tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-[#00A878]/40 focus:border-[#00A878] ${
                          draft.alterado ? 'border-[#00A878] bg-emerald-50 text-[#087A5B]' : 'border-slate-200 bg-white text-[#17221D]'
                        }`}
                      />
                      <span className="text-lg font-black text-slate-400">×</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={`Placar ${p.escolaBSigla || p.escolaBNome}`}
                        value={draft.bStr}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => handleEditarPlacarInput(p, 'B', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleMudarStatusPartida(p, 'ENCERRADO');
                          }
                        }}
                        className={`w-12 h-10 text-center text-lg font-black tabular-nums rounded-lg border focus:outline-none focus:ring-2 focus:ring-[#00A878]/40 focus:border-[#00A878] ${
                          draft.alterado ? 'border-[#00A878] bg-emerald-50 text-[#087A5B]' : 'border-slate-200 bg-white text-[#17221D]'
                        }`}
                      />
                    </div>

                    <div className="col-span-4 text-left">
                      <p className="text-xs font-black text-[#17221D] truncate">{p.escolaBSigla || p.escolaBNome}</p>
                      <div className="flex items-center justify-start gap-1 mt-1.5">
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleAtualizarPlacar(p, 0, 1)}
                          className="w-7 h-7 rounded-lg bg-[#00A878] text-white font-black text-xs hover:bg-[#087A5B] cursor-pointer"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleAtualizarPlacar(p, 0, -1)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 font-black text-xs hover:bg-slate-100 cursor-pointer"
                        >
                          -
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Ações de Status + Data/Local */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3 h-3" /> {formatarDataBR(p.dataEvento)} às {p.horario}
                      {p.local && (
                        <>
                          <span>•</span>
                          <MapPin className="w-3 h-3" /> {p.local}
                        </>
                      )}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {draft.alterado && (
                        <button
                          type="button"
                          onClick={() => handleSalvarPlacarRapido(p)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F2540] font-bold cursor-pointer"
                        >
                          Salvar
                        </button>
                      )}
                      {p.status !== 'AO_VIVO' && (
                        <button
                          type="button"
                          onClick={() => handleMudarStatusPartida(p, 'AO_VIVO')}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white font-bold cursor-pointer flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" /> Ao Vivo
                        </button>
                      )}
                      {p.status !== 'ENCERRADO' && (
                        <button
                          type="button"
                          onClick={() => handleMudarStatusPartida(p, 'ENCERRADO')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white font-bold cursor-pointer flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" /> {draft.alterado ? 'Salvar e Encerrar' : 'Encerrar'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleExcluir('partida', p.id)}
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title="Excluir partida"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-ABA 2: PORTAL DE NOTÍCIAS & DESTAQUES DO DIA */}
      {/* ============================================================ */}
      {subAba === 'NOTICIAS' && (
        <div className="space-y-6">
          <form onSubmit={handleCriarNoticia} className="bg-white border border-[#E2EAE5] rounded-2xl p-5 shadow-2xs space-y-4">
            <h3 className="text-sm font-black text-[#17221D]">Publicar Boletim / Notícia de Cobertura do Dia</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Manchete / Título *</label>
                <input
                  type="text"
                  required
                  value={notTitulo}
                  onChange={(e) => setNotTitulo(e.target.value)}
                  placeholder="Ex.: Manhã de recordes no Atletismo Infantil na pista da U.E. Aldenora Araújo"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Detalhes do que aconteceu *</label>
                <textarea
                  required
                  rows={3}
                  value={notResumo}
                  onChange={(e) => setNotResumo(e.target.value)}
                  placeholder="Conte os destaques, vencedores das baterias, placares marcantes e clima da torcida..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Modalidade / Assunto</label>
                <input
                  type="text"
                  value={notModalidade}
                  onChange={(e) => setNotModalidade(e.target.value)}
                  placeholder="Atletismo, Abertura, Futsal..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Categoria</label>
                <input
                  type="text"
                  value={notCategoria}
                  onChange={(e) => setNotCategoria(e.target.value)}
                  placeholder="INFANTIL, TODAS..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Horário em que ocorreu</label>
                <input
                  type="text"
                  value={notHorario}
                  onChange={(e) => setNotHorario(e.target.value)}
                  placeholder="08:30 • Manhã"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Local</label>
                <input
                  type="text"
                  value={notLocal}
                  onChange={(e) => setNotLocal(e.target.value)}
                  placeholder="Quadra Principal / Pista Municipal"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#00A878]" />
                  <span>{notImagem ? 'Foto carregada ✓ (Trocar)' : 'Anexar Foto da Cobertura (Opcional)'}</span>
                  <input type="file" accept="image/*" onChange={handleUploadFotoNoticia} className="hidden" />
                </label>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notDestaqueTelao}
                    onChange={(e) => setNotDestaqueTelao(e.target.checked)}
                    className="rounded accent-[#00A878]"
                  />
                  <span>Exibir em destaque no Telão</span>
                </label>

                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2.5 rounded-xl bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {salvando ? 'Publicando...' : 'Publicar Notícia'}
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {bundle.noticias.map((n) => (
              <div key={n.id} className="bg-white border border-[#E2EAE5] rounded-2xl p-4 shadow-2xs flex gap-3">
                {n.imagemUrl && (
                  <img src={n.imagemUrl} alt={n.titulo} className="w-24 h-24 rounded-xl object-cover shrink-0 border border-slate-200" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase text-[#087A5B] bg-[#E8F7F1] px-2 py-0.5 rounded-md">
                      {n.modalidadeNome || 'JEGDS'} {n.horarioOcorrencia ? `• ${n.horarioOcorrencia}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleExcluir('noticia', n.id)}
                      className="text-rose-500 hover:bg-rose-50 p-1 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <h4 className="text-sm font-black text-[#17221D] leading-snug">{n.titulo}</h4>
                  <p className="text-xs text-slate-600 line-clamp-2">{n.resumo}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-ABA 3: CRONOGRAMA VIVO (JÁ OCORREU / AGORA / PRÓXIMOS) */}
      {/* ============================================================ */}
      {subAba === 'CRONOGRAMA' && (
        <div className="space-y-6">
          <form onSubmit={handleCriarCronograma} className="bg-white border border-[#E2EAE5] rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-[#17221D]">Adicionar Evento ao Cronograma do Dia</h3>
              {bundle.cronograma.length === 0 && (
                <button
                  type="button"
                  onClick={handleCarregarCronogramaPadrao}
                  disabled={salvando}
                  className="px-3 py-1.5 rounded-lg bg-[#E8F7F1] hover:bg-[#00A878] text-[#087A5B] hover:text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Carregar Etapas Oficiais JEGDs 2026</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Título do Evento *</label>
                <input
                  type="text"
                  required
                  value={cronTitulo}
                  onChange={(e) => setCronTitulo(e.target.value)}
                  placeholder="Ex.: Atletismo Infantil — Baterias 75m e 100m"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Data</label>
                <input type="date" value={cronData} onChange={(e) => setCronData(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 block mb-1">Início</label>
                  <input type="time" value={cronHoraIni} onChange={(e) => setCronHoraIni(e.target.value)} className="w-full px-2 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 block mb-1">Fim</label>
                  <input type="time" value={cronHoraFim} onChange={(e) => setCronHoraFim(e.target.value)} className="w-full px-2 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Etapa</label>
                <input type="text" value={cronEtapa} onChange={(e) => setCronEtapa(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Modalidade</label>
                <input type="text" value={cronModalidade} onChange={(e) => setCronModalidade(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Local / Quadra</label>
                <input type="text" value={cronLocal} onChange={(e) => setCronLocal(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Status</label>
                <select value={cronStatus} onChange={(e) => setCronStatus(e.target.value as StatusCronograma)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                  <option value="PREVISTO">Previsto (Ainda vai acontecer)</option>
                  <option value="EM_ANDAMENTO">Acontecendo Agora</option>
                  <option value="CONCLUIDO">Já Ocorreu (Concluído)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Descrição / Resumo do que aconteceu</label>
                <input
                  type="text"
                  value={cronDescricao}
                  onChange={(e) => setCronDescricao(e.target.value)}
                  placeholder="Detalhes do evento ou resumo do resultado..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                />
              </div>
              <button type="submit" disabled={salvando} className="px-4 py-2 rounded-xl bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-black cursor-pointer self-end h-[38px]">
                + Adicionar ao Cronograma
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {bundle.cronograma.map((c) => (
              <div key={c.id} className="bg-white border border-[#E2EAE5] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-[#087A5B] bg-[#E8F7F1] px-2 py-0.5 rounded-md">
                      {formatarDataBR(c.dataEvento)} • {c.horarioInicio}{c.horarioFim ? `–${c.horarioFim}` : ''}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">{c.etapa} {c.local ? `• ${c.local}` : ''}</span>
                  </div>
                  <h4 className="text-sm font-black text-[#17221D]">{c.titulo}</h4>
                  {(c.resumoResultado || c.descricao) && (
                    <p className="text-xs text-slate-600">{c.resumoResultado || c.descricao}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {(['PREVISTO', 'EM_ANDAMENTO', 'CONCLUIDO'] as StatusCronograma[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleMudarStatusCronograma(c.id, st)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer border ${
                        c.status === st
                          ? st === 'EM_ANDAMENTO'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : st === 'CONCLUIDO'
                            ? 'bg-[#00A878] text-white border-[#00A878]'
                            : 'bg-[#17221D] text-white border-[#17221D]'
                          : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {st === 'EM_ANDAMENTO' ? 'Agora' : st === 'CONCLUIDO' ? 'Ocorreu' : 'Previsto'}
                    </button>
                  ))}
                  <button type="button" onClick={() => handleExcluir('cronograma', c.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-ABA 4: ARTILHARIA / RANKING DE GOLS (FOCO FUTSAL)       */}
      {/* ============================================================ */}
      {subAba === 'ARTILHARIA' && (
        <div className="space-y-5">
          {/* Painel de Lançamento Ultra-Rápido (Busca + Filtros + Clique +1) */}
          <div className="bg-white border border-[#E2EAE5] rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-[#E8F7F1] text-[#087A5B] text-[10px] font-black uppercase tracking-wider">
                    Foco Edição 2026 • Futsal
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {artilhariaFutsalTotalAtletas} artilheiro(s) na tabela
                  </span>
                </div>
                <h3 className="text-sm font-black text-[#17221D] mt-1">
                  Lançamento Rápido de Gols — Futsal
                </h3>
                <p className="text-[11px] text-slate-500">
                  Busque o atleta ou filtre por categoria/escola e clique em <strong>+1 Gol</strong> (soma automática sem duplicar). Dica: também dá para lançar direto no botão <strong>Gols</strong> de cada jogo do Chaveamento!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArtMostrarAvulso((v) => !v)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-[#F7F9F8] hover:bg-slate-100 text-[11px] font-bold text-[#0F2540] cursor-pointer"
              >
                {artMostrarAvulso ? 'Ocultar avulso' : '+ Lançar atleta avulso'}
              </button>
            </div>

            {/* Barra única de busca e filtro (vale tanto para lançar quanto para filtrar a tabela abaixo) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={artBuscaRapida}
                  onChange={(e) => setArtBuscaRapida(e.target.value)}
                  placeholder="Buscar atleta ou escola para somar gol ou filtrar tabela..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-[#F7F9F8] focus:bg-white text-xs font-semibold text-[#17221D] focus:outline-none focus:border-[#00A878]"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={artCatFiltro}
                  onChange={(e) => setArtCatFiltro(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white text-[#17221D]"
                >
                  <option value="TODAS">Todas Categorias</option>
                  {CATEGORIAS_EVENTOS.map((c) => (
                    <option key={c} value={c}>
                      {c === 'PRE_MIRIM' ? 'Pré-Mirim' : c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <select
                  value={artSexoFiltro}
                  onChange={(e) => setArtSexoFiltro(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white text-[#17221D]"
                >
                  <option value="TODOS">Masc & Fem</option>
                  <option value="MASCULINO">Masculino</option>
                  <option value="FEMININO">Feminino</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <select
                  value={artEscolaId}
                  onChange={(e) => setArtEscolaId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white text-[#17221D]"
                >
                  <option value="">Todas as Escolas</option>
                  {escolasOrdenadas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.sigla ? `${e.sigla} — ${e.nome}` : e.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Resultados instantâneos de atletas para somar gol em 1 clique */}
            {candidatosFutsalRapido.length > 0 && (
              <div className="rounded-xl bg-[#F7F9F8] border border-[#E2EAE5] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#087A5B] uppercase tracking-wider">
                    Atletas encontrados ({candidatosFutsalRapido.length}) — clique para somar gols
                  </span>
                  {(artBuscaRapida || artEscolaId || artCatFiltro !== 'TODAS' || artSexoFiltro !== 'TODOS') && (
                    <button
                      type="button"
                      onClick={() => {
                        setArtBuscaRapida('');
                        setArtEscolaId('');
                        setArtCatFiltro('TODAS');
                        setArtSexoFiltro('TODOS');
                      }}
                      className="text-slate-500 hover:text-rose-600 font-semibold cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {candidatosFutsalRapido.map((atl) => {
                    const esc = escolaPorIdMap.get(atl.escolaId);
                    const catAtl = JegdsRulesService.obterCategoriaAtleta(atl) || atl.categoriaCalculada || '';
                    const golsAtuais = artilhariaFutsalPorAtletaKey.get(atl.id) || 0;
                    const busy = salvandoArtId === atl.id;
                    return (
                      <div
                        key={atl.id}
                        className="bg-white rounded-xl p-2.5 border border-slate-200/80 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {(atl.documentos?.foto3x4 || atl.fotoUrl) ? (
                            <img
                              src={atl.documentos?.foto3x4 || atl.fotoUrl}
                              alt={atl.nomeCompleto}
                              className="w-8 h-8 rounded-full object-cover border border-[#00A878] shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#E8F7F1] text-[#087A5B] text-[10px] font-black flex items-center justify-center shrink-0">
                              {atl.nomeCompleto.slice(0, 2)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#17221D] truncate" title={atl.nomeCompleto}>
                              {atl.nomeCompleto}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {esc?.sigla || esc?.nome} • {catAtl} • {atl.sexo === 'FEMININO' ? 'Fem' : 'Masc'}
                              {golsAtuais > 0 && (
                                <strong className="text-[#087A5B] ml-1">({golsAtuais})</strong>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSomarGolsAtletaRapido(atl, 1)}
                            className="px-2 py-1 rounded-lg bg-[#00A878] hover:bg-[#087A5B] text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            title="Somar +1 gol"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSomarGolsAtletaRapido(atl, 2)}
                            className="px-1.5 py-1 rounded-lg bg-[#0F2540] hover:bg-[#17355A] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            title="Somar +2 gols"
                          >
                            +2
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Formulário opcional para atleta avulso (não listado) */}
            {artMostrarAvulso && (
              <form
                onSubmit={handleAdicionarArtilheiro}
                className="rounded-xl bg-[#F7F9F8] border border-[#E2EAE5] p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div className="sm:col-span-3">
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Escola *</label>
                  <select
                    value={artEscolaId}
                    onChange={(e) => setArtEscolaId(e.target.value)}
                    required
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                  >
                    <option value="">Selecione...</option>
                    {escolasOrdenadas.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.sigla || e.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Categoria</label>
                  <select
                    value={artCat}
                    onChange={(e) => setArtCat(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                  >
                    {CATEGORIAS_EVENTOS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Naipe</label>
                  <select
                    value={artSexo}
                    onChange={(e) => setArtSexo(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                  >
                    <option value="MASCULINO">Masculino</option>
                    <option value="FEMININO">Feminino</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Nome do Atleta *</label>
                  <input
                    type="text"
                    required
                    value={artAtletaNomeLivre}
                    onChange={(e) => setArtAtletaNomeLivre(e.target.value)}
                    placeholder="Nome completo"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Gols</label>
                  <input
                    type="number"
                    min={1}
                    value={artGols}
                    onChange={(e) => setArtGols(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-center"
                  />
                </div>
                <div className="sm:col-span-1">
                  <button
                    type="submit"
                    disabled={salvando}
                    className="w-full py-2 rounded-xl bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-black cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Barra flutuante para salvar vários gols editados na tabela de uma só vez */}
          {artilheirosComDraftAlterado.length > 0 && (
            <div className="sticky top-2 z-20 rounded-xl bg-[#0F2540] text-white px-4 py-2.5 shadow-lg flex flex-wrap items-center justify-between gap-2.5 border border-emerald-400/30">
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-full bg-[#00A878] text-white font-black tabular-nums">
                  {artilheirosComDraftAlterado.length}
                </span>
                <span className="font-semibold">
                  alteração(ões) na tabela de gols aguardando confirmação
                </span>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setArtGolsDrafts({})}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  disabled={salvandoArtId === 'LOTE'}
                  onClick={handleSalvarArtGolsLote}
                  className="px-3.5 py-1.5 rounded-lg bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {salvandoArtId === 'LOTE'
                    ? 'Salvando...'
                    : `Salvar Gols (${artilheirosComDraftAlterado.length})`}
                </button>
              </div>
            </div>
          )}

          {/* Tabela de Artilharia do Futsal separada por Categoria e Naipe */}
          {artilhariaFutsalAgrupada.length === 0 ? (
            <div className="bg-white border border-[#E2EAE5] rounded-2xl p-10 text-center space-y-2">
              <Target className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-[#17221D]">
                Nenhum gol de Futsal encontrado para os filtros selecionados.
              </p>
              <p className="text-xs text-slate-500">
                Use a busca acima para lançar o primeiro gol ou clique em <strong>Gols</strong> direto em uma partida de Futsal no Chaveamento.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {artilhariaFutsalAgrupada.map((grupo) => (
                <div
                  key={grupo.chave}
                  className="bg-white border border-[#E2EAE5] rounded-2xl overflow-hidden shadow-2xs"
                >
                  <div className="px-4 py-3 bg-[#F7F9F8] border-b border-[#E2EAE5] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Target className="w-4 h-4 text-[#00A878]" />
                      <h4 className="text-xs sm:text-sm font-black text-[#17221D]">
                        Futsal • {grupo.categoriaLabel} ({grupo.sexoLabel})
                      </h4>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">
                      {grupo.ranking.length} atleta(s)
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                        <tr>
                          <th className="py-2 pl-3 pr-2 w-10">#</th>
                          <th className="py-2 px-2">Atleta</th>
                          <th className="py-2 px-2">Escola</th>
                          <th className="py-2 px-2 text-center">Gols</th>
                          <th className="py-2 pl-2 pr-3 text-right w-16">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {grupo.ranking.map((art, idx) => {
                          const draft = getArtGolDraft(art);
                          const busy = salvandoArtId === art.id;
                          return (
                            <tr key={art.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-2 pl-3 pr-2">
                                <span
                                  className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center ${
                                    idx === 0
                                      ? 'bg-amber-400 text-amber-950'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {idx + 1}º
                                </span>
                              </td>
                              <td className="py-2 px-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {art.fotoUrl ? (
                                    <img
                                      src={art.fotoUrl}
                                      alt={art.atletaNome}
                                      className="w-7 h-7 rounded-full object-cover border border-[#00A878] shrink-0"
                                    />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold flex items-center justify-center shrink-0">
                                      {art.atletaNome.slice(0, 2)}
                                    </div>
                                  )}
                                  <span className="font-bold text-[#17221D] truncate max-w-[170px]" title={art.atletaNome}>
                                    {art.atletaNome}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-2 text-[11px] font-semibold text-slate-500 truncate max-w-[110px]" title={art.escolaNome}>
                                {art.escolaSigla || art.escolaNome}
                              </td>
                              <td className="py-2 px-2">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    tabIndex={-1}
                                    onClick={() => handleAjustarGolTabela(art, -1)}
                                    className="w-5 h-6 rounded bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    aria-label={`Gols de ${art.atletaNome}`}
                                    value={draft.str}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) => handleEditarArtGolInput(art.id, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSalvarGolIndividual(art);
                                      }
                                    }}
                                    className={`w-10 h-6 text-center text-xs font-black tabular-nums rounded-md border focus:outline-none focus:ring-2 focus:ring-[#00A878]/40 focus:border-[#00A878] ${
                                      draft.alterado
                                        ? 'border-[#00A878] bg-emerald-50 text-[#087A5B]'
                                        : 'border-slate-200 bg-[#F7F9F8] text-[#17221D]'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    tabIndex={-1}
                                    onClick={() => handleAjustarGolTabela(art, 1)}
                                    className="w-5 h-6 rounded bg-[#00A878] hover:bg-[#087A5B] text-white font-bold cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 pl-2 pr-3 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  {draft.alterado && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleSalvarGolIndividual(art)}
                                      className="px-1.5 py-0.5 rounded bg-[#00A878] hover:bg-[#087A5B] text-white text-[10px] font-bold cursor-pointer"
                                      title="Salvar gols"
                                    >
                                      OK
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleExcluir('artilharia', art.id)}
                                    className="p-1 text-rose-500 hover:bg-rose-50 rounded-md cursor-pointer"
                                    title="Remover da artilharia"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-ABA 5: PÓDIO JORNALÍSTICO, MEDALHAS & CHAMADAS DO TELÃO  */}
      {/* ============================================================ */}
      {subAba === 'MEDALHAS' && (
        <div className="space-y-6">
          {/* Cerimônia de Premiação Editável + Apresentação Progressiva + Arquivo Offline */}
          <CerimoniaPremiacaoPainel
            municipioId={municipioId}
            medalhas={bundle.medalhas}
            escolas={escolas}
            atletas={atletas}
            onMedalhaAtualizada={carregarDados}
          />

          {/* Lançador de Pódio Completo + Manchete Jornalística + Prévia Animada */}
          <LancadorPodioJornalistico
            municipioId={municipioId}
            escolas={escolas}
            atletas={atletas}
            onPublicado={carregarDados}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Lançamento Avulso + Quadro Atual */}
            <div className="space-y-4">
              {quadroMedalhas.length > 0 && (
                <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#0F2540]">
                      Quadro Geral de Medalhas (Por Escola)
                    </h4>
                    <a
                      href="/eventos?aba=MEDALHAS"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-[#087A5B] hover:underline flex items-center gap-1"
                    >
                      <span>Ver Portal Público</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {quadroMedalhas.map((q, i) => (
                    <div key={q.escolaId} className="flex items-center justify-between text-xs py-2 border-b border-slate-100 last:border-0">
                      <span className="font-bold text-[#0F2540]">{i + 1}º {q.escolaSigla}</span>
                      <span className="font-black space-x-2 tabular-nums">
                        <span>🥇 {q.ouro}</span>
                        <span>🥈 {q.prata}</span>
                        <span>🥉 {q.bronze}</span>
                        <span className="text-[#00A878]">({q.total})</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleLancarMedalha} className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                  Lançamento Avulso (1 Medalha Isolada — Geral & Nominal)
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Escola Premiada *</label>
                    <select value={medEscolaId} onChange={(e) => setMedEscolaId(e.target.value)} required className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                      <option value="">Selecione a escola...</option>
                      {escolasOrdenadas.map((e) => (
                        <option key={e.id} value={e.id}>{e.nome} ({e.sigla})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Medalha</label>
                    <select value={medTipo} onChange={(e) => setMedTipo(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                      <option value="OURO">🥇 Ouro (1º Lugar)</option>
                      <option value="PRATA">🥈 Prata (2º Lugar)</option>
                      <option value="BRONZE">🥉 Bronze (3º Lugar)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Modalidade</label>
                    <select value={medModCodigo} onChange={(e) => setMedModCodigo(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                      {MODALIDADES_EVENTOS_OPCOES.map((m) => (
                        <option key={m.codigo} value={m.codigo}>{m.nome}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Categoria</label>
                    <select value={medCat} onChange={(e) => setMedCat(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                      {CATEGORIAS_EVENTOS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Naipe</label>
                    <select value={medSexo} onChange={(e) => setMedSexo(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                      <option value="MASCULINO">Masculino</option>
                      <option value="FEMININO">Feminino</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Prova (Opcional)</label>
                    <input type="text" value={medProva} onChange={(e) => setMedProva(e.target.value)} placeholder="Ex.: 100m Rasos" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">Nome do Atleta / Equipe</label>
                    <input
                      type="text"
                      list="lista-atletas-medalha-avulsa"
                      value={medAtletaNome}
                      onChange={(e) => setMedAtletaNome(e.target.value)}
                      placeholder="Ex.: Maria Clara Silva"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                    />
                    <datalist id="lista-atletas-medalha-avulsa">
                      {atletas
                        .filter((a) => !medEscolaId || a.escolaId === medEscolaId)
                        .slice(0, 120)
                        .map((a) => (
                          <option key={a.id} value={a.nomeCompleto} />
                        ))}
                    </datalist>
                  </div>
                </div>
                <button type="submit" disabled={salvando} className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer">
                  + Registrar Medalha Avulsa
                </button>
              </form>
            </div>

          {/* Chamadas Rápidas para o Telão */}
          <div className="space-y-4">
            <form onSubmit={handleCriarAvisoTelao} className="bg-white border border-[#E2EAE5] rounded-2xl p-5 shadow-2xs space-y-3">
              <h3 className="text-sm font-black text-[#17221D] flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#00A878]" />
                <span>Chamadas de Quadra & Vinhetas de Vídeo (Mascotes) no Telão</span>
              </h3>
              <input
                type="text"
                required
                value={avisoTitulo}
                onChange={(e) => setAvisoTitulo(e.target.value)}
                placeholder={avisoTipo === 'VIDEO' ? 'Ex.: Vinheta Mascotes JEGDS 2026' : 'Ex.: CHAMADA DE QUADRA 01'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
              />
              {avisoTipo === 'VIDEO' ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    required
                    value={avisoMensagem}
                    onChange={(e) => setAvisoMensagem(e.target.value)}
                    placeholder="Caminho do vídeo (ex.: /VIDEOJEGDS.mp4 ou /videos/mascote.mp4)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAvisoTitulo('Vinheta Oficial JEGDS 2026');
                        setAvisoMensagem('/VIDEOJEGDS.mp4');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      Usar /VIDEOJEGDS.mp4
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAvisoTitulo('Vinheta Banner JEGDS');
                        setAvisoMensagem('/SEGUNDOVIDEODOBANNER.mp4');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      Usar /SEGUNDOVIDEODOBANNER.mp4
                    </button>
                  </div>
                </div>
              ) : (
                <textarea
                  required
                  rows={2}
                  value={avisoMensagem}
                  onChange={(e) => setAvisoMensagem(e.target.value)}
                  placeholder="Ex.: Queimada Mirim (F) — Aldenora Araújo × José GD comparecer em 10 minutos!"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <select value={avisoTipo} onChange={(e) => setAvisoTipo(e.target.value as any)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
                  <option value="CHAMADA">Chamada de Quadra (Ticker)</option>
                  <option value="INFORMATIVO">Informativo (Ticker)</option>
                  <option value="URGENTE">Urgente (Ticker)</option>
                  <option value="VIDEO">🎬 Vídeo / Vinheta Mascote (Slide Telão)</option>
                </select>
                <button type="submit" disabled={salvando} className="px-4 py-2 rounded-xl bg-[#00A878] hover:bg-[#087A5B] text-white text-xs font-black cursor-pointer">
                  {avisoTipo === 'VIDEO' ? 'Ativar Vídeo no Telão' : 'Disparar no Telão'}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {bundle.avisos.map((av) => (
                <div key={av.id} className="bg-white border border-[#E2EAE5] rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase text-[#087A5B]">{av.tipo} • {av.titulo}</span>
                    <p className="text-xs text-slate-700">{av.mensagem}</p>
                  </div>
                  <button type="button" onClick={() => handleExcluir('aviso', av.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          </div>

          {/* LISTA NOMINAL DE MEDALHISTAS (CONFERÊNCIA & EDIÇÃO) */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#0F2540] flex items-center gap-2">
                <Medal className="w-4 h-4 text-amber-500" />
                <span>Medalhistas Nominais Registrados ({bundle.medalhas.length})</span>
              </h4>
              <input
                type="text"
                value={buscaMedAdmin}
                onChange={(e) => setBuscaMedAdmin(e.target.value)}
                placeholder="Filtrar por atleta, escola, modalidade ou prova..."
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium w-full sm:w-72"
              />
            </div>

            {bundle.medalhas.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">Nenhuma medalha lançada até o momento.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Medalha</th>
                      <th className="py-2.5 px-3">Atleta / Equipe</th>
                      <th className="py-2.5 px-3">Escola</th>
                      <th className="py-2.5 px-3">Modalidade / Prova</th>
                      <th className="py-2.5 px-3">Cat. / Naipe</th>
                      <th className="py-2.5 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...bundle.medalhas]
                      .filter((m) => {
                        const t = buscaMedAdmin.trim().toLowerCase();
                        if (!t) return true;
                        return [m.atletaNome || '', m.escolaNome, m.escolaSigla || '', m.modalidadeNome, m.prova || '']
                          .join(' ')
                          .toLowerCase()
                          .includes(t);
                      })
                      .sort(compararMedalhasOficial)
                      .map((m) => {
                        const emEdicao = editMedId === m.id;
                        const medalIcon = m.tipo === 'OURO' ? '🥇' : m.tipo === 'PRATA' ? '🥈' : '🥉';
                        return (
                          <tr key={m.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-bold whitespace-nowrap">
                              {emEdicao ? (
                                <select
                                  value={editMedTipo}
                                  onChange={(e) => setEditMedTipo(e.target.value as any)}
                                  className="px-2 py-1 rounded border border-slate-200 text-xs bg-white"
                                >
                                  <option value="OURO">🥇 Ouro</option>
                                  <option value="PRATA">🥈 Prata</option>
                                  <option value="BRONZE">🥉 Bronze</option>
                                </select>
                              ) : (
                                <span>{medalIcon} {m.tipo}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-[#0F2540]">
                              {emEdicao ? (
                                <input
                                  type="text"
                                  value={editMedAtleta}
                                  onChange={(e) => setEditMedAtleta(e.target.value)}
                                  placeholder="Nome do atleta..."
                                  className="px-2 py-1 rounded border border-slate-200 text-xs w-full min-w-[150px]"
                                />
                              ) : (
                                m.atletaNome || <span className="text-slate-400 font-medium">Equipe ({m.escolaSigla || m.escolaNome})</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 font-semibold">
                              {emEdicao ? (
                                <select
                                  value={editMedEscolaId}
                                  onChange={(e) => setEditMedEscolaId(e.target.value)}
                                  className="px-2 py-1 rounded border border-slate-200 text-xs bg-white max-w-[180px]"
                                >
                                  {escolasOrdenadas.map((esc) => (
                                    <option key={esc.id} value={esc.id}>
                                      {esc.sigla || esc.nome}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                m.escolaSigla || m.escolaNome
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-[#087A5B]">{m.modalidadeNome}</span>
                              {emEdicao ? (
                                <input
                                  type="text"
                                  value={editMedProva}
                                  onChange={(e) => setEditMedProva(e.target.value)}
                                  placeholder="Prova (opcional)"
                                  className="mt-1 px-2 py-1 rounded border border-slate-200 text-[11px] w-full"
                                />
                              ) : (
                                m.prova && <span className="block text-[11px] text-slate-500">{m.prova}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                              {emEdicao ? (
                                <div className="flex flex-col gap-1">
                                  <select
                                    value={editMedCat}
                                    onChange={(e) => setEditMedCat(e.target.value)}
                                    className="px-1.5 py-0.5 rounded border border-slate-200 text-[11px] bg-white"
                                  >
                                    {CATEGORIAS_EVENTOS.map((c) => (
                                      <option key={c} value={c}>{c}</option>
                                    ))}
                                  </select>
                                  <select
                                    value={editMedSexo}
                                    onChange={(e) => setEditMedSexo(e.target.value)}
                                    className="px-1.5 py-0.5 rounded border border-slate-200 text-[11px] bg-white"
                                  >
                                    <option value="MASCULINO">Masculino</option>
                                    <option value="FEMININO">Feminino</option>
                                  </select>
                                </div>
                              ) : (
                                <>{m.categoria} · {m.sexo === 'FEMININO' ? 'F' : 'M'}</>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {emEdicao ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={salvando}
                                    onClick={() => handleSalvarEdicaoMedalha(m.id)}
                                    className="px-2 py-1 rounded bg-[#00A878] text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    Salvar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditMedId(null)}
                                    className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditMedId(m.id);
                                      setEditMedAtleta(m.atletaNome || '');
                                      setEditMedProva(m.prova || '');
                                      setEditMedTipo((m.tipo as any) || 'OURO');
                                      setEditMedEscolaId(m.escolaId);
                                      setEditMedCat(m.categoria || 'INFANTIL');
                                      setEditMedSexo(m.sexo || 'MASCULINO');
                                    }}
                                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                                  >
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleExcluir('medalha', m.id)}
                                    className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                    title="Remover medalha"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
