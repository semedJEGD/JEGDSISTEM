import type { PrismaClient } from '@prisma/client';
import {
  canonizarProvaAtletismo,
  type EstruturaXadrez,
  type FaseAtletismo,
  type GrupoChaveamento,
  type ParticipanteChaveamento,
  type ProvaAtletismoBalizamento,
  type RaiaAtletismo,
  type SerieAtletismo,
} from './chaveamento-service';

export interface InfoAtletaRaia {
  atletaNome: string;
  escolaId: string;
  escolaNome: string;
  escolaSigla: string;
}

function normalizarTextoSimples(valor: string): string {
  return (valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function sanitizarListaSeriesAtletismo(
  series: SerieAtletismo[] | undefined,
  provaNome: string,
  tipoFase: 'ELIMINATORIA' | 'FINAL',
  isAtletaValido: (atletaId: string, provaNome: string) => boolean,
  getAtletaInfo?: (atletaId: string) => InfoAtletaRaia | undefined
): { series: SerieAtletismo[]; changed: boolean } {
  if (!Array.isArray(series)) return { series: [], changed: false };
  let changed = false;

  const seriesLimpas: SerieAtletismo[] = [];
  for (const serie of series) {
    const raiasOrig = Array.isArray(serie.raias) ? serie.raias : [];
    const raiasFiltradas: RaiaAtletismo[] = [];

    for (const r of raiasOrig) {
      if (!r?.atletaId || !isAtletaValido(r.atletaId, provaNome)) {
        changed = true;
        continue;
      }
      const info = getAtletaInfo?.(r.atletaId);
      const atualizado: RaiaAtletismo = info
        ? {
            ...r,
            atletaNome: info.atletaNome || r.atletaNome,
            escolaId: info.escolaId || r.escolaId,
            escolaNome: info.escolaNome || r.escolaNome,
            escolaSigla: info.escolaSigla || r.escolaSigla,
          }
        : r;
      if (
        info &&
        (atualizado.atletaNome !== r.atletaNome ||
          atualizado.escolaId !== r.escolaId ||
          atualizado.escolaNome !== r.escolaNome ||
          atualizado.escolaSigla !== r.escolaSigla)
      ) {
        changed = true;
      }
      raiasFiltradas.push(atualizado);
    }

    const raiasRenumeradas = raiasFiltradas.map((r, idx) => {
      if (r.raia !== idx + 1) changed = true;
      return { ...r, raia: idx + 1 };
    });

    if (raiasRenumeradas.length === 0) {
      if (raiasOrig.length > 0) changed = true;
      continue;
    }

    const vagasAjustadas =
      serie.vagasDiretas !== undefined
        ? Math.min(serie.vagasDiretas, raiasRenumeradas.length)
        : undefined;
    if (vagasAjustadas !== serie.vagasDiretas) {
      changed = true;
    }

    seriesLimpas.push({
      ...serie,
      ...(vagasAjustadas !== undefined ? { vagasDiretas: vagasAjustadas } : {}),
      raias: raiasRenumeradas,
    });
  }

  const seriesRenumeradas = seriesLimpas.map((s, idx) => {
    const numeroNovo = idx + 1;
    let nomeNovo = s.nome;
    if (seriesLimpas.length !== series.length) {
      if (tipoFase === 'FINAL') {
        nomeNovo =
          seriesLimpas.length === 1
            ? 'Final Direta (Bateria Única)'
            : `Final - Bateria ${numeroNovo}`;
      } else {
        nomeNovo = `Bateria ${numeroNovo}`;
      }
    }
    if (s.numero !== numeroNovo || s.nome !== nomeNovo) changed = true;
    return { ...s, numero: numeroNovo, nome: nomeNovo };
  });

  return { series: seriesRenumeradas, changed };
}

/**
 * Remove atletas excluídos/inativos de uma prova de Atletismo, renumerando raias/séries
 * e preservando o andamento e pódio dos atletas válidos.
 */
export function sanitizarProvaAtletismo(
  prova: ProvaAtletismoBalizamento,
  isAtletaValido: (atletaId: string, provaNome: string) => boolean,
  getAtletaInfo?: (atletaId: string) => InfoAtletaRaia | undefined
): { prova: ProvaAtletismoBalizamento | null; changed: boolean } {
  let changed = false;

  const fasesOrig = Array.isArray(prova.fases) ? prova.fases : [];
  let fasesAtualizadas: FaseAtletismo[] | undefined;

  if (fasesOrig.length > 0) {
    const novasFases: FaseAtletismo[] = [];
    for (const f of fasesOrig) {
      const res = sanitizarListaSeriesAtletismo(
        f.series,
        prova.prova,
        f.tipo,
        isAtletaValido,
        getAtletaInfo
      );
      if (res.changed) changed = true;
      if (res.series.length > 0) {
        novasFases.push({ ...f, series: res.series });
      } else if (Array.isArray(f.series) && f.series.length > 0) {
        changed = true;
      }
    }
    fasesAtualizadas = novasFases.map((f, idx) => {
      if (f.numero !== idx + 1) changed = true;
      return { ...f, numero: idx + 1 };
    });
  }

  const seriesCompat = sanitizarListaSeriesAtletismo(
    prova.series,
    prova.prova,
    fasesAtualizadas?.[fasesAtualizadas.length - 1]?.tipo ||
      ((prova.series?.length || 0) <= 1 ? 'FINAL' : 'ELIMINATORIA'),
    isAtletaValido,
    getAtletaInfo
  );
  if (seriesCompat.changed) changed = true;

  const seriesFinais =
    fasesAtualizadas && fasesAtualizadas.length > 0
      ? fasesAtualizadas[fasesAtualizadas.length - 1].series
      : seriesCompat.series;

  const sanitizarPodioItem = (item?: RaiaAtletismo | null): RaiaAtletismo | null => {
    if (!item?.atletaId || !isAtletaValido(item.atletaId, prova.prova)) {
      if (item) changed = true;
      return null;
    }
    const info = getAtletaInfo?.(item.atletaId);
    return info
      ? {
          ...item,
          atletaNome: info.atletaNome || item.atletaNome,
          escolaId: info.escolaId || item.escolaId,
          escolaNome: info.escolaNome || item.escolaNome,
          escolaSigla: info.escolaSigla || item.escolaSigla,
        }
      : item;
  };

  let podioAtualizado = prova.podio ?? null;
  if (prova.podio) {
    const ouro = sanitizarPodioItem(prova.podio.ouro);
    const prata = sanitizarPodioItem(prova.podio.prata);
    const bronze = sanitizarPodioItem(prova.podio.bronze);
    podioAtualizado = ouro || prata || bronze ? { ouro, prata, bronze } : null;
  }

  const temAtletaEmSeries =
    seriesFinais.some((s) => s.raias.length > 0) ||
    Boolean(fasesAtualizadas?.some((f) => f.series.some((s) => s.raias.length > 0)));

  if (!temAtletaEmSeries && !podioAtualizado) {
    return { prova: null, changed: true };
  }

  return {
    prova: {
      ...prova,
      series: seriesFinais,
      ...(fasesAtualizadas !== undefined ? { fases: fasesAtualizadas } : {}),
      podio: podioAtualizado,
      finalizada: podioAtualizado?.ouro ? prova.finalizada : false,
    },
    changed,
  };
}

/**
 * Filtra todas as provas de um chaveamento `BALIZAMENTO_ATLETISMO` contra um predicado de atletas ativos.
 */
export function sanitizarProvasAtletismo(
  provas: ProvaAtletismoBalizamento[],
  isAtletaValido: (atletaId: string, provaNome: string) => boolean,
  getAtletaInfo?: (atletaId: string) => InfoAtletaRaia | undefined
): { provas: ProvaAtletismoBalizamento[]; changed: boolean } {
  let changed = false;
  const resultado: ProvaAtletismoBalizamento[] = [];
  for (const pr of provas || []) {
    const res = sanitizarProvaAtletismo(pr, isAtletaValido, getAtletaInfo);
    if (res.changed) changed = true;
    if (res.prova) resultado.push(res.prova);
  }
  return { provas: resultado, changed };
}

/**
 * Remove IDs de atletas excluídos da string `estruturaJson` de qualquer formato de chaveamento.
 */
export function removerAtletasDeEstruturaJson(
  formato: string,
  estruturaJson: string | null | undefined,
  atletaIdsRemover: Set<string>
): { changed: boolean; estruturaJson: string | null } {
  if (!estruturaJson || atletaIdsRemover.size === 0) {
    return { changed: false, estruturaJson: estruturaJson ?? null };
  }

  let est: any;
  try {
    est = JSON.parse(estruturaJson);
  } catch {
    return { changed: false, estruturaJson };
  }

  let changed = false;

  if (formato === 'BALIZAMENTO_ATLETISMO' && Array.isArray(est?.provas)) {
    const res = sanitizarProvasAtletismo(
      est.provas as ProvaAtletismoBalizamento[],
      (atletaId) => !atletaIdsRemover.has(atletaId)
    );
    if (res.changed) {
      est.provas = res.provas;
      changed = true;
    }
  } else if (formato === 'SUICO_XADREZ' && est) {
    const estXadrez = est as EstruturaXadrez;
    if (Array.isArray(estXadrez.jogadores)) {
      const filtrados = estXadrez.jogadores.filter((j) => !atletaIdsRemover.has(j.id));
      if (filtrados.length !== estXadrez.jogadores.length) {
        estXadrez.jogadores = filtrados;
        changed = true;
      }
    }
    if (Array.isArray(estXadrez.rodadas)) {
      estXadrez.rodadas = estXadrez.rodadas.map((rod) => {
        const mesas = (rod.mesas || [])
          .map((m) => {
            const bRem = atletaIdsRemover.has(m.brancasId);
            const pRem = atletaIdsRemover.has(m.pretasId);
            if (!bRem && !pRem) return m;
            changed = true;
            if (bRem && (pRem || m.pretasId === 'BYE')) return null;
            if (pRem && m.brancasId === 'BYE') return null;
            if (bRem) {
              return {
                ...m,
                brancasId: m.pretasId,
                brancasNome: m.pretasNome,
                brancasSigla: m.pretasSigla,
                pretasId: 'BYE',
                pretasNome: 'BYE (Folga)',
                pretasSigla: 'BYE',
                resultado: 'BYE' as const,
              };
            }
            return {
              ...m,
              pretasId: 'BYE',
              pretasNome: 'BYE (Folga)',
              pretasSigla: 'BYE',
              resultado: 'BYE' as const,
            };
          })
          .filter((m): m is NonNullable<typeof m> => m !== null)
          .map((m, idx) => ({ ...m, mesa: idx + 1 }));
        return { ...rod, mesas };
      });
    }
  } else if (est && (Array.isArray(est.grupos) || Array.isArray(est.participantes))) {
    if (Array.isArray(est.grupos)) {
      est.grupos = (est.grupos as GrupoChaveamento[]).map((g) => {
        const orig = Array.isArray(g.participantes) ? g.participantes : [];
        const filtrados = orig.filter((p) => !atletaIdsRemover.has(p.id));
        if (filtrados.length !== orig.length) changed = true;
        return { ...g, participantes: filtrados };
      });
    }
    if (Array.isArray(est.participantes)) {
      const orig = est.participantes as ParticipanteChaveamento[];
      const filtrados = orig.filter((p) => !atletaIdsRemover.has(p.id));
      if (filtrados.length !== orig.length) {
        est.participantes = filtrados;
        changed = true;
      }
    }
  }

  return {
    changed,
    estruturaJson: changed ? JSON.stringify(est) : estruturaJson,
  };
}

/**
 * Persiste no PostgreSQL a remoção de atletas excluídos de todos os chaveamentos que ainda os referenciem.
 */
export async function removerAtletasDeChaveamentos(
  prisma: PrismaClient,
  atletaIds: string[],
  municipioId?: string | null
): Promise<number> {
  const idsLimpos = Array.from(new Set(atletaIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (idsLimpos.length === 0) return 0;

  const removeSet = new Set(idsLimpos);
  const chaveamentos = await prisma.chaveamentoEvento.findMany({
    where: municipioId && municipioId !== 'ALL' ? { municipioId } : undefined,
    select: { id: true, formato: true, estruturaJson: true },
  });

  let atualizados = 0;
  for (const ch of chaveamentos) {
    if (!ch.estruturaJson) continue;
    const mencionaAlgum = idsLimpos.some((id) => ch.estruturaJson!.includes(id));
    if (!mencionaAlgum) continue;

    const res = removerAtletasDeEstruturaJson(ch.formato, ch.estruturaJson, removeSet);
    if (res.changed && res.estruturaJson !== null) {
      await prisma.chaveamentoEvento.update({
        where: { id: ch.id },
        data: { estruturaJson: res.estruturaJson },
      });
      atualizados++;
    }
  }

  return atualizados;
}

/**
 * Sincroniza chaveamentos `BALIZAMENTO_ATLETISMO` após edição do atleta/inscrição
 * (categoria, sexo, remoção do Atletismo ou remoção de prova específica).
 */
export async function sincronizarAtletaEmChaveamentosAtletismo(
  prisma: PrismaClient,
  params: {
    atletaId: string;
    municipioId?: string | null;
    categoriaAtual: string;
    sexoAtual: string;
    /** `null` significa que o atleta não está inscrito em Atletismo; array define as provas atuais */
    provasAtletismo: string[] | null;
  }
): Promise<number> {
  if (!params.atletaId) return 0;

  const chaveamentos = await prisma.chaveamentoEvento.findMany({
    where: {
      formato: 'BALIZAMENTO_ATLETISMO',
      ...(params.municipioId && params.municipioId !== 'ALL'
        ? { municipioId: params.municipioId }
        : {}),
    },
    select: { id: true, categoria: true, sexo: true, estruturaJson: true },
  });

  const provasSet =
    params.provasAtletismo !== null
      ? new Set(params.provasAtletismo.map(canonizarProvaAtletismo).filter(Boolean))
      : null;

  let atualizados = 0;
  for (const ch of chaveamentos) {
    if (!ch.estruturaJson || !ch.estruturaJson.includes(params.atletaId)) continue;

    let est: any;
    try {
      est = JSON.parse(ch.estruturaJson);
    } catch {
      continue;
    }
    if (!Array.isArray(est?.provas)) continue;

    const mesmoBloco = ch.categoria === params.categoriaAtual && ch.sexo === params.sexoAtual;

    const res = sanitizarProvasAtletismo(
      est.provas as ProvaAtletismoBalizamento[],
      (atletaId, provaNome) => {
        if (atletaId !== params.atletaId) return true;
        if (!mesmoBloco || provasSet === null) return false;
        if (provasSet.size === 0) {
          return normalizarTextoSimples(provaNome).includes('prova geral');
        }
        return provasSet.has(canonizarProvaAtletismo(provaNome));
      }
    );

    if (res.changed) {
      est.provas = res.provas;
      await prisma.chaveamentoEvento.update({
        where: { id: ch.id },
        data: { estruturaJson: JSON.stringify(est) },
      });
      atualizados++;
    }
  }

  return atualizados;
}
